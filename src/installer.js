import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import chalk from 'chalk';
import { syncSkillMetadata } from './skill-sync.js';
import { ask } from './prompt.js';
import { OLD_INSTRUCTION_LINKS, missingRoutingSkills, getFilesForPackages } from './packages.js';
import {
  applySectionsToFile, removeSectionFromFile, inspectSection, upsertSection, previewSections, targetOf, isLegacyDevkitLink, repoUrlFor,
} from './managed-section.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

// Registry of known API keys: placeholder -> { label, url }
const API_KEYS = {
  CONTEXT7_API_KEY: {
    label: 'Context7 API key',
    url: 'https://context7.com/dashboard',
  },
};

// settings.json key that makes Opus auto-compact at ~200k. Claude Code triggers
// auto-compact at (window - 33000), where window = min(modelMax, autoCompactWindow).
// 233000 - 33000 = 200000. This needs the 1M model (modelMax = 1,000,000) so the
// window can actually reach 233000 — hence we must NOT also disable the 1M context.
// See README "Auto-compact at 200k".
export const AUTO_COMPACT_WINDOW_KEY = 'autoCompactWindow';
export const AUTO_COMPACT_WINDOW_VALUE = 233000;

// Legacy env flag from older devkit versions. It forced the 200k Opus variant
// (modelMax = 200000), which caps the auto-compact trigger at ~167k — the
// opposite of what we want now. The toggle removes it on enable (migration).
export const DISABLE_1M_KEY = 'CLAUDE_CODE_DISABLE_1M_CONTEXT';

// Pure toggle: returns { settings, changed }. enabled=true sets autoCompactWindow
// to our sentinel AND strips any stale DISABLE_1M env flag; enabled=false removes
// the key only when it still equals our sentinel (never clobbers a user's own
// custom window). Never mutates the input.
export function withAutoCompact200kPreference(settings, enabled) {
  if (enabled) {
    const hasKey = settings[AUTO_COMPACT_WINDOW_KEY] === AUTO_COMPACT_WINDOW_VALUE;
    const env = { ...(settings.env ?? {}) };
    const hadStaleFlag = env[DISABLE_1M_KEY] !== undefined;
    if (hadStaleFlag) delete env[DISABLE_1M_KEY];

    if (hasKey && !hadStaleFlag) return { settings, changed: false };

    const next = { ...settings, [AUTO_COMPACT_WINDOW_KEY]: AUTO_COMPACT_WINDOW_VALUE };
    if (settings.env !== undefined) {
      if (Object.keys(env).length) next.env = env;
      else delete next.env;
    }
    return { settings: next, changed: true };
  }

  // disable: only remove our own sentinel value
  if (settings[AUTO_COMPACT_WINDOW_KEY] === AUTO_COMPACT_WINDOW_VALUE) {
    const next = { ...settings };
    delete next[AUTO_COMPACT_WINDOW_KEY];
    return { settings: next, changed: true };
  }
  return { settings, changed: false };
}

// Read the current preference from the installed settings.json (used to default
// the installer prompt so a re-run never silently strips an existing override).
export function currentOpus200kPreference() {
  const settingsPath = expandPath('~/.claude/settings.json');
  if (!fileExists(settingsPath)) return false;
  try {
    const parsed = JSON.parse(fs.readFileSync(settingsPath, 'utf-8'));
    return parsed[AUTO_COMPACT_WINDOW_KEY] === AUTO_COMPACT_WINDOW_VALUE;
  } catch {
    return false;
  }
}

// IO wrapper: patch the installed ~/.claude/settings.json in place. Idempotent —
// a no-op when the file is already in the desired state (so answering "no" on a
// fresh install never reformats the freshly-copied template).
export function applyOpus200kPreference(enabled) {
  const settingsPath = expandPath('~/.claude/settings.json');
  if (!fileExists(settingsPath)) return { changed: false, reason: 'no-settings' };

  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(settingsPath, 'utf-8'));
  } catch (error) {
    return { changed: false, reason: 'parse-error', error: error.message };
  }

  const { settings, changed } = withAutoCompact200kPreference(parsed, enabled);
  if (changed) {
    fs.writeFileSync(settingsPath, JSON.stringify(settings, null, 2) + '\n', 'utf-8');
  }
  return { changed, reason: changed ? 'written' : 'already' };
}

