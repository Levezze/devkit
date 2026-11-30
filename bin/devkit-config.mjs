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
// A machine-only section (`links`) skips the project layer: a committed file never decides it.
// Exit codes: 0 resolved (including default), 1 doctor found problems, 2 usage or read error.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const SECTIONS = ['docs', 'tracking', 'publish', 'links', 'review-peers', 'review-rules'];
export const LOCAL_MARKER = 'devkit:local';
const MARKER_LINE = /^\s*<!--\s*devkit:local\b.*-->\s*$/;
const LOCAL_FILE = 'workflow.local.md';
const PROJECT_FILE = 'workflow.md';
const MACHINE_ONLY = new Set(['links']);
// Why a layer may not decide a machine-only section: the committed project file, or a local
// file that could ship with the repo: tracked or staged under any case variant, a `.devkit`
// that is a symlink, or a real path other than its literal one. Fails closed: outside a git
// repo, or if git or the filesystem can't say, the local file is skipped.
function untrusted(layer) {
  if (layer.label === 'project') return 'machine-only section';
  if (!layer.label.startsWith('local')) return null;
  if (!layer.git) return `${layer.file} is not in a git repository, so its provenance can't be checked`;
  if (layer.distrust === undefined) layer.distrust = checkLocal(layer.file);
  return layer.distrust;
}
function checkLocal(file) {
  const devkit = path.dirname(file);
  const root = path.dirname(devkit);
  try {
    if (fs.lstatSync(devkit).isSymbolicLink()) return `${devkit} is a symlink`;
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    return `cannot check ${devkit}: ${error.message}`;
  }
  const tracked = trackedLocal(root);
  if (tracked === null) return `cannot ask git whether ${file} is tracked`;
  if (tracked) return `${file} is tracked`;
  try {
    const expected = path.join(fs.realpathSync.native(root), '.devkit', LOCAL_FILE);
    if (fs.realpathSync.native(file) !== expected) return `${file} resolves to another path`;
  } catch (error) {
    if (error.code !== 'ENOENT') return `cannot check ${file}: ${error.message}`;
  }
  return null;
}
// The index entry that ships the local file under any case variant (or a tracked `.devkit`
// symlink), false when there is none, null when git can't say.
function trackedLocal(root) {
  const r = spawnSync('git', ['ls-files', '-z', '--', ':(icase).devkit'], { cwd: root, encoding: 'utf8' });
  if (r.error || r.status !== 0) return null;
  return r.stdout.split('\0').find(f => ['.devkit', `.devkit/${LOCAL_FILE}`].includes(f.toLowerCase())) || false;
}
const skipped = (layer, name) => MACHINE_ONLY.has(name) && untrusted(layer) !== null;

function configHome() {
  if (process.env.DEVKIT_CONFIG_HOME) return process.env.DEVKIT_CONFIG_HOME;
  const xdg = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config');
  return path.join(xdg, 'devkit');
}

// Run git and return its output minus the final line terminator (paths may end in spaces),
// or null when git ran and refused (e.g. not a repository). Git failing to run at all is an
// error: treating it as "not a repository" would silently skip every git-based check.
function git(cwd, ...args) {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8' });
  if (r.error) throw new Error(`cannot run git: ${r.error.message}`);
  return r.status === 0 ? r.stdout.replace(/\r?\n$/, '') : null;
}

const MAIN_UNKNOWN = `cannot locate the main checkout of this worktree (its git dir is not "<checkout>/.git"), so its .devkit/${LOCAL_FILE} is not consulted; copy that file into this worktree if you need it`;

