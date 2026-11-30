#!/usr/bin/env node
// devkit-config — print the one effective version of a workflow config section.
//
// Skills call this at the step that needs a setting, e.g.
//   ~/.config/devkit/bin/devkit-config publish
// and follow what it prints instead of their built-in default.
//
// Layers, first match wins per section (the whole section is replaced, never merged):
//   1. <worktree>/.devkit/workflow.local.md        (local)
//   2. <main checkout>/.devkit/workflow.local.md   (local, main checkout) — gitignored files
//      do not exist in a fresh worktree, so the main checkout's copy is consulted too
//   3. <project>/.devkit/workflow.md               (project)
//   4. $DEVKIT_CONFIG_HOME/workflow.md             (user; default ~/.config/devkit)
//   5. nothing → "# source: default": the skill uses its own default
//
// A section whose body is `none` stops the fall-through (opt out of a lower layer).
// Exit codes: 0 resolved (including default), 1 doctor found problems, 2 usage or read error.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const SECTIONS = ['docs', 'tracking', 'publish', 'review-peers', 'review-rules'];
export const LOCAL_MARKER = 'devkit:local';
const MARKER_LINE = /^\s*<!--\s*devkit:local\b.*-->\s*$/;
const LOCAL_FILE = 'workflow.local.md';
const PROJECT_FILE = 'workflow.md';

function configHome() {
  if (process.env.DEVKIT_CONFIG_HOME) return process.env.DEVKIT_CONFIG_HOME;
  const xdg = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config');
  return path.join(xdg, 'devkit');
}

function git(cwd, ...args) {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8' });
  return r.status === 0 ? r.stdout.trim() : null;
}

const MAIN_UNKNOWN = `cannot locate the main checkout of this worktree (its git dir is not "<checkout>/.git"), so its .devkit/${LOCAL_FILE} is not consulted; copy that file into this worktree if you need it`;

// Where the project lives: the git worktree root, else the nearest ancestor holding .devkit/.
// In a linked worktree, mainRoot is the main checkout, whose gitignored local file the
// worktree doesn't have. Git can name it only when the common git dir is <checkout>/.git;
// a --separate-git-dir repo sets mainUnknown instead, and a bare repo has no main checkout.
function findProject(cwd) {
  const top = git(cwd, 'rev-parse', '--show-toplevel');
  if (top) {
    let mainRoot = null;
    let mainUnknown = false;
    const gitDir = git(cwd, 'rev-parse', '--path-format=absolute', '--git-dir');
    const common = git(cwd, 'rev-parse', '--path-format=absolute', '--git-common-dir');
    if (gitDir && common && fs.realpathSync(gitDir) !== fs.realpathSync(common)) {
      if (path.basename(common) === '.git') mainRoot = path.dirname(common);
      else if (git(cwd, 'config', '--file', path.join(common, 'config'), '--bool', 'core.bare') !== 'true') mainUnknown = true;
    }
    return { root: top, mainRoot, mainUnknown, isGit: true };
  }
  for (let dir = path.resolve(cwd); ; dir = path.dirname(dir)) {
    if (fs.existsSync(path.join(dir, '.devkit'))) return { root: dir, mainRoot: null, mainUnknown: false, isGit: false };
    if (path.dirname(dir) === dir) return { root: null, mainRoot: null, mainUnknown: false, isGit: false };
  }
}

export function layers(cwd) {
  const project = findProject(cwd);
  const list = [];
  if (project.root) list.push({ label: 'local', file: path.join(project.root, '.devkit', LOCAL_FILE) });
  if (project.mainRoot) list.push({ label: 'local, main checkout', file: path.join(project.mainRoot, '.devkit', LOCAL_FILE) });
  if (project.root) list.push({ label: 'project', file: path.join(project.root, '.devkit', PROJECT_FILE) });
  list.push({ label: 'user', file: path.join(configHome(), PROJECT_FILE) });
  return { project, layers: list };
}

