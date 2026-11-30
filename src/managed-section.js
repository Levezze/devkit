// Managed sections: devkit's block inside an instruction file the user owns.
//
//   <!-- devkit:begin <id> [repo-url] -->
//   ...devkit content...
//   <!-- devkit:end <id> -->
//
// A marker is a line holding only that comment, outside any fenced code block, matched on
// `devkit:begin <id>` / `devkit:end <id>` alone, so a changed or missing URL replaces the section
// in place. Nothing outside the markers is ever changed, apart from the one line break that
// separates an appended section from the text before it, which removal takes back, so install
// then uninstall leaves the file byte-identical. The block takes the file's line ending, and a
// changed file is replaced whole (temp file, fsync, rename), never truncated in place.
// Kept free of inquirer and chalk: callers inject the symlink prompt.

import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';
import crypto from 'crypto';

export class MarkerError extends Error {}

// A marker is a whole line holding only the comment: `<!-- devkit:begin <id> [url] -->`. A line
// with anything else on it, or a comment left open, is the user's text.
const MARKER = /^[ \t]*<!--[ \t]*devkit:(begin|end)[ \t]+([\w-]+)(?:[ \t]+(\S+?))?[ \t]*-->[ \t]*\r?$/;
// A fenced code block opens with three or more backticks or tildes, indented at most three
// spaces, and closes on a line of the same character at least as long. Markers inside are text.
const FENCE_OPEN = /^ {0,3}(`{3,}|~{3,})(.*)$/;
const FENCE_CLOSE = /^ {0,3}(`{3,}|~{3,})[ \t]*$/;

// Every line with its start offset and the offset just past its newline.
function lines(text) {
  const out = [];
  let start = 0;
  while (start < text.length) {
    const nl = text.indexOf('\n', start);
    const end = nl === -1 ? text.length : nl + 1;
    out.push({ start, end, line: text.slice(start, nl === -1 ? text.length : nl) });
    start = end;
  }
  return out;
}

// The marker lines outside code fences, and the fence still open at the end of the text, if any.
function scan(text) {
  const found = [];
  let fence = null;
  for (const l of lines(text)) {
    const line = l.line.replace(/\r$/, '');
    if (fence) {
      const close = FENCE_CLOSE.exec(line);
      if (close && close[1][0] === fence[0] && close[1].length >= fence.length) fence = null;
      continue;
    }
    const open = FENCE_OPEN.exec(line);
    // A backtick fence's info string has no backticks; with one, the line is inline code.
    if (open && !(open[1][0] === '`' && open[2].includes('`'))) {
      fence = open[1];
      continue;
    }
    const m = MARKER.exec(l.line);
    if (m) found.push({ start: l.start, end: l.end, kind: m[1], id: m[2] });
  }
  return { markers: found, openFence: fence };
}

// Every section in the text, by id. Throws MarkerError unless each id has one begin followed by
// one end with no other devkit marker between them, so a file with any malformed section is
// never written, whichever section is being changed.
function sections(text) {
  const all = scan(text).markers;
  const spans = new Map();
  for (const id of new Set(all.map(m => m.id))) {
    const begins = all.filter(m => m.id === id && m.kind === 'begin');
    const ends = all.filter(m => m.id === id && m.kind === 'end');
    const fix = `Fix the devkit:begin ${id} / devkit:end ${id} markers by hand (one of each, begin first), then re-run.`;
    if (begins.length > 1) throw new MarkerError(`duplicate "devkit:begin ${id}" markers. ${fix}`);
    if (ends.length > 1) throw new MarkerError(`duplicate "devkit:end ${id}" markers. ${fix}`);
    if (ends.length === 0) throw new MarkerError(`"devkit:begin ${id}" has no "devkit:end ${id}". ${fix}`);
    if (begins.length === 0) throw new MarkerError(`"devkit:end ${id}" has no "devkit:begin ${id}". ${fix}`);
    const [begin] = begins;
    const [end] = ends;
    if (end.start < begin.start) throw new MarkerError(`"devkit:end ${id}" comes before "devkit:begin ${id}". ${fix}`);
    if (all.some(m => m.start > begin.start && m.start < end.start)) {
      throw new MarkerError(`another devkit marker sits inside the "${id}" section. ${fix}`);
    }
    spans.set(id, { begin, end });
  }
  return spans;
}

// The section's span, or null when absent. Throws MarkerError when any section is malformed.
export function findSection(text, id) {
  return sections(text).get(id) ?? null;
}

