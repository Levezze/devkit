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
// `peers` sets `review-peers` and `consult-peers` together: in each layer, the section asked for is
// looked up first, then `peers`, before the next layer is tried. So a project's `peers` wins over
// the user's own `review-peers`.
//
// A section whose body is `none` stops the fall-through (opt out of a lower layer).
// The branch under review must not steer its own review, so two layers are skipped before
// they are read:
//   - a machine-only section (`peers`, `review-peers`, `consult-peers`, `links`) is never taken from the project layer;
//   - inside git, a local file is trusted only when it belongs to this repository (not a
//     submodule), neither the index nor HEAD has it under any case variant, `.devkit` is not a
//     symlink, and its real path is its literal path. Anything else is skipped with a warning,
//     never an error, for every section;
//   - outside git no branch exists to steer anything, so a local file there is skipped only for
//     the machine-only sections, unless it is a dangling symlink or not a regular file.
// `--project-ref <rev>` reads the project layer from that commit instead of the working tree,
// so a review can take its rules from the PR's base branch rather than from the PR itself.
// Exit codes: 0 resolved (including default), 1 doctor found problems, 2 usage or read error.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const SECTIONS = ['docs', 'tracking', 'publish', 'links', 'peers', 'review-peers', 'review-rules', 'consult-peers', 'followups'];
export const LOCAL_MARKER = 'devkit:local';
const MARKER_LINE = /^\s*<!--\s*devkit:local\b.*-->\s*$/;
const LOCAL_FILE = 'workflow.local.md';
const PROJECT_FILE = 'workflow.md';
// Sections only a person's own files may set: never the project layer a branch carries.
export const MACHINE_ONLY = new Set(['links', 'peers', 'review-peers', 'consult-peers']);
// The section that sets several others together, by the name of each one it sets. It has to be
// machine-only when one of those is, or a branch could set that one through it.
const SHARED = new Map([['review-peers', 'peers'], ['consult-peers', 'peers']]);

function configHome() {
  if (process.env.DEVKIT_CONFIG_HOME) return process.env.DEVKIT_CONFIG_HOME;
  const xdg = process.env.XDG_CONFIG_HOME || path.join(process.env.HOME || os.homedir(), '.config');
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
    // Canonical roots, so a local file's real path equals its literal path unless something
    // under the root is a symlink or a case variant.
    return { root: fs.realpathSync.native(top), mainRoot: mainRoot && fs.realpathSync.native(mainRoot), mainUnknown, isGit: true };
  }
  for (let dir = path.resolve(cwd); ; dir = path.dirname(dir)) {
    if (fs.existsSync(path.join(dir, '.devkit'))) return { root: dir, mainRoot: null, mainUnknown: false, isGit: false };
    if (path.dirname(dir) === dir) return { root: null, mainRoot: null, mainUnknown: false, isGit: false };
  }
}