// The devkit checkout's .env holds API keys between runs. DEVKIT_ENV_FILE points elsewhere,
// so a test never reads or writes a real key.
function envFilePath() {
  return process.env.DEVKIT_ENV_FILE || path.join(ROOT_DIR, '.env');
}

// Load .env file into a key-value map
function loadEnv() {
  const envPath = envFilePath();
  const vars = {};
  try {
    const content = fs.readFileSync(envPath, 'utf-8');
    for (const line of content.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq === -1) continue;
      vars[trimmed.slice(0, eq).trim()] = trimmed.slice(eq + 1).trim();
    }
  } catch {
    // .env is optional
  }
  return vars;
}

// Save resolved vars back to .env for future runs
function saveEnv(vars) {
  const envPath = envFilePath();
  const lines = Object.entries(vars).map(([k, v]) => `${k}=${v}`);
  fs.writeFileSync(envPath, lines.join('\n') + '\n', 'utf-8');
}

// Scan source files for __PLACEHOLDER__ tokens: key -> destinations that carry it
function findPlaceholders(files) {
  const keys = new Map();
  for (const file of files) {
    const srcPath = path.join(ROOT_DIR, file.src);
    try {
      const content = fs.readFileSync(srcPath, 'utf-8');
      for (const match of content.matchAll(/__([A-Z0-9_]+)__/g)) {
        if (!keys.has(match[1])) keys.set(match[1], new Set());
        keys.get(match[1]).add(file.dest);
      }
    } catch { /* skip missing files */ }
  }
  return keys;
}

// Prompt user for any missing API keys before installation
async function resolveApiKeys(files) {
  const envVars = loadEnv();
  // Without a terminal an existing destination is always kept, so only a file about to be
  // copied fresh can carry a placeholder, and only those count.
  const copied = files.filter(file => file.mode !== 'section');
  const writable = process.stdin.isTTY === true
    ? copied
    : copied.filter(file => file.mode !== 'link' && !fileExists(expandPath(file.dest)));
  const needed = findPlaceholders(writable);
  let changed = false;

  for (const [key, dests] of needed) {
    if (envVars[key]) continue;

    const info = API_KEYS[key];
    const label = info?.label ?? key;

    console.log('');
    if (info?.url) {
      console.log(chalk.cyan(`  ${label}`));
      console.log(chalk.gray(`  Get one at: ${info.url}`));
    }

    const value = await ask({
      type: 'input',
      message: `Enter your ${label} (or press Enter to skip):`,
    }, '', `skipped; ${[...dests].join(', ')} keeps the __${key}__ placeholder. To fill it in later, edit that file, or put ${key} in devkit's .env and re-run in a terminal, choosing to overwrite it`);

    if (value.trim()) {
      envVars[key] = value.trim();
      changed = true;
    }
  }

  if (changed) {
    saveEnv(envVars);
    console.log(chalk.gray('  Saved to .env for future runs'));
  }

  return envVars;
}

// Substitute __PLACEHOLDER__ tokens in file content
function substituteEnvVars(content, envVars) {
  return content.replace(/__([A-Z0-9_]+)__/g, (match, key) => {
    return envVars[key] ?? match;
  });
}

// Expand ~ to home directory
function expandPath(filePath) {
  if (filePath.startsWith('~')) {
    return path.join(process.env.HOME, filePath.slice(1));
  }
  return filePath;
}

// Overwrite strategy state
let overwriteStrategy = null; // null, 'all', 'none'

// Check if file exists (lstat — does not follow symlinks)
function fileExists(filePath) {
  try {
    fs.lstatSync(filePath);
    return true;
  } catch {
    return false;
  }
}