// The file's line ending, read from its first line; LF when it has none.
function eolOf(text) {
  const nl = text.indexOf('\n');
  return nl > 0 && text[nl - 1] === '\r' ? '\r\n' : '\n';
}

// The body as written into the file: LF, no trailing newline, and when there is a URL, a
// `Source and updates:` line under the first heading (or on top when there is none).
export function renderBody(body, url) {
  const text = body.replace(/\r\n?/g, '\n').replace(/\s+$/, '');
  if (!url) return text;
  const source = `Source and updates: ${url}`;
  const ls = text.split('\n');
  // Only a heading that opens the section is its heading; one further down is not.
  const h = ls.findIndex(l => l.trim() !== '');
  if (h === -1 || !/^#{1,6}\s/.test(ls[h])) return `${source}\n\n${text.replace(/^\n+/, '')}`;
  const rest = ls.slice(h + 1).join('\n').replace(/^\n+/, '');
  return [ls[h], '', source, ...(rest ? ['', rest] : [])].join('\n');
}

function block(id, body, url, eol) {
  const rendered = renderBody(body, url);
  if (scan(rendered).markers.length) throw new MarkerError(`the "${id}" section's content carries a devkit marker line`);
  const begin = url ? `<!-- devkit:begin ${id} ${url} -->` : `<!-- devkit:begin ${id} -->`;
  return `${begin}\n${rendered}\n<!-- devkit:end ${id} -->`.replace(/\n/g, eol);
}

// Insert the section at the end when absent; replace from the begin marker through the end
// marker's text when present (the end line's own newline and everything after it are kept).
// The block takes the file's line ending.
export function upsertSection(text, id, body, url) {
  const span = sections(text).get(id);
  const eol = eolOf(text);
  const fresh = block(id, body, url, eol);
  let out;
  if (!span) {
    const fence = scan(text).openFence;
    if (fence) {
      throw new MarkerError(`the file ends inside an unclosed ${fence} code fence, so an appended section would read as code. Close the fence, then re-run.`);
    }
    out = `${text}${text === '' ? '' : eol}${fresh}${eol}`;
  } else {
    const endText = text.slice(span.end.start, span.end.end).replace(/\r?\n$/, '');
    out = text.slice(0, span.begin.start) + fresh + text.slice(span.end.start + endText.length);
  }
  // Written only if the next run finds it again; otherwise every run would add another copy.
  if (!sections(out).get(id)) throw new MarkerError(`the "${id}" section would not be found again once written`);
  return out;
}

// The inverse of an append: the section's lines, and the one line break devkit put before it,
// unless taking that break would join the user's lines on either side.
export function removeSection(text, id) {
  const span = sections(text).get(id);
  if (!span) return { text, removed: false };
  let before = text.slice(0, span.begin.start);
  const after = text.slice(span.end.end);
  const sep = /\r?\n$/.exec(text.slice(span.begin.start, span.begin.end))?.[0];
  if (sep && before.endsWith(sep)) {
    const stripped = before.slice(0, -sep.length);
    if (after === '' || stripped === '' || stripped.endsWith('\n')) before = stripped;
  }
  return { text: before + after, removed: true };
}

// ── repository URL ───────────────────────────────────────────────────────────

// An https web URL for a repository, or null. Never a local path, never userinfo.
// `shorthand` accepts npm's `owner/repo` and `github:owner/repo`, which only package.json uses;
// anywhere else that shape is a relative local path.
export function normalizeRepoUrl(raw, { shorthand: allowShorthand = false } = {}) {
  if (typeof raw !== 'string') return null;
  let s = raw.trim();
  if (!s) return null;
  // Absolute, home-relative, dot-relative, UNC and drive paths, and file URLs, are local.
  if (/^(?:[/\\~.]|[A-Za-z]:[\\/]|file:)/i.test(s)) return null;
  const shorthand = allowShorthand && /^(?:github:)?([\w.-]+)\/([\w.-]+)$/.exec(s);
  if (shorthand && !shorthand[1].startsWith('.')) {
    return `https://github.com/${shorthand[1]}/${shorthand[2].replace(/\.git$/, '')}`;
  }
  // scp-like `[user@]host:owner/repo` has no scheme: read it as ssh. A `user@` prefix or a dotted
  // host tells it apart from a drive (`C:...`) or a local `name:path`.
  const scp = /^([^@/\\\s:]+@)?([\w.-]+):(?!\/\/)(.+)$/.exec(s);
  if (scp && (scp[1] || scp[2].includes('.'))) s = `ssh://${scp[2]}/${scp[3].replace(/^\/+/, '')}`;
  s = s.replace(/^git\+/, '');
  let u;
  try { u = new URL(s); } catch { return null; }
  if (!['https:', 'http:', 'ssh:', 'git:'].includes(u.protocol) || !u.hostname) return null;
  const p = u.pathname.replace(/\/+$/, '').replace(/\.git$/, '');
  if (!/^\/[^/]+\/[^/]/.test(p)) return null;
  // A web port is part of the address; an ssh or git transport port is not.
  const host = ['https:', 'http:'].includes(u.protocol) ? u.host : u.hostname;
  return `https://${host}${p}`;
}

function gitOrigin(rootDir) {
  const r = spawnSync('git', ['-C', rootDir, 'remote', 'get-url', 'origin'], { encoding: 'utf8' });
  return r.status === 0 ? r.stdout.trim() : null;
}

// package.json `repository` first, so a published package names itself; else the installing
// checkout's origin, so a fork's install points at the fork. Any failure means no URL.
export function resolveRepoUrl({ packageJson, originUrl }) {
  const repo = packageJson?.repository;
  const fromPackage = typeof repo === 'string' ? repo : repo?.url;
  if (fromPackage) return normalizeRepoUrl(fromPackage, { shorthand: true });
  try { return normalizeRepoUrl(originUrl()); } catch { return null; }
}

// DEVKIT_REPO_URL overrides both, so tests never depend on this checkout's remote. An empty
// value means no URL.
export function repoUrlFor(rootDir) {
  if (process.env.DEVKIT_REPO_URL !== undefined) return normalizeRepoUrl(process.env.DEVKIT_REPO_URL);
  let packageJson = {};
  try { packageJson = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8')); } catch { /* none */ }
  return resolveRepoUrl({ packageJson, originUrl: () => gitOrigin(rootDir) });
}

// ── files ────────────────────────────────────────────────────────────────────

// A link an older devkit made: the whole instruction file was a symlink to claude/CLAUDE.md in a
// devkit checkout (install.js and src/packages.js beside claude/). Writing through it would edit
// devkit's own personal instructions, so it is only reported. A link to any other
// claude/CLAUDE.md is the user's, and an ordinary symlink.
export function isLegacyDevkitLink(file) {
  try {
    if (!fs.lstatSync(file).isSymbolicLink()) return false;
    const real = fs.realpathSync(file);
    if (real.split(path.sep).slice(-2).join('/') !== 'claude/CLAUDE.md') return false;
    const checkout = path.dirname(path.dirname(real));
    return fs.existsSync(path.join(checkout, 'install.js')) && fs.existsSync(path.join(checkout, 'src', 'packages.js'));
  } catch {
    return false;
  }
}

// Where the bytes live, or a result that stops here. Nothing is asked yet: a symlink is
// followed for reading, and the caller asks only when a write is due.
function resolveTarget(file) {
  let st;
  try { st = fs.lstatSync(file); } catch { return { path: file, missing: true }; }
  if (st.isSymbolicLink()) {
    if (isLegacyDevkitLink(file)) return { stop: { status: 'legacy-link', path: file } };
    let real;
    try { real = fs.realpathSync(file); } catch {
      return { stop: { status: 'skipped-symlink', path: file, message: `${file} is a symlink to a missing file` } };
    }
    if (!fs.statSync(real).isFile()) {
      return { stop: { status: 'failed', path: file, message: `${file} links to ${real}, which is not a regular file` } };
    }
    return { path: real, link: file };
  }
  if (!st.isFile()) return { stop: { status: 'failed', path: file, message: `${file} is not a regular file` } };
  return { path: file };
}

// The file's text, refusing bytes that would not survive a round trip through UTF-8: rewriting
// them would change the file outside the markers.
function readText(file) {
  const buf = fs.readFileSync(file);
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(buf);
  } catch {
    throw new Error('not valid UTF-8 text, so it is left as it is');
  }
}

const tempPath = file => path.join(path.dirname(file),
  `.${path.basename(file)}.devkit-${process.pid}-${crypto.randomBytes(4).toString('hex')}.tmp`);

// Stage `text` in a temp file beside `file`, synced, then hand it to `place`. The temp file is
// removed on any failure, so a failed write leaves `file` as it was.
function staged(file, text, mode, place) {
  const tmp = tempPath(file);
  let fd;
  try {
    fd = fs.openSync(tmp, 'wx', 0o666);
    fs.writeFileSync(fd, text);
    if (mode !== undefined) fs.fchmodSync(fd, mode);
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = undefined;
    place(tmp);
  } catch (error) {
    if (fd !== undefined) try { fs.closeSync(fd); } catch { /* already failing */ }
    throw error;
  } finally {
    fs.rmSync(tmp, { force: true });
  }
  try {
    const dir = fs.openSync(path.dirname(file), 'r');
    try { fs.fsyncSync(dir); } finally { fs.closeSync(dir); }
  } catch { /* not every platform syncs a directory */ }
}

// Replace an existing file whole, keeping its mode. A read-only file stays unwritten, as an
// in-place write would have left it.
function replaceFile(file, text) {
  fs.accessSync(file, fs.constants.W_OK);
  staged(file, text, fs.statSync(file).mode & 0o7777, tmp => fs.renameSync(tmp, file));
}

// Create a file that must not exist yet: a hard link fails if something appeared meanwhile.
// Where hard links are unsupported, an exclusive copy does the same.
function createFile(file, text) {
  staged(file, text, undefined, tmp => {
    try {
      fs.linkSync(tmp, file);
    } catch (error) {
      if (!['EPERM', 'ENOTSUP', 'ENOSYS', 'EXDEV'].includes(error.code)) throw error;
      fs.copyFileSync(tmp, file, fs.constants.COPYFILE_EXCL);
    }
  });
}

const failed = (file, t, error) => ({ status: 'failed', path: file, message: `${t.path ?? file}: ${error.message}` });

// statuses: created | updated | unchanged | skipped-symlink | legacy-link | failed
// `prefix` is the text a new file starts with, ahead of the section.
// A rejected confirmSymlink (Ctrl-C at the prompt) propagates to the caller.
export async function applySectionToFile(file, { id, body, url, confirmSymlink, prefix = '' }) {
  const t = resolveTarget(file);
  if (t.stop) return t.stop;
  let before;
  let after;
  let existing;
  try {
    if (t.missing) {
      const text = upsertSection(prefix, id, body, url);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      createFile(file, text);
      return { status: 'created', path: file };
    }
    before = readText(t.path);
    existing = findSection(before, id) !== null;
    after = upsertSection(before, id, body, url);
  } catch (error) {
    return failed(file, t, error);
  }
  if (after === before) return { status: 'unchanged', path: t.path };
  if (t.link && !(await confirmSymlink(t.link, t.path))) {
    return { status: 'skipped-symlink', path: t.link, resolved: t.path, existing };
  }
  try {
    replaceFile(t.path, after);
  } catch (error) {
    return failed(file, t, error);
  }
  return { status: 'updated', path: t.path };
}

// statuses: removed | absent | skipped-symlink | legacy-link | failed
export async function removeSectionFromFile(file, { id, confirmSymlink }) {
  const t = resolveTarget(file);
  if (t.stop) return t.stop;
  if (t.missing) return { status: 'absent', path: file };
  let text;
  try {
    const result = removeSection(readText(t.path), id);
    if (!result.removed) return { status: 'absent', path: t.path };
    text = result.text;
  } catch (error) {
    return failed(file, t, error);
  }
  if (t.link && !(await confirmSymlink(t.link, t.path))) {
    return { status: 'skipped-symlink', path: t.link, resolved: t.path, existing: true };
  }
  try {
    replaceFile(t.path, text);
  } catch (error) {
    return failed(file, t, error);
  }
  return { status: 'removed', path: t.path, empty: text === '' };
}

// What uninstall would find, read without writing or asking. A missing file, a dangling link and
// an old devkit link carry no section. Anything else that is not a regular file is reported, so
// a FIFO is never opened.
// statuses: present | absent | failed
export function inspectSection(file, id) {
  const t = resolveTarget(file);
  if (t.stop) return t.stop.status === 'failed' ? t.stop : { status: 'absent', path: file };
  if (t.missing) return { status: 'absent', path: file };
  try {
    return findSection(readText(t.path), id)
      ? { status: 'present', path: t.path, link: t.link }
      : { status: 'absent', path: t.path };
  } catch (error) {
    return failed(file, t, error);
  }
}