export function layers(cwd, { projectRef } = {}) {
  const project = findProject(cwd);
  if (projectRef && !project.isGit) throw new Error(`--project-ref ${projectRef} needs a git repository`);
  const list = [];
  const repoRoot = project.isGit ? project.root : null;
  if (project.root) list.push({ label: 'local', file: path.join(project.root, '.devkit', LOCAL_FILE), repoRoot });
  if (project.mainRoot) list.push({ label: 'local, main checkout', file: path.join(project.mainRoot, '.devkit', LOCAL_FILE), repoRoot: project.mainRoot });
  if (projectRef) list.push({ label: 'project', file: `${projectRef}:.devkit/${PROJECT_FILE}`, ref: projectRef, repoRoot: project.root });
  else if (project.root) list.push({ label: 'project', file: path.join(project.root, '.devkit', PROJECT_FILE) });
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

// The git entry that ships the local file under any case variant (or a tracked `.devkit`
// symlink): in the index, or with `head` also in HEAD (removed from the index, removal not
// yet committed). False when there is none, null when git can't say.
function trackedLocal(root, { head = false } = {}) {
  // --no-literal-pathspecs: an inherited GIT_LITERAL_PATHSPECS=1 would make `:(icase)` a literal name.
  const args = ['--no-literal-pathspecs', 'ls-files', '-z'];
  if (head) {
    const h = spawnSync('git', ['rev-parse', '--verify', '-q', 'HEAD'], { cwd: root, encoding: 'utf8' });
    if (h.error) return null;
    if (h.status === 0) args.push('--with-tree=HEAD'); // no commit yet: the index is the whole story
  }
  const r = spawnSync('git', [...args, '--', ':(icase).devkit'], { cwd: root, encoding: 'utf8' });
  if (r.error || r.status !== 0) return null;
  return r.stdout.split('\0').find(f => ['.devkit', `.devkit/${LOCAL_FILE}`].includes(f.toLowerCase())) || false;
}

// Why a local file may not be trusted, or null when it may; 'absent' when there is none.
// Checked before the file is opened, and fail-closed: any doubt skips the layer.
function localSkip(layer) {
  const file = layer.file;
  try { fs.lstatSync(file); } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return 'absent';
    return `cannot inspect ${file} (${error.message})`;
  }
  if (!layer.repoRoot) {
    // No branch can steer a file outside git, but one that can't be read is still skipped whole.
    let stat;
    try { stat = fs.statSync(file); } catch (error) {
      return error.code === 'ENOENT' ? `${file} is a dangling symlink` : `cannot inspect ${file} (${error.message})`;
    }
    if (!stat.isFile()) return `${file} is not a regular file`;
    layer.skipMachineOnly = true;
    return `${file} is not in a git repository (git: "not a git repository"), so git cannot vouch that it is untracked`;
  }
  const devkit = path.dirname(file);
  try {
    if (fs.lstatSync(devkit).isSymbolicLink()) return `${devkit} is a symlink`;
  } catch (error) {
    return `cannot inspect ${devkit} (${error.message})`;
  }
  let root;
  try { root = fs.realpathSync.native(layer.repoRoot); } catch (error) { return `cannot inspect ${layer.repoRoot} (${error.message})`; }
  // A submodule's files are not in this repo's index, so ls-files alone would call them untracked.
  const owner = spawnSync('git', ['rev-parse', '--show-toplevel'], { cwd: devkit, encoding: 'utf8' });
  if (owner.error) throw new Error(`cannot run git: ${owner.error.message}`);
  const ownerRoot = owner.status === 0 ? fs.realpathSync.native(owner.stdout.replace(/\r?\n$/, '')) : null;
  if (ownerRoot !== root) return `${file} belongs to another repository (${ownerRoot || 'unknown'}), such as a submodule`;
  const entry = trackedLocal(root, { head: true });
  if (entry === null) return `git cannot say whether ${file} is tracked`;
  if (entry) return `${file} is tracked by git as ${entry} (in the index or HEAD): a branch must not set its own review config`;
  let real;
  try { real = fs.realpathSync.native(file); } catch { return `${file} is a dangling symlink`; }
  if (real !== path.join(root, '.devkit', LOCAL_FILE)) return `${file} resolves to ${real} (a symlink or a case variant of the name)`;
  if (!fs.statSync(real).isFile()) return `${file} is not a regular file`;
  return null;
}

const MACHINE_ONLY_WHY = 'machine-only section';

// Why a layer is not consulted for a section, before reading it; null when it is.
export function skipReason(layer, name) {
  if (layer.label.startsWith('local')) {
    if (layer.skip === undefined) layer.skip = localSkip(layer);
    if (layer.skipMachineOnly && !MACHINE_ONLY.has(name)) return null;
    return layer.skip;
  }
  if (layer.label === 'project' && MACHINE_ONLY.has(name)) return MACHINE_ONLY_WHY;
  return null;
}

function gitAt(layer, args) {
  const r = spawnSync('git', args, { cwd: layer.repoRoot, encoding: 'utf8' });
  if (r.error) throw new Error(`cannot run git: ${r.error.message}`);
  if (r.status !== 0) throw new Error(`cannot read ${layer.file}: ${r.stderr.trim()}`);
  return r.stdout;
}