// Returns true if destPath is already a symlink resolving to expectedTarget.
// linkFile always passes an absolute srcPath to symlinkSync, so readlink returns
// an absolute path; path.resolve(dir, absolute) returns absolute unchanged.
// The dir prefix is harmless and keeps the comparison correct if a future change
// switches to relative symlinks.
function isCorrectSymlink(destPath, expectedTarget) {
  try {
    const stat = fs.lstatSync(destPath);
    if (!stat.isSymbolicLink()) return false;
    const actual = fs.readlinkSync(destPath);
    return path.resolve(path.dirname(destPath), actual) === path.resolve(expectedTarget);
  } catch {
    return false;
  }
}

// Is this item's destination a symlink back into devkit? After an install, that is the test
// for "this skill is usable": a kept conflicting destination is not.
export function isLinkedFromDevkit(file) {
  return isCorrectSymlink(expandPath(file.dest), path.join(ROOT_DIR, file.src));
}

// Prompt for overwrite handling
async function handleExistingFile(destPath, fileName) {
  // If we have a global strategy, use it
  if (overwriteStrategy === 'all') return true;
  if (overwriteStrategy === 'none') return false;

  // With no terminal, keep every existing file: the note prints once, for the first one.
  const action = await ask({
    type: 'list',
    message: `${destPath} already exists. How to handle?`,
    choices: [
      { name: 'Overwrite this file', value: 'overwrite' },
      { name: 'Skip this file', value: 'skip' },
      { name: 'Overwrite all remaining', value: 'overwrite-all' },
      { name: 'Skip all remaining', value: 'skip-all' }
    ]
  }, 'skip-all', 'keep it and every other existing file');

  switch (action) {
    case 'overwrite':
      return true;
    case 'skip':
      return false;
    case 'overwrite-all':
      overwriteStrategy = 'all';
      return true;
    case 'skip-all':
      overwriteStrategy = 'none';
      return false;
  }
}

