import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import chalk from 'chalk';
import { syncSkillMetadata } from './skill-sync.js';
import { exists, isInPlace, lstatOrNull, replaceDirectoryWithSymlink, replaceFileAtomically, replaceSymlinkAtomically, sameIdentity, statOrNull } from './replace.js';
import { ask } from './prompt.js';
import { OLD_INSTRUCTION_LINKS, missingRoutingSkills, getFilesForPackages } from './packages.js';
import {
  applySectionsToFile, removeSectionFromFile, inspectSection, upsertSection, previewSections, targetOf, isLegacyDevkitLink, repoUrlFor, homeDir,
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

// The devkit checkout's .env holds API keys between runs. DEVKIT_ENV_FILE points elsewhere,
// so a test never reads or writes a real key.
function envFilePath() {
  return process.env.DEVKIT_ENV_FILE || path.join(ROOT_DIR, '.env');
}

// One line of .env as [name, value], or null for a comment, a blank line or anything else.
function parseEnvLine(line) {
  const trimmed = line.trim();
  const eq = trimmed.indexOf('=');
  if (trimmed.startsWith('#') || eq === -1) return null;
  return [trimmed.slice(0, eq).trim(), trimmed.slice(eq + 1).trim()];
}

// Load .env file into a key-value map
function loadEnv() {
  const envPath = envFilePath();
  const vars = {};
  try {
    const content = fs.readFileSync(envPath, 'utf-8');
    for (const line of content.split('\n')) {
      const entry = parseEnvLine(line);
      if (entry) vars[entry[0]] = entry[1];
    }
  } catch {
    // .env is optional
  }
  return vars;
}

// Save the keys typed in this run to .env for future runs. The file is the user's, so every other
// line stays as it is: a name already there gets its value where it stands (the last one, which is
// the one loadEnv uses), and a new one goes at the end.
function saveEnv(vars) {
  const envPath = envFilePath();
  let content = '';
  try {
    content = fs.readFileSync(envPath, 'utf-8');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const lines = content.replace(/\n$/, '').split('\n');
  if (content === '') lines.pop();
  for (const [key, value] of Object.entries(vars)) {
    const at = lines.findLastIndex(line => parseEnvLine(line)?.[0] === key);
    if (at === -1) lines.push(`${key}=${value}`);
    else lines[at] = `${key}=${value}`;
  }
  // Through a link, so the link stays. A file the user made read-only is not written.
  const real = exists(envPath) ? fs.realpathSync(envPath) : envPath;
  if (exists(real)) fs.accessSync(real, fs.constants.W_OK);
  replaceFileAtomically(real, lines.join('\n') + '\n', PRIVATE);
}

// A file that can hold an API key is for its owner only.
const PRIVATE = 0o600;

// Takes everyone else's access off such a file when it is already there. Its content is not touched,
// so this also goes for one the user keeps. A link is not followed: the file it points at may be
// shared on purpose, so the user is told instead. Returns whether a key may be written there: no
// file yet, or a regular file that only its owner can open. Windows is the exception: its modes say
// nothing about who can open a file, so there the user is warned and the key may still be written.
function tighten(filePath) {
  if (!exists(filePath)) return true;
  const stat = statOrNull(filePath);
  if (stat === null || !stat.isFile()) return false;
  const mode = Number(stat.mode) & 0o777;
  if ((mode & 0o077) === 0) return true;
  try {
    if (fs.lstatSync(filePath).isSymbolicLink()) {
      const real = fs.realpathSync(filePath);
      console.log(chalk.yellow(`  ! ${filePath} can hold an API key, and other users of this machine can open the file it links to. To stop that: chmod 600 ${real}`));
      return false;
    }
    fs.chmodSync(filePath, mode & 0o700);
    // Windows, and some mounted disks, take the call and change nothing. Never say it is private then.
    if ((fs.statSync(filePath).mode & 0o077) !== 0) {
      console.log(chalk.yellow(`  ! ${filePath} can hold an API key, and devkit could not limit who can open it. Check its permissions`));
      return process.platform === 'win32';
    }
    console.log(chalk.gray(`  ${filePath} can hold an API key: only you can read it now`));
    return true;
  } catch (error) {
    console.log(chalk.yellow(`  ! Could not make ${filePath} readable only by you: ${error.message}`));
    return false;
  }
}

// A ~/.mcp.json the user keeps from an older install can still pass its key as an argument.
function warnKeyOnCommandLine(filePath) {
  try {
    if (!fs.statSync(filePath).isFile() || !fs.readFileSync(filePath, 'utf-8').includes('"--api-key"')) return;
  } catch {
    return;
  }
  console.log(chalk.yellow(`  ! ${filePath} passes an API key on the command line, where other users of this machine can see it. Move it to that server's "env", or run this again and overwrite the file`));
}

// A token in a source file that stands for an API key.
const PLACEHOLDER = /__([A-Z0-9_]+)__/g;

// Scan source files for __PLACEHOLDER__ tokens: key -> destinations that carry it
function findPlaceholders(files) {
  const keys = new Map();
  for (const file of files) {
    const srcPath = path.join(ROOT_DIR, file.src);
    try {
      const content = fs.readFileSync(srcPath, 'utf-8');
      for (const match of content.matchAll(PLACEHOLDER)) {
        if (!keys.has(match[1])) keys.set(match[1], new Set());
        keys.get(match[1]).add(file.dest);
      }
    } catch { /* skip missing files */ }
  }
  return keys;
}

// Prompt user for any missing API keys before installation
async function resolveApiKeys(files) {
  const mayHoldKey = tighten(envFilePath());
  const envVars = loadEnv();
  // Without a terminal an existing destination is always kept, so only a file about to be
  // copied fresh can carry a placeholder, and only those count.
  const copied = files.filter(file => file.mode !== 'section');
  const writable = process.stdin.isTTY === true
    ? copied
    : copied.filter(file => file.mode !== 'link' && !exists(expandPath(file.dest)));
  const needed = findPlaceholders(writable);
  const typed = {};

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
      envVars[key] = typed[key] = value.trim();
    }
  }

  if (Object.keys(typed).length > 0) {
    try {
      if (!mayHoldKey) throw new Error(statOrNull(envFilePath()) ? 'it is not a file that only you can open' : 'it is a link that leads nowhere');
      saveEnv(typed);
      console.log(chalk.gray('  Saved to .env for future runs'));
    } catch (error) {
      console.log(chalk.yellow(`  ! Not saved for future runs in ${envFilePath()}: ${error.message}`));
    }
  }

  return envVars;
}