// CommonMark fences: an opening backtick fence's info string has no backticks (else the
// line is inline code), and only a bare fence of the same character, at least as long, closes it.
const FENCE_OPEN = /^ {0,3}(?:(`{3,})[^`]*|(~{3,}).*)$/;

function closesFence(line, fence) {
  const m = line.match(/^ {0,3}(`{3,}|~{3,})\s*$/);
  return m !== null && m[1][0] === fence[0] && m[1].length >= fence.length;
}

// Split a markdown file into its `## name` sections. Fenced code is content, never a heading,
// and a marker line inside fenced code is kept as content.
export function parseSections(text) {
  const sections = new Map();
  const warnings = [];
  let current = null;
  let fence = null;
  const flush = () => {
    if (!current) return;
    const bodyText = current.lines.join('\n').trim();
    if (sections.has(current.name)) warnings.push(`duplicate section "## ${current.name}" (the first one is used)`);
    else sections.set(current.name, bodyText);
  };
  for (const line of text.split(/\r?\n/)) {
    if (fence) {
      if (closesFence(line, fence)) fence = null;
      if (current) current.lines.push(line);
      continue;
    }
    const open = line.match(FENCE_OPEN);
    if (open) {
      fence = open[1] || open[2];
      if (current) current.lines.push(line);
      continue;
    }
    const heading = line.match(/^##\s+(.+?)\s*#*\s*$/);
    if (heading) {
      flush();
      current = { name: heading[1].trim(), lines: [] };
      continue;
    }
    if (current && !MARKER_LINE.test(line)) current.lines.push(line);
  }
  flush();
  return { sections, warnings };
}

function readLayer(layer) {
  let text;
  try {
    text = fs.readFileSync(layer.file, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw new Error(`cannot read ${layer.file}: ${error.message}`);
  }
  const { sections, warnings } = parseSections(text);
  for (const name of sections.keys()) {
    if (!SECTIONS.includes(name)) warnings.push(`unknown section "## ${name}" (known: ${SECTIONS.join(', ')})`);
  }
  for (const [name, content] of sections) {
    if (SECTIONS.includes(name) && content === '') warnings.push(`empty section "## ${name}" is ignored; write "none" to switch it off`);
  }
  return { ...layer, text, sections, warnings };
}

export function loadLayers(cwd) {
  const { project, layers: list } = layers(cwd);
  const loaded = [];
  for (const layer of list) {
    const read = readLayer(layer);
    if (read) loaded.push(read);
  }
  return { project, loaded };
}

export function resolve(loaded, name) {
  for (const layer of loaded) {
    const content = layer.sections.get(name);
    if (content) return { layer, content };
  }
  return null;
}

// Read layers in order and stop at the first that resolves the section, so a broken
// lower layer that cannot change the answer cannot block it either.
function printSection(cwd, name) {
  const { project, layers: list } = layers(cwd);
  if (project.mainUnknown) process.stderr.write(`devkit-config: ${MAIN_UNKNOWN}\n`);
  for (const layer of list) {
    const read = readLayer(layer);
    if (!read) continue;
    for (const w of read.warnings) process.stderr.write(`devkit-config: ${read.file}: ${w}\n`);
    const content = read.sections.get(name);
    if (content) {
      process.stdout.write(`# source: ${read.file} (${read.label})\n${content}\n`);
      return 0;
    }
  }
  process.stdout.write('# source: default\n');
  return 0;
}

function startsWithMarker(file) {
  try {
    const fd = fs.openSync(file, 'r');
    const buf = Buffer.alloc(256);
    const n = fs.readSync(fd, buf, 0, 256, 0);
    fs.closeSync(fd);
    return buf.subarray(0, n).toString('utf8').split('\n')[0].match(MARKER_LINE) !== null;
  } catch {
    return false;
  }
}

function doctor(cwd) {
  const { project, loaded } = loadLayers(cwd);
  const problems = [];
  const notes = [];

  console.log('Layers (first match wins per section):');
  for (const layer of layers(cwd).layers) {
    const found = loaded.find(l => l.file === layer.file);
    console.log(`  ${layer.label.padEnd(22)} ${found ? 'found  ' : 'absent '} ${layer.file}`);
  }

  for (const layer of loaded) for (const w of layer.warnings) notes.push(`${layer.file}: ${w}`);
  if (project.mainUnknown) notes.push(MAIN_UNKNOWN);

  if (project.isGit) {
    const locals = loaded.filter(l => l.label.startsWith('local'));
    for (const layer of locals) {
      const repoRoot = path.dirname(path.dirname(layer.file));
      const tracked = spawnSync('git', ['ls-files', '--error-unmatch', '--', layer.file], { cwd: repoRoot, stdio: 'ignore' }).status === 0;
      const ignored = spawnSync('git', ['check-ignore', '-q', '--', layer.file], { cwd: repoRoot }).status === 0;
      if (tracked) problems.push(`${layer.file} is committed to git; run "git rm --cached .devkit/${LOCAL_FILE}" and add it to .git/info/exclude`);
      else if (!ignored) problems.push(`${layer.file} is not ignored by git; add ".devkit/${LOCAL_FILE}" to .git/info/exclude`);
      if (!startsWithMarker(layer.file)) notes.push(`${layer.file} does not start with the "<!-- ${LOCAL_MARKER} — never commit -->" marker`);
    }
    // Any marked file git would commit (tracked, or untracked and not ignored) is a leak waiting to happen.
    // NUL-delimited so git never quotes a name, and a listing failure is a problem, never "no files".
    const listing = spawnSync('git', ['ls-files', '-z', '-co', '--exclude-standard'], {
      cwd: project.root, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024,
    });
    if (listing.status !== 0) {
      problems.push(`cannot list the files git would commit, so the leak scan did not run: ${(listing.error && listing.error.message) || listing.stderr.trim()}`);
    } else {
      for (const rel of listing.stdout.split('\0')) {
        if (!rel) continue;
        const abs = path.join(project.root, rel);
        if (locals.some(l => l.file === abs)) continue;
        if (startsWithMarker(abs)) problems.push(`${rel} is marked ${LOCAL_MARKER} but is not ignored by git`);
      }
    }
  } else if (project.root) {
    notes.push('not a git repository: ignore checks skipped');
  }

  console.log('\nSections:');
  for (const name of SECTIONS) {
    const hit = resolve(loaded, name);
    const off = hit && hit.content.toLowerCase() === 'none' ? '  (switched off)' : '';
    console.log(`  ${name.padEnd(14)} ${hit ? `${hit.layer.label}  ${hit.layer.file}${off}` : 'default'}`);
  }

  if (notes.length) {
    console.log('\nWarnings:');
    for (const n of notes) console.log(`  - ${n}`);
  }
  if (problems.length) {
    console.log('\nProblems:');
    for (const p of problems) console.log(`  - ${p}`);
    return 1;
  }
  console.log('\nOK');
  return 0;
}

const USAGE = `usage: devkit-config <section>    print the effective section (${SECTIONS.join(' | ')})
       devkit-config --doctor     show every layer, where each section resolves from, and leaks`;

export function main(argv, cwd = process.cwd()) {
  const [arg, ...rest] = argv;
  if (!arg || rest.length || arg === '--help' || arg === '-h') {
    process.stderr.write(`${USAGE}\n`);
    return 2;
  }
  try {
    if (arg === '--doctor') return doctor(cwd);
    if (!SECTIONS.includes(arg)) {
      process.stderr.write(`devkit-config: unknown section "${arg}" (known: ${SECTIONS.join(', ')})\n`);
      return 2;
    }
    return printSection(cwd, arg);
  } catch (error) {
    process.stderr.write(`devkit-config: ${error.message}\n`);
    return 2;
  }
}

const invokedDirectly = (() => {
  try {
    return fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();
if (invokedDirectly) process.exitCode = main(process.argv.slice(2));