// Ensure directory exists
function ensureDir(dirPath) {
  if (!fileExists(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

// Copy a single file, substituting env vars
async function copyFile(file, envVars) {
  const srcPath = path.join(ROOT_DIR, file.src);
  const destPath = expandPath(file.dest);
  const destDir = path.dirname(destPath);

  // Check if source exists
  if (!fileExists(srcPath)) {
    console.log(chalk.red(`  ✗ Source not found: ${file.src}`));
    return { success: false, skipped: false, file };
  }

  // Check if destination exists
  const replace = fileExists(destPath);
  if (replace) {
    const shouldOverwrite = await handleExistingFile(destPath, file.name);
    if (!shouldOverwrite) {
      console.log(chalk.gray(`  ○ Skipped ${file.name}`));
      return { success: true, skipped: true, file };
    }
  }

  // Any failure here, such as a regular file where a parent directory should be, is reported for
  // this destination and the run goes on to the next.
  try {
    // Remove existing dest (could be file or symlink) before writing
    if (replace) fs.rmSync(destPath, { force: true });
    ensureDir(destDir);
    // Copy the file, substituting env vars in text files
    const content = fs.readFileSync(srcPath, 'utf-8');
    const processed = substituteEnvVars(content, envVars);
    fs.writeFileSync(destPath, processed, 'utf-8');
    console.log(chalk.green(`  ✓ Copied ${file.name}`));
    return { success: true, skipped: false, file };
  } catch (error) {
    console.log(chalk.red(`  ✗ Failed to copy ${file.name}: ${error.message}`));
    return { success: false, skipped: false, file };
  }
}

// Symlink a single file/dir from devkit into the destination
async function linkFile(file) {
  const srcPath = path.join(ROOT_DIR, file.src);
  const destPath = expandPath(file.dest);
  const destDir = path.dirname(destPath);

  if (!fileExists(srcPath)) {
    console.log(chalk.red(`  ✗ Source not found: ${file.src}`));
    return { success: false, skipped: false, file };
  }

  // Already a correct symlink → silent no-op
  if (isCorrectSymlink(destPath, srcPath)) {
    return { success: true, skipped: true, file };
  }

  const replace = fileExists(destPath);
  if (replace) {
    const shouldOverwrite = await handleExistingFile(destPath, file.name);
    if (!shouldOverwrite) {
      console.log(chalk.gray(`  ○ Skipped ${file.name}`));
      return { success: true, skipped: true, file };
    }
  }

  // As in copyFile, a failure is reported for this destination and the run goes on.
  try {
    if (replace) fs.rmSync(destPath, { recursive: true, force: true });
    ensureDir(destDir);
    fs.symlinkSync(srcPath, destPath);
    console.log(chalk.green(`  ✓ Linked ${file.name}`));
    return { success: true, skipped: false, file };
  } catch (error) {
    console.log(chalk.red(`  ✗ Failed to link ${file.name}: ${error.message}`));
    return { success: false, skipped: false, file };
  }
}

// ── managed sections ─────────────────────────────────────────────────────────

const MIGRATION_POINTER = 'see "Migrating from the instruction symlinks" in devkit\'s README';

function sectionBody(file) {
  return fs.readFileSync(path.join(ROOT_DIR, file.src), 'utf-8');
}

const sectionsNamed = ids => ids.length === 1 ? `${ids[0]} section` : `${ids.slice(0, -1).join(', ')} and ${ids.at(-1)} sections`;

// A symlinked instruction file is written through only on a yes; with no terminal it is skipped.
// An install asks once per file, naming every section it would change there (`ids`).
function confirmSymlink(id) {
  return (link, real, ids = [id]) => ask({
    type: 'confirm',
    message: `${link} resolves through a symlink to ${real}, which may sit inside a git repo. Change the devkit ${sectionsNamed(ids)} in ${real}?`,
    default: false,
  }, false, `skip ${link}`);
}

// A link that changed while the user was asked was never read where it leads now, so what it
// holds there is unknown: the user re-runs and answers for that file, with no instructions
// built from the old one.
export function printSkippedSymlink(result, file, block, { removing = false } = {}) {
  if (!result.resolved) {
    console.log(chalk.yellow(`  ○ Skipped ${result.path}: ${result.message}. Fix or remove the link, then re-run.`));
    return;
  }
  const id = file.section;
  if (result.retargeted) {
    const now = result.resolved === result.path ? 'it is no longer a symlink' : `it now resolves to ${result.resolved}`;
    console.log(chalk.yellow(`  ○ Skipped ${result.path}: it changed while you were asked about it, and ${now}. Nothing was written.`));
    console.log(chalk.gray(`    Re-run in a terminal and answer for the file it reaches now.`));
    return;
  }
  console.log(chalk.yellow(`  ○ Skipped ${result.path}: it resolves through a symlink to ${result.resolved}, which may sit inside a git repo.`));
  if (removing) {
    console.log(chalk.gray(`    To remove it, re-run in a terminal and answer yes, or delete the devkit:begin ${id} … devkit:end ${id} lines by hand.`));
    return;
  }
  if (!block) return;
  // Pasting a second block next to an older one would leave duplicate markers the next run refuses.
  console.log(chalk.gray(`    To ${result.existing ? 'update' : 'add'} the ${id} section, re-run node install.js in a terminal and answer yes,`));
  console.log(chalk.gray(result.existing
    ? `    or replace the lines from devkit:begin ${id} through devkit:end ${id} in ${result.resolved} with this block:`
    : `    or paste this block at the end of ${result.resolved}:`));
  console.log('');
  console.log(block);
  console.log('');
}

function printLegacyLink(dest) {
  console.log(chalk.yellow(`  ! ${dest} is a symlink to devkit's claude/CLAUDE.md from an older install. Left in place;`));
  console.log(chalk.yellow(`    it carries no workflow section until you migrate: ${MIGRATION_POINTER}.`));
}

// The block to paste by hand, or null when devkit's own source for it is broken (that failure is
// reported where the write is tried).
function blockFor(id, body, url) {
  try {
    return upsertSection('', id, body, url).trimEnd();
  } catch {
    return null;
  }
}

function printFailure(result, file, body, url) {
  console.log(chalk.red(`  ✗ ${file.name}: ${result.message}`));
  // When another section's markers are the trouble, this block is not what the file needs.
  const block = result.manual && (result.id ?? file.section) === file.section ? blockFor(file.section, body, url) : null;
  if (!block) return;
  // Pasting a second block next to an older one would leave duplicate markers, and one pasted
  // inside a code fence or HTML block would read as part of it.
  console.log(chalk.gray(`    Replace its real devkit:begin ${file.section} … devkit:end ${file.section} block with this one, or, when it has none, paste it outside any code fence or HTML comment and above any other raw HTML. Leave any example of the markers as it is:`));
  console.log('');
  console.log(block);
  console.log('');
}

// The skills a workflow section routes to that are not linked from devkit, by name, or [] when
// the section may go in. Read once this run's links are done.
function unroutedSkills(file) {
  if (file.section !== 'workflow') return [];
  return missingRoutingSkills(getFilesForPackages(['skills'], file.environments), file, isLinkedFromDevkit)
    .map(src => src.startsWith('skills/') ? `/${src.slice(7)}` : path.basename(src));
}

// The file a destination's bytes live at, so two names linked to one file are one file.
const realOf = dest => targetOf(dest) ?? dest;

// Every section going into each file worked out in memory before any is written: a file where one
// is in doubt gets none of them, so it is left whole. Keyed by the file the bytes live at, so every
// name linked to it shares its sections and its doubt. A section skipped for its missing skills is
// not going in, so it puts no doubt on the file. For a blocked file, `reporter` is the section
// entry that prints the failure: the one whose markers need repair, when it is going in.
// `writes` is the sections going in through each destination, in order, and `passes` holds what
// writing them gave, once a destination has been written (installSection).
function preflightSections(sectionFiles, url) {
  const groups = new Map();
  const writes = new Map();
  for (const file of uniqueSections(sectionFiles)) {
    if (unroutedSkills(file).length) continue;
    let body;
    try { body = sectionBody(file); } catch { continue; }
    const real = realOf(expandPath(file.dest));
    if (!groups.has(real)) groups.set(real, { dest: expandPath(file.dest), files: [], sections: [] });
    const group = groups.get(real);
    group.files.push(file);
    if (!group.sections.some(s => s.id === file.section)) group.sections.push({ id: file.section, body, url });
    const dest = expandPath(file.dest);
    if (!writes.has(dest)) writes.set(dest, []);
    writes.get(dest).push({ id: file.section, body, url });
  }
  const blocked = new Map();
  for (const [real, group] of groups) {
    const result = previewSections(group.dest, group.sections);
    if (result) blocked.set(real, { result, reporter: group.files.find(f => f.section === result.id) ?? group.files[0] });
  }
  return { blocked, sections: new Map([...groups].map(([real, group]) => [real, group.sections])), writes, passes: new Map() };
}

// The workflow section is written only where the skills it routes to are in place: linked from
// devkit at their destinations once this run's links are done, whether this run or an earlier one
// made them. A kept conflicting file or a failed link does not count.
// Every section going into a file is written in one pass, with one symlink prompt: the first of
// its section entries to get here writes them all, and each entry reports its own section.
async function installSection(file, url, legacyReported, plan = { blocked: new Map(), sections: new Map(), writes: new Map(), passes: new Map() }) {
  const dest = expandPath(file.dest);
  const unrouted = unroutedSkills(file);
  if (unrouted.length) {
    console.log(chalk.gray(`  ○ Skipped the devkit workflow section in ${dest}: it routes to ${unrouted.join(', ')}, which are not linked from devkit. They come with the Skills package; install it, or replace whatever sits at their place, to add the section.`));
    return { success: true, skipped: true, file };
  }
  const real = realOf(dest);
  const held = plan.blocked.get(real);
  if (held) {
    if (held.reporter !== file) {
      console.log(chalk.gray(`  ○ Skipped the devkit ${file.section} section in ${dest}: the file is left as it is while its ${held.result.id} section needs a hand edit.`));
      return { success: true, skipped: true, file };
    }
    let body = null;
    try { body = sectionBody(file); } catch { /* reported with the source below */ }
    printFailure(held.result, file, body, url);
    return { success: false, skipped: false, file };
  }
  let body;
  try {
    body = sectionBody(file);
  } catch {
    console.log(chalk.red(`  ✗ Source not found: ${file.src}`));
    return { success: false, skipped: false, file };
  }
  if (!plan.passes.get(dest)?.has(file.section)) {
    const planned = plan.writes.get(dest)?.some(s => s.id === file.section);
    const pass = await applySectionsToFile(dest, {
      sections: planned ? plan.writes.get(dest) : [{ id: file.section, body, url }],
      confirmSymlink: confirmSymlink(file.section), alongside: plan.sections.get(real),
    });
    plan.passes.set(dest, new Map([...(plan.passes.get(dest) ?? []), ...pass]));
  }
  const result = plan.passes.get(dest).get(file.section);
  switch (result.status) {
    case 'created':
      console.log(chalk.green(`  ✓ Created ${result.path} with the devkit ${file.section} section`));
      return { success: true, skipped: false, file };
    case 'updated':
      console.log(chalk.green(`  ✓ Wrote the devkit ${file.section} section in ${result.path}`));
      return { success: true, skipped: false, file };
    case 'unchanged':
      return { success: true, skipped: true, file };
    case 'skipped-symlink':
      printSkippedSymlink(result, file, blockFor(file.section, body, url));
      return { success: true, skipped: true, file };
    case 'legacy-link':
      // Reported once per path, though the workflow and personal sections both reach it.
      if (!legacyReported.has(result.path)) printLegacyLink(result.path);
      legacyReported.add(result.path);
      return { success: true, skipped: true, file };
    default:
      printFailure(result, file, body, url);
      return { success: false, skipped: false, file };
  }
}

// Old devkit links at every instruction path of the installed environments, current and retired,
// that installSection has not already reported: a Minimal install, or a section skipped for want
// of its skills, writes no section but still says the link is there.
function reportOldLinks(environments, legacyReported) {
  for (const old of OLD_INSTRUCTION_LINKS) {
    if (!old.environments.some(env => environments.has(env))) continue;
    const dest = expandPath(old.dest);
    if (legacyReported.has(dest) || !isLegacyDevkitLink(dest)) continue;
    printLegacyLink(dest);
    legacyReported.add(dest);
  }
}

function uniqueSections(files) {
  const seen = new Set();
  return files.filter(file => {
    const key = `${file.dest}\0${file.section}`;
    if (file.mode !== 'section' || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// The sections uninstall would remove, read without writing or asking anything, each file's in
// reverse order of where they sit, so removing one never changes the break the one before it
// takes back. A file that cannot be read, is not a regular file or is in doubt for any section is in
// `failed`, once, however many sections it could carry, and none of its sections is in `present`.
export function sectionsPresent(files) {
  const found = [];
  const failed = [];
  const failedPaths = new Set();
  for (const file of uniqueSections(files)) {
    const dest = expandPath(file.dest);
    const r = inspectSection(dest, file.section);
    if (r.status === 'present') found.push({ file, real: realOf(dest), offset: r.offset });
    else if (r.status === 'failed' && !failedPaths.has(realOf(dest))) {
      failedPaths.add(realOf(dest));
      failed.push({ file, message: r.message });
    }
  }
  // A file in doubt for one section is left whole, under every name linked to it: none of its
  // sections is removed.
  const clear = found.filter(({ real }) => !failedPaths.has(real));
  found.length = 0;
  found.push(...clear);
  const firstSeen = new Map();
  found.forEach(({ real }, i) => { if (!firstSeen.has(real)) firstSeen.set(real, i); });
  found.sort((a, b) => firstSeen.get(a.real) - firstSeen.get(b.real) || b.offset - a.offset);
  return { present: found.map(({ file }) => file), failed };
}

// Remove devkit's sections and nothing else. A file left empty is kept and reported. `inspected`
// is every section uninstall looked for, present or not: each is checked again on the file as it is
// now, so a file that turned doubtful for any of them since keeps every section.
export async function uninstallSections(files, inspected = files) {
  const results = { removed: 0, skipped: 0, failed: 0 };
  // A file that failed once is not tried again for its next section, so it is reported once.
  const failedPaths = new Set();
  // Every section coming out of each file, so none comes out when one is in doubt.
  const ids = new Map();
  for (const file of uniqueSections(inspected)) {
    const real = realOf(expandPath(file.dest));
    ids.set(real, [...new Set([...(ids.get(real) ?? []), file.section])]);
  }
  console.log('');
  for (const file of uniqueSections(files)) {
    const dest = expandPath(file.dest);
    const real = realOf(dest);
    if (failedPaths.has(real)) continue;
    const result = await removeSectionFromFile(dest, { id: file.section, confirmSymlink: confirmSymlink(file.section), alongside: ids.get(real) });
    switch (result.status) {
      case 'removed':
        results.removed++;
        console.log(chalk.green(`  ✓ Removed the devkit ${file.section} section from ${result.path}${result.empty ? ' (now empty; delete it if you have no use for it)' : ''}`));
        break;
      case 'absent':
        break;
      case 'skipped-symlink':
        results.skipped++;
        printSkippedSymlink(result, file, null, { removing: true });
        break;
      case 'legacy-link':
        results.skipped++;
        printLegacyLink(result.path);
        break;
      default:
        results.failed++;
        failedPaths.add(real);
        console.log(chalk.red(`  ✗ ${file.name}: ${result.message}`));
    }
  }
  console.log('');
  const parts = [];
  if (results.removed) parts.push(chalk.green(`Removed ${results.removed} devkit section(s).`));
  if (results.skipped) parts.push(chalk.yellow(`Skipped ${results.skipped} (see above).`));
  if (results.failed) parts.push(chalk.red(`${results.failed} failed.`));
  console.log(parts.length ? parts.join(' ') : chalk.gray('No devkit sections to remove.'));
  return results;
}

// Install files
// `environments` are the ones the run selected; without them, those the files name.
export async function installFiles(files, { environments } = {}) {
  // Reset overwrite strategy for each installation
  overwriteStrategy = null;

  if (files.some(file => file.src.startsWith('skills/'))) {
    const syncResult = syncSkillMetadata(ROOT_DIR, { apply: true });
    if (syncResult.updated.length > 0) {
      console.log(chalk.gray(`  Synced Codex metadata for ${syncResult.updated.length} skill(s)`));
    }
    for (const error of syncResult.errors) {
      console.log(chalk.red(`  ✗ Failed to sync ${error.skill} metadata: ${error.message}`));
    }
    if (syncResult.errors.length > 0) {
      throw new Error('Skill metadata sync failed. Fix the errors above before installing.');
    }
  }

  // Resolve API keys before copying
  const envVars = await resolveApiKeys(files);

  const results = {
    copied: 0,
    skipped: 0,
    failed: 0
  };

  console.log('');
  console.log(chalk.cyan('Installing...'));
  console.log('');

  const sectionFiles = files.filter(file => file.mode === 'section');
  const repoUrl = sectionFiles.length ? repoUrlFor(ROOT_DIR) : null;
  const legacyReported = new Set();
  // Worked out when the first section is reached, once this run's links are done.
  let blocked = null;

  // Sections never reach copyFile or linkFile: an instruction file is added to, never replaced.
  // They come last, so the workflow section can check the links it routes to are really there.
  const ordered = [...files.filter(file => file.mode !== 'section'), ...sectionFiles];
  for (const file of ordered) {
    const result = file.mode === 'section'
      ? await installSection(file, repoUrl, legacyReported, blocked ??= preflightSections(sectionFiles, repoUrl))
      : file.mode === 'link'
        ? await linkFile(file)
        : await copyFile(file, envVars);
    if (result.success) {
      if (result.skipped) {
        results.skipped++;
      } else {
        results.copied++;
      }
    } else {
      results.failed++;
    }
  }

  reportOldLinks(new Set(environments ?? files.flatMap(file => file.environments ?? [])), legacyReported);

  console.log('');
  console.log(chalk.cyan('─'.repeat(40)));
  console.log('');

  if (results.copied > 0) {
    console.log(chalk.green(`  ✓ ${results.copied} file(s) installed`));
  }
  if (results.skipped > 0) {
    console.log(chalk.gray(`  ○ ${results.skipped} file(s) skipped`));
  }
  if (results.failed > 0) {
    console.log(chalk.red(`  ✗ ${results.failed} file(s) failed`));
  }

  console.log('');

  if (results.copied > 0 || results.skipped > 0) {
    console.log(chalk.green('Done! Restart your AI coding tools to pick up the settings.'));
  }

  return results;
}