// Substitute __PLACEHOLDER__ tokens in file content
function substituteEnvVars(content, envVars) {
  return content.replace(PLACEHOLDER, (match, key) => {
    return envVars[key] ?? match;
  });
}

// Expand ~ to home directory
function expandPath(filePath) {
  if (filePath.startsWith('~')) {
    return path.join(homeDir(), filePath.slice(1));
  }
  return filePath;
}

// Overwrite strategy state
let overwriteStrategy = null; // null, 'all', 'none'

// Is this item's destination devkit's own: a symlink back into it, or the source itself? After an
// install, that is the test for "this skill is usable": a kept conflicting destination is not.
export function isLinkedFromDevkit(file) {
  return isInPlace(expandPath(file.dest), path.join(ROOT_DIR, file.src));
}

// Prompt for overwrite handling
async function handleExistingFile(destPath) {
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

// What is at the destination now, null for nothing. The user agreed to replace what was `found`
// before they were asked. Something else that took its place since, a folder above it turned into a
// link included, is left alone.
function stillReplaceable(destPath, found) {
  const now = lstatOrNull(destPath);
  // A new entry can get the number of one that was just deleted, but not its time of birth.
  if (now !== null && !(sameIdentity(found, now) && found.birthtimeNs === now.birthtimeNs)) {
    throw new Error('something else was put there in the meantime, so it is left as it is');
  }
  return now;
}

// Ensure directory exists
function ensureDir(dirPath) {
  if (!exists(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

// Copy a single file, substituting env vars
async function copyFile(file, envVars) {
  const srcPath = path.join(ROOT_DIR, file.src);
  const destPath = expandPath(file.dest);
  const destDir = path.dirname(destPath);

  // Check if source exists
  if (!exists(srcPath)) {
    console.log(chalk.red(`  ✗ Source not found: ${file.src}`));
    return { success: false, skipped: false, file };
  }

  if (sameIdentity(lstatOrNull(destPath), lstatOrNull(srcPath))) {
    console.log(chalk.gray(`  ○ Already in place ${file.name}`));
    return { success: true, skipped: true, file };
  }

  const found = lstatOrNull(destPath);
  if (found !== null) {
    const shouldOverwrite = await handleExistingFile(destPath);
    if (!shouldOverwrite) {
      console.log(chalk.gray(`  ○ Skipped ${file.name}`));
      if (findPlaceholders([file]).size > 0) {
        tighten(destPath);
        warnKeyOnCommandLine(destPath);
      }
      return { success: true, skipped: true, file };
    }
  }

  // Any failure here, such as a regular file where a parent directory should be, is reported for
  // this destination and the run goes on to the next.
  try {
    // The source is read before anything at the destination changes.
    const source = fs.readFileSync(srcPath, 'utf-8');
    ensureDir(destDir);
    stillReplaceable(destPath, found);
    replaceFileAtomically(destPath, substituteEnvVars(source, envVars), source.search(PLACEHOLDER) === -1 ? undefined : PRIVATE);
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

  if (!exists(srcPath)) {
    console.log(chalk.red(`  ✗ Source not found: ${file.src}`));
    return { success: false, skipped: false, file };
  }

  // Already there → silent no-op
  if (isLinkedFromDevkit(file)) {
    return { success: true, skipped: true, file };
  }

  const found = lstatOrNull(destPath);
  if (found !== null) {
    const shouldOverwrite = await handleExistingFile(destPath);
    if (!shouldOverwrite) {
      console.log(chalk.gray(`  ○ Skipped ${file.name}`));
      return { success: true, skipped: true, file };
    }
  }

  // As in copyFile, a failure is reported for this destination and the run goes on.
  try {
    ensureDir(destDir);
    const now = stillReplaceable(destPath, found);
    let left = null;
    if (now === null) fs.symlinkSync(srcPath, destPath);
    else if (now.isDirectory()) left = replaceDirectoryWithSymlink(srcPath, destPath);
    else replaceSymlinkAtomically(srcPath, destPath);
    console.log(chalk.green(`  ✓ Linked ${file.name}`));
    if (left) console.log(chalk.yellow(`  ! The folder that was there could not be deleted; it is in ${left}`));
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
async function installSection(file, url, legacyReported, plan) {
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
    // Not in the plan when its skills were linked after it was made, while a prompt waited.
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
  // What goes into each file, and which files are held back. Worked out when the first section is
  // reached, once this run's links are done.
  let sectionPlan = null;

  // Sections never reach copyFile or linkFile: an instruction file is added to, never replaced.
  // They come last, so the workflow section can check the links it routes to are really there.
  const ordered = [...files.filter(file => file.mode !== 'section'), ...sectionFiles];
  for (const file of ordered) {
    const result = file.mode === 'section'
      ? await installSection(file, repoUrl, legacyReported, sectionPlan ??= preflightSections(sectionFiles, repoUrl))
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

  if (results.failed > 0) {
    console.log(chalk.yellow(`Not finished: ${results.failed} file(s) failed. Fix what is reported above, then re-run.`));
  } else if (results.copied > 0 || results.skipped > 0) {
    console.log(chalk.green('Done! Restart your AI coding tools to pick up the settings.'));
  }

  return results;
}