// The project file as committed at `layer.ref`; null when that commit has no such file.
// A regular blob is read; a relative symlink to another blob in the repo is followed one
// hop within the same commit; anything else is an error, never a silent fall-through.
function readAtRef(layer) {
  const commit = spawnSync('git', ['rev-parse', '--verify', '--quiet', `${layer.ref}^{commit}`], { cwd: layer.repoRoot, encoding: 'utf8' });
  if (commit.error) throw new Error(`cannot run git: ${commit.error.message}`);
  if (commit.status !== 0) throw new Error(`--project-ref: unknown ref "${layer.ref}"`);
  const sha = commit.stdout.trim();
  const entry = p => {
    // ls-tree lists a directory's children, so an entry counts only when it is the path asked for.
    const out = gitAt(layer, ['ls-tree', '-z', '--full-tree', sha, '--', p]).split('\0')[0];
    if (!out) return null;
    const tab = out.indexOf('\t');
    if (out.slice(tab + 1) !== p) throw new Error(`--project-ref: ${p} at ${layer.ref} is not a regular file`);
    const [mode, , oid] = out.slice(0, tab).split(' ');
    return { mode, oid };
  };
  const rel = `.devkit/${PROJECT_FILE}`;
  let e = entry(rel);
  if (!e) {
    const dir = entry('.devkit');
    if (dir && dir.mode !== '040000') throw new Error(`--project-ref: .devkit at ${layer.ref} is not a directory (mode ${dir.mode})`);
    return null;
  }
  if (e.mode === '120000') {
    const target = gitAt(layer, ['cat-file', 'blob', e.oid]);
    const resolved = path.posix.normalize(path.posix.join('.devkit', target));
    if (path.posix.isAbsolute(target) || resolved === '..' || resolved.startsWith('../')) {
      throw new Error(`--project-ref: ${layer.file} is a symlink to "${target}", outside the repository`);
    }
    e = entry(resolved);
    if (!e) throw new Error(`--project-ref: ${layer.file} is a symlink to "${target}", which ${layer.ref} does not have`);
    if (e.mode === '120000') throw new Error(`--project-ref: ${layer.file} is a symlink to another symlink ("${target}")`);
  }
  if (e.mode !== '100644' && e.mode !== '100755') throw new Error(`--project-ref: ${layer.file} is not a regular file (mode ${e.mode})`);
  return gitAt(layer, ['cat-file', 'blob', e.oid]);
}