// Where the project lives: the git worktree root, else the nearest ancestor holding .devkit/.
// In a linked worktree, mainRoot is the main checkout, whose gitignored local file the
// worktree doesn't have. Git can name it only when the common git dir is <checkout>/.git;
// a --separate-git-dir repo sets mainUnknown instead, and a bare repo has no main checkout.
function findProject(cwd) {
  const probe = spawnSync('git', ['rev-parse', '--show-toplevel'], {
    cwd, encoding: 'utf8', env: { ...process.env, LC_ALL: 'C', LANGUAGE: '' },
  });
  if (probe.error) throw new Error(`cannot run git: ${probe.error.message}`);
  // Only git's plain "not a git repository (or any of the parent directories)" means the
  // directory is outside git. Any other refusal (dubious ownership, a corrupt config, a .git
  // file pointing at a moved git dir) must not silently skip every git-based check.
  if (probe.status !== 0 && !/not a git repository \(or any of the parent directories\)/.test(probe.stderr)) {
    throw new Error(`git cannot read this repository: ${probe.stderr.trim()}`);
  }
  const top = probe.status === 0 ? probe.stdout.replace(/\r?\n$/, '') : null;
  if (top) {
    let mainRoot = null;
    let mainUnknown = false;
    const gitDir = git(cwd, 'rev-parse', '--path-format=absolute', '--git-dir');
    const common = git(cwd, 'rev-parse', '--path-format=absolute', '--git-common-dir');
    if (gitDir && common && fs.realpathSync(gitDir) !== fs.realpathSync(common)) {
      const bare = git(cwd, 'config', '--file', path.join(common, 'config'), '--bool', 'core.bare') === 'true';
      if (bare) { /* a bare repo has no main checkout */ }
      else if (path.basename(common) === '.git') mainRoot = path.dirname(common);
      else mainUnknown = true;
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
  if (project.root) list.push({ label: 'local', file: path.join(project.root, '.devkit', LOCAL_FILE), git: project.isGit });
  if (project.mainRoot) list.push({ label: 'local, main checkout', file: path.join(project.mainRoot, '.devkit', LOCAL_FILE), git: true });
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

// Split a markdown file into its `## name` sections. Fenced code and multi-line HTML comments
// are content, never a heading, and a marker line inside fenced code is kept as content.
export function parseSections(text) {
  text = text.replace(/^\uFEFF/, '');
  const sections = new Map();
  const warnings = [];
  let current = null;
  let fence = null;
  let comment = false;
  const flush = () => {
    if (!current) return;
    // Drop surrounding blank lines only, so an indented code block keeps its first indent.
    const bodyText = current.lines.join('\n').replace(/^(?:[ \t]*\n)+/, '').trimEnd();
    if (sections.has(current.name)) warnings.push(`duplicate section "## ${current.name}" (the first one is used)`);
    else sections.set(current.name, bodyText);
  };
  for (const line of text.split(/\r?\n/)) {
    if (comment) {
      if (line.includes('-->')) comment = false;
      if (current) current.lines.push(line);
      continue;
    }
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
    if (/^ {0,3}<!--/.test(line) && !line.slice(line.indexOf('<!--') + 4).includes('-->')) {
      comment = true;
      if (current) current.lines.push(line);
      continue;
    }
    const heading = line.match(/^ {0,3}##[ \t]+(.+?)(?:[ \t]+#+)?[ \t]*$/);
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
    // Absent is fine; a symlink whose target moved is a broken layer, never a silent fall-through.
    let dangling = false;
    if (error.code === 'ENOENT') {
      try { dangling = fs.lstatSync(layer.file).isSymbolicLink(); } catch { /* truly absent */ }
      if (!dangling) return null;
    }
    throw new Error(`cannot read ${layer.file}: ${dangling ? 'it is a symlink to a missing file' : error.message}`);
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
    if (skipped(layer, name)) continue;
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
    if (skipped(layer, name)) continue;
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

// First line of a file is the local marker? Throws when the file can't be read, so a
// failed read is never mistaken for "not marked".
function firstLineIsMarker(text) {
  return MARKER_LINE.test(text.split('\n')[0]);
}

function startsWithMarker(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const buf = Buffer.alloc(256);
    const n = fs.readSync(fd, buf, 0, 256, 0);
    return firstLineIsMarker(buf.subarray(0, n).toString('utf8'));
  } finally {
    fs.closeSync(fd);
  }
}

// A deliberately loose prefilter: every file containing the marker text at all, binary or not,
// so a BOM or a -diff attribute cannot hide one. The first-line check below decides.

function stagedBlob(root, rel) {
  // `:0:` names stage 0 explicitly, so a path like "1:1 notes.md" is not read as a stage number.
  // Only the first line matters, so cap the read: ENOBUFS still returns the leading bytes.
  const r = spawnSync('git', ['cat-file', 'blob', `:0:${rel}`], { cwd: root, encoding: 'utf8', maxBuffer: 4096 });
  if (r.error && r.error.code === 'ENOBUFS') return r.stdout;
  if (r.error || r.status !== 0) throw new Error((r.error && r.error.message) || r.stderr.trim() || 'git cat-file failed');
  return r.stdout;
}

// Every marked file git would commit: the staged copy (what `git commit` publishes) and the
// working-tree copy of tracked or untracked, non-ignored files (what `git add` would stage).
// git grep finds candidates without following symlinks; each is confirmed on its first line.
function scanForMarkedFiles(root, skip) {
  const found = [];
  const problems = [];
  for (const where of ['staged', 'working tree']) {
    const scope = where === 'staged' ? '--cached' : '--untracked';
    const r = spawnSync('git', ['-c', 'submodule.recurse=false', '-c', 'color.ui=never', 'grep', scope, '--no-recurse-submodules', '--no-color', '-z', '-l', '-a', '-F', '-e', LOCAL_MARKER], {
      cwd: root, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024,
    });
    const stderr = (r.stderr || '').trim();
    if (r.error || (r.status !== 0 && r.status !== 1) || stderr) {
      problems.push(`the ${where} leak scan is incomplete, so a marked file may be unchecked: ${(r.error && r.error.message) || stderr}`);
    }
    for (const rel of (r.stdout || '').split('\0')) {
      if (!rel) continue;
      const abs = path.join(root, rel);
      if (skip.has(abs)) continue;
      try {
        const marked = where === 'staged'
          ? firstLineIsMarker(stagedBlob(root, rel))
          : fs.lstatSync(abs).isFile() && startsWithMarker(abs);
        if (marked) found.push(`${rel} is marked ${LOCAL_MARKER} but its ${where} copy is not ignored by git`);
      } catch (error) {
        problems.push(`cannot read ${rel} to check it for the ${LOCAL_MARKER} marker: ${error.message}`);
      }
    }
  }
  return [...found, ...problems];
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
  for (const layer of loaded) for (const name of MACHINE_ONLY) {
    if (skipped(layer, name) && layer.sections.has(name)) notes.push(`${layer.file}: "## ${name}" ignored: ${untrusted(layer)}`);
  }
  if (project.mainUnknown) notes.push(MAIN_UNKNOWN);

  if (project.isGit) {
    // Every reserved local path is checked against the index, whether or not it exists on disk:
    // one staged and then deleted from the working tree is still in the next commit.
    const locals = layers(cwd).layers.filter(l => l.label.startsWith('local'));
    for (const layer of locals) {
      const repoRoot = path.dirname(path.dirname(layer.file));
      const exclude = git(repoRoot, 'rev-parse', '--path-format=absolute', '--git-path', 'info/exclude') || '.git/info/exclude';
      const entry = fs.existsSync(repoRoot) ? trackedLocal(repoRoot) : false;
      const tracked = entry !== false;
      if (entry === null) problems.push(`cannot ask git whether ${layer.file} is tracked`);
      else if (tracked) problems.push(`${layer.file} is in git's index (staged or committed) as ${entry}; run "git rm --cached ${entry}" and add ".devkit/${LOCAL_FILE}" to ${exclude}`);
      if (!loaded.some(l => l.file === layer.file)) continue;
      const ignored = spawnSync('git', ['check-ignore', '-q', '--', layer.file], { cwd: repoRoot }).status === 0;
      if (!tracked && !ignored) problems.push(`${layer.file} is not ignored by git; add ".devkit/${LOCAL_FILE}" to ${exclude}`);
      let marked = false;
      try { marked = startsWithMarker(layer.file); } catch { /* read errors already surfaced by readLayer */ }
      if (!marked) notes.push(`${layer.file} does not start with the "<!-- ${LOCAL_MARKER} — never commit -->" marker`);
    }
    problems.push(...scanForMarkedFiles(project.root, new Set(locals.map(l => l.file))));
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
