// Managed sections: devkit's block inside an instruction file the user owns.
//
//   <!-- devkit:begin <id> [repo-url] -->
//   ...devkit content...
//   <!-- devkit:end <id> -->
//
// A marker is matched on `devkit:begin <id>` / `devkit:end <id>` alone, so a changed or missing
// URL replaces the section in place. Nothing outside the markers is ever changed, apart from the
// one newline that separates an appended section from the text before it, which removal takes
// back, so install then uninstall leaves the file byte-identical.
// Kept free of inquirer and chalk: callers inject the symlink prompt.

import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';

export class MarkerError extends Error {}

const MARKER = /^\s*<!--\s*devkit:(begin|end)\s+(\S+?)(?=\s|-->|$)/;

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

function markers(text) {
  return lines(text)
    .map(l => ({ ...l, m: MARKER.exec(l.line) }))
    .filter(l => l.m)
    .map(l => ({ start: l.start, end: l.end, kind: l.m[1], id: l.m[2] }));
}

// The section's span, or null when absent. Throws MarkerError on anything but one begin
// followed by one end with no other devkit marker between them.
export function findSection(text, id) {
  const all = markers(text);
  const own = all.filter(m => m.id === id);
  const begins = own.filter(m => m.kind === 'begin');
  const ends = own.filter(m => m.kind === 'end');
  const fix = `Fix the devkit:begin ${id} / devkit:end ${id} markers by hand (one of each, begin first), then re-run.`;
  if (begins.length === 0 && ends.length === 0) return null;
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
  return { begin, end };
}

// The body as written into the file: no trailing newline, and when there is a URL, a
// `Source and updates:` line under the first heading (or on top when there is none).
export function renderBody(body, url) {
  const text = body.replace(/\s+$/, '');
  if (!url) return text;
  const source = `Source and updates: ${url}`;
  const ls = text.split('\n');
  // Only a heading that opens the section is its heading; one further down is not.
  const h = ls.findIndex(l => l.trim() !== '');
  if (h === -1 || !/^#{1,6}\s/.test(ls[h])) return `${source}\n\n${text.replace(/^\n+/, '')}`;
  const rest = ls.slice(h + 1).join('\n').replace(/^\n+/, '');
  return [ls[h], '', source, ...(rest ? ['', rest] : [])].join('\n');
}

function block(id, body, url) {
  const rendered = renderBody(body, url);
  if (markers(rendered).length) throw new MarkerError(`the "${id}" section's content carries a devkit marker line`);
  const begin = url ? `<!-- devkit:begin ${id} ${url} -->` : `<!-- devkit:begin ${id} -->`;
  return `${begin}\n${rendered}\n<!-- devkit:end ${id} -->`;
}

// Insert the section at the end when absent; replace from the begin marker through the end
// marker's text when present (the end line's own newline and everything after it are kept).
export function upsertSection(text, id, body, url) {
  const fresh = block(id, body, url);
  const span = findSection(text, id);
  if (!span) return `${text}${text === '' ? '' : '\n'}${fresh}\n`;
  const endText = text.slice(span.end.start, span.end.end).replace(/\r?\n$/, '');
  const endStop = span.end.start + endText.length;
  return text.slice(0, span.begin.start) + fresh + text.slice(endStop);
}

// The exact inverse of an append: the section's lines, and the one newline before it.
export function removeSection(text, id) {
  const span = findSection(text, id);
  if (!span) return { text, removed: false };
  const from = span.begin.start > 0 ? span.begin.start - 1 : 0;
  return { text: text.slice(0, from) + text.slice(span.end.end), removed: true };
}

// ── repository URL ───────────────────────────────────────────────────────────

// An https web URL for a repository, or null. Never a local path, never userinfo.
// `shorthand` accepts npm's `owner/repo` and `github:owner/repo`, which only package.json uses;
// anywhere else that shape is a relative local path.
export function normalizeRepoUrl(raw, { shorthand: allowShorthand = false } = {}) {
  if (typeof raw !== 'string') return null;
  let s = raw.trim();
  if (!s) return null;
  const shorthand = allowShorthand && /^(?:github:)?([\w.-]+)\/([\w.-]+)$/.exec(s);
  if (shorthand && !shorthand[1].startsWith('.')) {
    return `https://github.com/${shorthand[1]}/${shorthand[2].replace(/\.git$/, '')}`;
  }
  // scp-like `[user@]host:owner/repo` has no scheme: read it as ssh. A dotted host or a user
  // tells it apart from a Windows drive (`C:\...`).
  const scp = /^(?:[^@/\s]+@)?([\w.-]+):(?!\/\/)(.+)$/.exec(s);
  if (scp && (s.includes('@') || scp[1].includes('.'))) s = `ssh://${scp[1]}/${scp[2]}`;
  s = s.replace(/^git\+/, '');
  let u;
  try { u = new URL(s); } catch { return null; }
  if (!['https:', 'http:', 'ssh:', 'git:'].includes(u.protocol) || !u.hostname) return null;
  const p = u.pathname.replace(/\/+$/, '').replace(/\.git$/, '');
  if (!/^\/[^/]+\/[^/]/.test(p)) return null;
  return `https://${u.hostname}${p}`;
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

// Write `text` to the target, asking first when it is reached through a symlink.
async function write(t, text, confirmSymlink) {
  if (t.link && !(await confirmSymlink(t.link, t.path))) {
    return { status: 'skipped-symlink', path: t.link, resolved: t.path };
  }
  fs.writeFileSync(t.path, text);
  return null;
}

// statuses: created | updated | unchanged | skipped-symlink | legacy-link | failed
export async function applySectionToFile(file, { id, body, url, confirmSymlink }) {
  const t = resolveTarget(file);
  if (t.stop) return t.stop;
  try {
    if (t.missing) {
      const text = upsertSection('', id, body, url);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, text, { flag: 'wx' });
      return { status: 'created', path: file };
    }
    const before = fs.readFileSync(t.path, 'utf8');
    const after = upsertSection(before, id, body, url);
    if (after === before) return { status: 'unchanged', path: t.path };
    return (await write(t, after, confirmSymlink)) ?? { status: 'updated', path: t.path };
  } catch (error) {
    return { status: 'failed', path: file, message: `${t.path}: ${error.message}` };
  }
}

// statuses: removed | absent | skipped-symlink | legacy-link | failed
export async function removeSectionFromFile(file, { id, confirmSymlink }) {
  const t = resolveTarget(file);
  if (t.stop) return t.stop;
  if (t.missing) return { status: 'absent', path: file };
  try {
    const before = fs.readFileSync(t.path, 'utf8');
    const { text, removed } = removeSection(before, id);
    if (!removed) return { status: 'absent', path: t.path };
    return (await write(t, text, confirmSymlink)) ?? { status: 'removed', path: t.path, empty: text === '' };
  } catch (error) {
    return { status: 'failed', path: file, message: `${t.path}: ${error.message}` };
  }
}