function readLayer(layer) {
  let text;
  if (layer.ref) {
    text = readAtRef(layer);
    if (text === null) return null;
  } else try {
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
  if (layer.label === 'project') {
    for (const name of MACHINE_ONLY) {
      if (sections.has(name)) warnings.push(`"## ${name}" ignored: ${MACHINE_ONLY_WHY}; set it in your user or local file`);
    }
  }
  for (const name of sections.keys()) {
    if (!SECTIONS.includes(name)) warnings.push(`unknown section "## ${name}" (known: ${SECTIONS.join(', ')})`);
  }
  for (const [name, content] of sections) {
    if (SECTIONS.includes(name) && content === '') warnings.push(`empty section "## ${name}" is ignored; write "none" to switch it off`);
  }
  return { ...layer, text, sections, warnings };
}

// Every layer that may be read, plus each local layer skipped and why (for --doctor).
export function loadLayers(cwd) {
  const { project, layers: list } = layers(cwd);
  const loaded = [];
  const skipped = [];
  for (const layer of list) {
    const why = layer.label.startsWith('local') ? skipReason(layer) : null;
    if (why === 'absent') continue;
    if (why) { skipped.push({ ...layer, why }); continue; }
    const read = readLayer(layer);
    if (read) loaded.push(read);
  }
  return { project, loaded, skipped };
}

// What one read layer says for a section: its own body, else the shared section's. `from` is the
// layer's label, naming the shared section when the body is its.
function lookup(layer, name) {
  for (const key of [name, SHARED.get(name)]) {
    const content = key && layer.sections.get(key);
    if (content) return { layer, content, from: key === name ? layer.label : `${layer.label}, ${key}` };
  }
  return null;
}

export function resolve(loaded, name) {
  for (const layer of loaded) {
    if (skipReason(layer, name)) continue;
    const hit = lookup(layer, name);
    if (hit) return hit;
  }
  return null;
}

// Read layers in order and stop at the first that resolves the section, so a broken
// lower layer that cannot change the answer cannot block it either.
function printSection(cwd, name, opts) {
  const { project, layers: list } = layers(cwd, opts);
  if (project.mainUnknown) process.stderr.write(`devkit-config: ${MAIN_UNKNOWN}\n`);
  for (const layer of list) {
    const why = skipReason(layer, name);
    if (why === 'absent' || why === MACHINE_ONLY_WHY) continue;
    if (why) { process.stderr.write(`devkit-config: ${why}, so it is skipped\n`); continue; }
    const read = readLayer(layer);
    if (!read) continue;
    for (const w of read.warnings) process.stderr.write(`devkit-config: ${read.file}: ${w}\n`);
    const hit = lookup(read, name);
    if (hit) {
      process.stdout.write(`# source: ${read.file} (${hit.from})\n${hit.content}\n`);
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

// The known sections a skipped local file holds, for --doctor to say each is ignored. Read
// only to report: a regular file at the end of the path, never resolved from.
function sectionsOf(file) {
  try {
    if (!fs.statSync(file).isFile()) return [];
    return [...parseSections(fs.readFileSync(file, 'utf8')).sections.keys()].filter(n => SECTIONS.includes(n));
  } catch {
    return [];
  }
}

function doctor(cwd) {
  const { project, loaded, skipped } = loadLayers(cwd);
  const problems = [];
  const notes = [];
  const skippedWhy = file => (skipped.find(l => l.file === file) || {}).why;

  console.log('Layers (first match wins per section):');
  for (const layer of layers(cwd).layers) {
    const status = loaded.some(l => l.file === layer.file) ? 'found  ' : skippedWhy(layer.file) ? 'skipped' : 'absent ';
    console.log(`  ${layer.label.padEnd(22)} ${status} ${layer.file}`);
  }

  for (const layer of loaded) for (const w of layer.warnings) notes.push(`${layer.file}: ${w}`);
  for (const layer of skipped) for (const name of sectionsOf(layer.file)) notes.push(`${layer.file}: "## ${name}" ignored: ${layer.why}`);
  for (const layer of loaded) {
    for (const name of MACHINE_ONLY) {
      if (layer.skipMachineOnly && layer.sections.has(name)) notes.push(`${layer.file}: "## ${name}" ignored: ${layer.skip}`);
    }
  }
  for (const layer of loaded) {
    for (const shared of new Set(SHARED.values())) {
      if (skipReason(layer, shared)) continue;
      const own = [...SHARED.keys()].filter(name => SHARED.get(name) === shared);
      if (!layer.sections.get(shared) || !own.every(name => layer.sections.get(name))) continue;
      notes.push(`${layer.file}: "## ${shared}" is never used: ${own.map(name => `"## ${name}"`).join(' and ')} in the same file win over it`);
    }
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
      const inHead = entry === false && fs.existsSync(repoRoot) ? trackedLocal(repoRoot, { head: true }) : false;
      const tracked = Boolean(entry || inHead);
      if (entry === null || inHead === null) problems.push(`cannot ask git whether ${layer.file} is tracked`);
      else if (entry) problems.push(`${layer.file} is in git's index (staged or committed) as ${entry}; run "git rm --cached ${entry}" and add ".devkit/${LOCAL_FILE}" to ${exclude}`);
      else if (inHead) problems.push(`${layer.file} is out of git's index but HEAD still has it as ${inHead}; commit its removal and add ".devkit/${LOCAL_FILE}" to ${exclude}`);
      else if (skippedWhy(layer.file)) problems.push(`${skippedWhy(layer.file)}, so it is skipped`);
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
    for (const layer of skipped) problems.push(`${layer.why}, so it is skipped`);
  }

  console.log('\nSections:');
  for (const name of SECTIONS) {
    const hit = resolve(loaded, name);
    const off = hit && hit.content.toLowerCase() === 'none' ? '  (switched off)' : '';
    console.log(`  ${name.padEnd(14)} ${hit ? `${hit.from}  ${hit.layer.file}${off}` : 'default'}`);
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
       devkit-config <section> --project-ref <rev>
                                  the same, reading the project file as committed at <rev>
       devkit-config --doctor     show every layer, where each section resolves from, and leaks`;

export function main(argv, cwd = process.cwd()) {
  const [arg, ...rest] = argv;
  let projectRef;
  if (rest[0] === '--project-ref' && rest.length === 2 && rest[1] && !rest[1].startsWith('-')) [, projectRef] = rest.splice(0);
  if (!arg || rest.length || arg === '--help' || arg === '-h' || (projectRef && arg === '--doctor')) {
    process.stderr.write(`${USAGE}\n`);
    return 2;
  }
  try {
    if (arg === '--doctor') return doctor(cwd);
    if (!SECTIONS.includes(arg)) {
      process.stderr.write(`devkit-config: unknown section "${arg}" (known: ${SECTIONS.join(', ')})\n`);
      return 2;
    }
    return printSection(cwd, arg, { projectRef });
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
