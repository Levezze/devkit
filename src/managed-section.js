// Managed sections: devkit's block inside an instruction file the user owns.
//
//   <!-- devkit:begin <id> [repo-url] -->
//   ...devkit content...
//   <!-- devkit:end <id> -->
//
// A marker is a line holding only that comment, from column 0, matched on `devkit:begin <id>` /
// `devkit:end <id>` alone, so a changed or missing URL replaces the section in place. A file whose
// section is in doubt is never written (see sectionOf). Nothing outside the markers is ever changed, apart from the one line break that
// separates an appended section from the text before it, which removal takes back, so install
// then uninstall leaves the file byte-identical. The block takes the file's line ending, and a
// changed file is replaced whole (temp file, fsync, rename), never truncated in place. A rename
// would break a hard link, so a file with more than one is left for the user to edit by hand.
// Kept free of inquirer and chalk: callers inject the symlink prompt.

import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';
import crypto from 'crypto';
import os from 'os';

// The home folder everything devkit installs goes under. HOME wins where it is set, which is what the
// shells and a sandboxed test use; PowerShell and cmd leave it unset, and there the system says.
export const homeDir = () => process.env.HOME || os.homedir();

// The block devkit would write is itself invalid: a fault in devkit's source, not in the file.
export class MarkerError extends Error {}
// A file devkit leaves for the user to edit by hand. `doubt`: devkit cannot be sure which lines,
// if any, are its section, so it names none to delete or replace. `id`: the section whose markers
// are in doubt, which may not be the one being written.
export class ManualEditError extends Error {
  constructor(message, { doubt = false, id } = {}) {
    super(message);
    this.doubt = doubt;
    this.id = id;
  }
}
const doubt = (message, id) => new ManualEditError(message, { doubt: true, id });

// A marker is a whole line holding only the comment, from column 0 as devkit writes it:
// `<!-- devkit:begin <id> [url] -->` or `<!-- devkit:end <id> -->`. Only begin takes the URL,
// and the URL never holds `-->`.
const MARKER = /^<!--[ \t]*devkit:(begin|end)[ \t]+([\w-]+)(?:[ \t]+(\S+?))?[ \t]*-->[ \t]*\r?$/;
function markerOf(line) {
  const m = MARKER.exec(line);
  if (!m || (m[3] !== undefined && (m[1] !== 'begin' || m[3].includes('-->')))) return null;
  return m;
}

// Fail-closed: devkit edits a file only when its section is beyond doubt, and otherwise throws
// ManualEditError with the file untouched, so the user edits it by hand. There is doubt when the
// id's markers are not zero, or one clean begin line followed by one clean end line; when any other
// line mentions them; or when a marker line, or the end of the file for an append, might sit
// inside a code fence, an HTML comment or other raw HTML.
//
// That last check over-approximates CommonMark instead of following it: it may say "maybe inside"
// where CommonMark says outside, never the reverse. A column-0 marker ends every list item and
// quote, so only a top-level block can hold it, and only a line indented at most three columns
// (tabs to the next multiple of four) with no `>` or list marker in front can open one. Such a
// line indented zero or one column surely opens it. Indented two or three, it may sit in a list
// item instead, and the block is only "maybe" open: lines indented at least as far stay in that
// item, and every other line is read both ways. Two readings that open different blocks cannot be
// followed, and every marker after that point is in doubt. So is a fence line read as text inside
// an HTML comment: a reader that took the comment as closed would open a fence there.
//
// Comments are the only HTML followed. Readers and CommonMark versions end the other HTML blocks in
// different places, so any line that starts like raw HTML (`<` and a letter, `/`, `?` or `!`, other
// than `<!--`), at any indentation and behind any quote or list markers, puts every marker after
// it in doubt. So does a closing fence followed by a tab, which closes it from CommonMark 0.31 on
// and not before. Only LF, CRLF and CR end a line, so no pattern here may stop at U+2028 or
// U+2029: none uses `.`.
const BOM = '﻿';
const BLANK = /^[ \t]*$/;
const LEAD = /^[ \t]*/;
const FENCE_OPEN = /^(`{3,}|~{3,})([\s\S]*)$/;
const FENCE_CLOSE = /^(`{3,}|~{3,})([ \t]*)$/;
const RAW_HTML = /^(?:[ \t]*(?:>|(?:[-*+]|\d{1,9}[.)])(?=[ \t]|$)))*[ \t]*<(?:[A-Za-z/?]|!(?!--))/;

// Leading whitespace in columns, a tab reaching the next multiple of four.
function indentOf(line) {
  let col = 0;
  for (const ch of line) {
    if (ch === ' ') col += 1;
    else if (ch === '\t') col += 4 - (col % 4);
    else break;
  }
  return col;
}

// The block a line opens when no block is open, null, or { lost } for raw HTML. `key` names how
// the block ends, so two readings that open blocks with the same key end together.
function opens(line, n) {
  if (RAW_HTML.test(line)) return { lost: n, from: n, html: true };
  const indent = indentOf(line);
  if (indent > 3) return null;
  const s = line.replace(LEAD, '');
  const maybe = indent >= 2;
  const at = { line: n, maybe, floor: maybe ? indent : Infinity };
  const fence = FENCE_OPEN.exec(s);
  // A backtick fence's info string has no backticks; with one, the line is inline code.
  if (fence) return fence[1][0] === '`' && fence[2].includes('`') ? null : { ...at, kind: 'fence', key: fence[1], fence: fence[1] };
  // CommonMark tests the end condition on the whole opening line, so `<!-->` closes at once.
  if (s.startsWith('<!--')) return s.includes('-->') ? null : { ...at, kind: 'comment', key: '-->', end: '-->' };
  return null;
}

// Whether the line ends the block: true, false, or 'maybe' for a closing fence followed by a tab.
function closes(block, line) {
  if (block.kind !== 'fence') return line.includes(block.end);
  const c = FENCE_CLOSE.exec(line.replace(LEAD, ''));
  if (indentOf(line) > 3 || c === null || c[1][0] !== block.fence[0] || c[1].length < block.fence.length) return false;
  return c[2].includes('\t') ? 'maybe' : true;
}

// The state after line `n`: null (no block open), the open block, or { lost } once two readings
// open different blocks or raw HTML is met.
function step(state, line, n) {
  if (state === null) return opens(line, n);
  if (state.lost) return state;
  if (state.kind !== 'fence') {
    const next = opens(line, n);
    if (next?.lost || next?.kind === 'fence') return { lost: n, from: state.line };
  }
  const closed = closes(state, line);
  // Still open for one reader and closed for another: read both ways from here.
  if (closed === 'maybe') return { ...state, maybe: true, floor: Infinity };
  const open = closed ? null : state;
  if (!state.maybe) return open;
  // The other reading: the block is not open, and lines indented to `floor` sit in a list item.
  let floor = state.floor;
  let other = null;
  if (floor === Infinity || (!BLANK.test(line) && indentOf(line) < floor)) {
    floor = Infinity;
    other = opens(line, n);
  }
  if (other?.lost) return other;
  if (!open) return other && { ...other, maybe: true, floor: Infinity };
  if (!other) return { ...open, floor };
  if (other.key === open.key) return { ...open, floor: Infinity };
  return { lost: n, from: state.line };
}

// Every line's number and clean marker, with the state before it, and the state at the end. A
// byte order mark is not part of the first line, and a marker on that line starts after it; but
// CommonMark keeps the mark, so a block opened behind it may be paragraph text, and is only maybe
// open. A lone CR ends a line for CommonMark, so a line is read in its CR-separated parts, and a
// marker in one of them is `split`: devkit edits whole lines, so it cannot edit that one.
function scan(text) {
  const markers = [];
  const lines = [];
  let state = null;
  let n = 0;
  for (let start = 0; start < text.length; n++) {
    const nl = text.indexOf('\n', start);
    const end = nl === -1 ? text.length : nl + 1;
    const skip = start === 0 && text.startsWith(BOM) ? BOM.length : 0;
    const line = text.slice(start + skip, nl === -1 ? text.length : nl);
    // Trailing CRs are not part of a marker line: a lone CR kept before an appended CRLF leaves
    // `\r\r\n`. Trimmed by hand, since /\r+$/ backtracks quadratically over a run of CRs.
    let cut = line.length;
    while (cut > 0 && line.charCodeAt(cut - 1) === 13) cut--;
    const body = line.slice(0, cut);
    const at = { start: start + skip, end, n: n + 1, inside: state };
    const m = markerOf(body);
    if (m) markers.push({ ...at, kind: m[1], id: m[2] });
    else if (body.includes('\r')) {
      for (const part of body.split('\r')) {
        const p = markerOf(part);
        if (p) markers.push({ ...at, kind: p[1], id: p[2], split: true });
      }
    }
    lines.push(line);
    line.replace(/\r$/, '').split('\r').forEach((part, i) => {
      state = step(state, part, n + 1);
      if (skip && i === 0 && state && !state.lost) state = { ...state, maybe: true, floor: Infinity };
    });
    start = end;
  }
  return { markers, lines, end: state };
}

function where(state) {
  if (state.html) return `raw HTML opened on line ${state.from} (an HTML block, which Markdown readers end in different places)`;
  if (state.lost) return `code or HTML that devkit cannot follow for certain from line ${state.from} on`;
  if (state.kind === 'fence') return `a code fence (${state.fence}) opened on line ${state.line}`;
  if (state.kind === 'comment') return `an unclosed HTML comment (\`<!--\` with no \`-->\`) opened on line ${state.line}`;
}

// The section's span, or null when it has no markers. Throws ManualEditError on any doubt; with
// `append`, also when the file ends where an appended section would not read as one.
function sectionOf(text, id, { append = false } = {}) {
  const { markers, lines, end } = scan(text);
  // First, so a marker inside a code block is named rather than reported as a broken pair.
  for (const m of markers) {
    if (m.split) throw doubt(`line ${m.n} holds "devkit:${m.kind} ${m.id}" after a lone carriage return, which ends a line for Markdown but not for devkit, so devkit cannot edit it as a line of its own`, m.id);
    if (m.inside) throw doubt(`line ${m.n} ("devkit:${m.kind} ${m.id}") may sit inside ${where(m.inside)}, so devkit cannot tell whether it is the section or an example`, m.id);
  }
  const spans = new Map();
  for (const key of new Set(markers.map(m => m.id))) {
    const begins = markers.filter(m => m.id === key && m.kind === 'begin');
    const ends = markers.filter(m => m.id === key && m.kind === 'end');
    if (begins.length > 1) throw doubt(`duplicate "devkit:begin ${key}" markers`, key);
    if (ends.length > 1) throw doubt(`duplicate "devkit:end ${key}" markers`, key);
    if (ends.length === 0) throw doubt(`"devkit:begin ${key}" has no "devkit:end ${key}"`, key);
    if (begins.length === 0) throw doubt(`"devkit:end ${key}" has no "devkit:begin ${key}"`, key);
    const [begin] = begins;
    const [last] = ends;
    if (last.start < begin.start) throw doubt(`"devkit:end ${key}" comes before "devkit:begin ${key}"`, key);
    if (markers.some(m => m.start > begin.start && m.start < last.start)) {
      throw doubt(`another devkit marker sits inside the "${key}" section`, key);
    }
    spans.set(key, { begin, end: last });
  }
  const span = spans.get(id) ?? null;
  if (append && !span && end) throw doubt(`the file ends inside ${where(end)}, so an appended section would read as part of it`, id);
  // Any other line naming the id's markers: an indented, quoted or edited copy of them. Another
  // section's own text may name them, as devkit's personal section does.
  const mention = new RegExp(`devkit:(?:begin|end)[ \\t]+${id}(?![\\w-])`, 'i');
  const exempt = n => [...spans].some(([key, s]) => (key === id ? n === s.begin.n || n === s.end.n : n >= s.begin.n && n <= s.end.n));
  const at = lines.findIndex((l, i) => mention.test(l) && !exempt(i + 1));
  if (at !== -1) {
    throw doubt(`line ${at + 1} mentions "${mention.exec(lines[at])[0]}" but is not a marker line devkit can use (the comment alone on its line, from column 0)`, id);
  }
  return span;
}

// The section's span, or null when absent. Throws ManualEditError when the file is in doubt.
export function findSection(text, id) {
  return sectionOf(text, id);
}

// The file's line ending, read from its first line; LF when it has none. A file with no LF that
// ends in a lone CR takes CRLF: the break appended after that CR is CRLF, so its first line will
// read as CRLF from then on.
function eolOf(text) {
  const nl = text.indexOf('\n');
  if (nl === -1) return text.endsWith('\r') ? '\r\n' : '\n';
  return nl > 0 && text[nl - 1] === '\r' ? '\r\n' : '\n';
}

// The break put between the user's text and an appended section: none for an empty file (a byte
// order mark alone counts as empty), and CRLF after a lone CR, which an LF would pair with, so
// removal could not tell the user's CR from devkit's break.
function separatorFor(text, eol) {
  if (text === '' || text === BOM) return '';
  return text.endsWith('\r') ? '\r\n' : eol;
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

// The block as written, checked to read as its own section in an otherwise empty file: one that
// could not would be refused everywhere, so it is a fault in devkit's source (MarkerError).
function block(id, body, url, eol) {
  const begin = url ? `<!-- devkit:begin ${id} ${url} -->` : `<!-- devkit:begin ${id} -->`;
  const text = `${begin}\n${renderBody(body, url)}\n<!-- devkit:end ${id} -->`;
  let span = null;
  let reason = 'its markers are not found again';
  try { span = sectionOf(`${text}\n`, id); } catch (error) { reason = error.message; }
  if (!span) throw new MarkerError(`the devkit ${id} section's own text cannot be installed: ${reason}`);
  return text.replace(/\n/g, eol);
}

// Insert the section at the end when absent; replace from the begin marker through the end
// marker's text when present (the end line's own newline and everything after it are kept).
// The block takes the file's line ending.
export function upsertSection(text, id, body, url) {
  // The block first: a fault in it is devkit's, whatever the file holds.
  const eol = eolOf(text);
  const fresh = block(id, body, url, eol);
  const span = sectionOf(text, id, { append: true });
  let out;
  if (!span) out = `${text}${separatorFor(text, eol)}${fresh}${eol}`;
  else {
    // The end line's own break, and any lone CR kept before it, stay outside the section.
    const endText = text.slice(span.end.start, span.end.end).replace(/\r*\n?$/, '');
    out = text.slice(0, span.begin.start) + fresh + text.slice(span.end.start + endText.length);
  }
  // Written only if the next run finds it again; otherwise every run would add another copy.
  if (!sectionOf(out, id)) throw doubt(`the "${id}" section would not be found again once written`, id);
  return out;
}

// The inverse of an append: the section's lines, and the one line break devkit put before it,
// unless taking that break would join the user's lines on either side. The break is the one the
// text before the block ends with, so a CRLF pair is never split, whatever the block's own ending.
export function removeSection(text, id) {
  const span = sectionOf(text, id);
  if (!span) return { text, removed: false };
  let before = text.slice(0, span.begin.start);
  const after = text.slice(span.end.end);
  const sep = /\r?\n$/.exec(before)?.[0];
  if (sep) {
    const stripped = before.slice(0, -sep.length);
    // A lone CR the user left before devkit's break is a line break of its own.
    if (after === '' || stripped === '' || stripped === BOM || /[\r\n]$/.test(stripped)) before = stripped;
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

// Only a path that is not there is missing. A lookup that fails for any other reason (no search
// permission, a link loop) is reported, so uninstall never takes it for a file without a section.
const isAbsent = error => error.code === 'ENOENT' || error.code === 'ENOTDIR';
const lookupFailed = (file, error) => ({ stop: { status: 'failed', path: file, message: `${file}: ${error.message}` } });

const homeRoot = () => path.resolve(homeDir());

// The first directory on the way to `file` that is a symlink, or null. Only the part below the
// deepest root holding the file is looked at, so a system alias above HOME (macOS /var →
// /private/var, a linked home) or above the project is not one. A directory not there yet ends
// the walk: nothing below it can be linked.
function linkedDirectory(file, roots) {
  const dir = path.dirname(file);
  const inside = r => dir === r || dir.startsWith(r.endsWith(path.sep) ? r : r + path.sep);
  const base = roots.filter(r => r && inside(r)).sort((a, b) => b.length - a.length)[0] ?? path.parse(dir).root;
  let current = base;
  for (const part of path.relative(base, dir).split(path.sep).filter(Boolean)) {
    current = path.join(current, part);
    let st;
    try { st = fs.lstatSync(current); } catch (error) {
      if (isAbsent(error)) return null;
      throw error;
    }
    if (st.isSymbolicLink()) return current;
  }
  return null;
}

// Where `file` lands once every link on the way is followed: the deepest existing ancestor
// resolved, plus the rest of the path.
function realLocation(file) {
  const rest = [];
  let current = file;
  for (;;) {
    try { return path.join(fs.realpathSync(current), ...rest); } catch (error) {
      if (!isAbsent(error)) throw error;
    }
    rest.unshift(path.basename(current));
    current = path.dirname(current);
  }
}

// Where the bytes live, or a result that stops here. Nothing is asked yet: a symlink, as the file
// or as a directory on the way to it, is followed for reading, and the caller asks only when a
// write is due. `roots` (by default HOME) bound the directories that count, as linkedDirectory says.
function resolveTarget(file, roots = [homeRoot()]) {
  let st;
  let viaDir;
  try {
    viaDir = linkedDirectory(path.resolve(file), roots.map(r => path.resolve(r)));
    st = fs.lstatSync(file);
  } catch (error) {
    if (!isAbsent(error)) return lookupFailed(file, error);
    if (!viaDir) return { path: file, missing: true };
    try { return { path: realLocation(file), missing: true, link: file }; } catch (e) { return lookupFailed(file, e); }
  }
  if (viaDir && !st.isSymbolicLink()) {
    if (!st.isFile()) return { stop: { status: 'failed', path: file, message: `${file} is not a regular file` } };
    try { return { path: fs.realpathSync(file), link: file }; } catch (error) { return lookupFailed(file, error); }
  }
  if (st.isSymbolicLink()) {
    if (isLegacyDevkitLink(file)) return { stop: { status: 'legacy-link', path: file } };
    let real;
    let target;
    try {
      real = fs.realpathSync(file);
      target = fs.statSync(real);
    } catch (error) {
      if (!isAbsent(error)) return lookupFailed(file, error);
      return { stop: { status: 'skipped-symlink', path: file, message: `${file} is a symlink to a missing file (${missingTarget(file)})` } };
    }
    if (!target.isFile()) {
      return { stop: { status: 'failed', path: file, message: `${file} links to ${real}, which is not a regular file` } };
    }
    return { path: real, link: file };
  }
  if (!st.isFile()) return { stop: { status: 'failed', path: file, message: `${file} is not a regular file` } };
  return { path: file };
}

// Where a dangling link leads: the path its chain of links ends at that is not there. The path is
// walked a name at a time, the way the kernel reads it: a link's target is taken from the
// directory the link is really in, so `..` in a link reached through a linked directory names the
// right place, and a directory on the way that is itself a dangling link is followed too.
function missingTarget(file) {
  const names = p => p.split(path.sep).filter(name => name !== '' && name !== '.');
  const full = path.resolve(file);
  let at = path.parse(full).root;
  let rest = names(full.slice(at.length));
  for (let hops = 0; rest.length > 0;) {
    const name = rest.shift();
    if (name === '..') { at = path.dirname(at); continue; }
    const next = path.join(at, name);
    let st;
    try { st = fs.lstatSync(next); } catch { return path.join(next, ...rest); }
    if (!st.isSymbolicLink()) { at = next; continue; }
    let to;
    try { to = fs.readlinkSync(next); } catch { return next; }
    if (++hops > 40) return next;
    if (path.isAbsolute(to)) {
      at = path.parse(to).root;
      to = to.slice(at.length);
    }
    rest = [...names(to), ...rest];
  }
  return at;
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
// owner-only before any byte is written, so a private file's text is never readable by others
// while staged, and takes `mode` once written. It is removed on any failure, so a failed write
// leaves `file` as it was.
function staged(file, text, mode, place, owner) {
  const tmp = tempPath(file);
  let fd;
  try {
    fd = fs.openSync(tmp, 'wx', 0o600);
    fs.writeFileSync(fd, text);
    if (owner) keepOwner(fd, owner);
    fs.fchmodSync(fd, mode);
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

// Does the file carry an extended ACL? A rename over it would drop the ACL, so such a file is
// left for the user to edit. macOS: `ls -led` lists its entries as ` 0: user:… allow …` lines
// (the `+` mark gives way to `@` when the file also has extended attributes). Linux:
// `getfacl --skip-base` prints it; without getfacl, the check is skipped.
function hasAcl(file) {
  if (process.platform === 'darwin') {
    const r = spawnSync('/bin/ls', ['-led', '--', file], { encoding: 'utf8' });
    return r.status === 0 && /^\s*\d+: /m.test(r.stdout);
  }
  if (process.platform === 'linux') {
    const r = spawnSync('getfacl', ['--skip-base', '--absolute-names', '--', file], { encoding: 'utf8' });
    return !r.error && r.status === 0 && r.stdout.trim() !== '';
  }
  return false;
}

// Replace an existing file whole, keeping its mode, owner and group. A file without its owner's
// write bit stays unwritten, as an in-place write would have left it, even for root, for whom
// access() always says yes. A file with an ACL or a second hard link, or whose group cannot be
// kept, is refused: the rename would drop the ACL, or leave the other name on the old text.
function replaceFile(file, text) {
  const st = fs.statSync(file);
  if ((st.mode & 0o200) === 0) throw new Error('read-only (its owner has no write permission), so it is left as it is');
  fs.accessSync(file, fs.constants.W_OK);
  if (st.nlink > 1) {
    throw new ManualEditError(`has ${st.nlink} hard links, and replacing the file would leave the others on the old text`);
  }
  if (hasAcl(file)) {
    throw new ManualEditError(`has an ACL, which replacing the file would drop`);
  }
  staged(file, text, st.mode & 0o7777, tmp => fs.renameSync(tmp, file), { uid: st.uid, gid: st.gid });
}

// Give the temp file the target's owner and group, before its mode (a chown can clear setuid
// bits). Owner is best effort, since only root can give a file away; the group must hold, or the
// file would become readable by a different group.
function keepOwner(fd, { uid, gid }) {
  const st = fs.fstatSync(fd);
  if (st.uid === uid && st.gid === gid) return;
  try { fs.fchownSync(fd, uid, gid); } catch {
    try { fs.fchownSync(fd, -1, gid); } catch { /* checked below */ }
  }
  if (fs.fstatSync(fd).gid !== gid) throw new Error(`its group (${gid}) could not be kept on the new copy, so it is left as it is`);
}

// The mode a plain new file gets: 0666 less the umask, which is read by setting it and putting
// it straight back.
function defaultMode() {
  const mask = process.umask(0o077);
  process.umask(mask);
  return 0o666 & ~mask;
}

// Create a file that must not exist yet: a hard link fails if something appeared meanwhile.
// Where hard links are unsupported, an exclusive copy does the same.
function createFile(file, text) {
  staged(file, text, defaultMode(), tmp => {
    try {
      fs.linkSync(tmp, file);
    } catch (error) {
      if (!['EPERM', 'ENOTSUP', 'ENOSYS', 'EXDEV'].includes(error.code)) throw error;
      fs.copyFileSync(tmp, file, fs.constants.COPYFILE_EXCL);
    }
  });
}

// A file left to the user (ManualEditError) is `manual`, its `id` is the section to repair, and
// its message says what to do instead. For a section devkit found but will not replace, that names
// its lines; for one in doubt, the user finds the real block, if any, and leaves examples alone.
// `kind` is 'paste' for a write and 'delete' for a removal of section `id`.
function failed(file, t, error, kind, id) {
  const where = t.path ?? file;
  if (!(error instanceof ManualEditError)) return { status: 'failed', path: file, message: `${where}: ${error.message}` };
  const culprit = error.id ?? id;
  const byHand = (kind === 'paste' ? paste : deleteByHand)(id);
  const hint = culprit !== id ? repair(culprit) : error.doubt ? byHand.unsure : byHand.sure;
  return { status: 'failed', path: file, message: `${where}: ${error.message}; ${hint}`, manual: true, id: culprit };
}

const EXAMPLES = 'leave any example of the markers as it is';
const repair = id => `edit it by hand so that its devkit ${id} section, if devkit installed one, is one devkit:begin ${id} line and one devkit:end ${id} line outside any code fence or HTML comment and above any other raw HTML; ${EXAMPLES}`;
const paste = id => ({
  sure: 'edit it by hand, pasting in the devkit block',
  unsure: `edit it by hand, pasting in the devkit block in place of the real devkit:begin ${id} … devkit:end ${id} block if the file has one, or else outside any code fence or HTML comment and above any other raw HTML; ${EXAMPLES}`,
});
const deleteByHand = id => ({
  sure: `edit it by hand, deleting the lines from devkit:begin ${id} through devkit:end ${id}`,
  unsure: `edit it by hand: if it holds a devkit:begin ${id} … devkit:end ${id} block devkit installed, delete those lines; ${EXAMPLES}`,
});

// A write that would land somewhere other than the file the user approved: a link moved or
// removed after the answer, or `approvedPath` (a path the user approved in an earlier run) no
// longer where the file resolves. Reported as a skipped symlink naming the file it resolves to now.
const retargeted = (file, now, existing) => ({ status: 'skipped-symlink', path: file, resolved: now, existing, retargeted: true });

// The result a write gets because `file` no longer resolves to `t.path`, or null while it still
// does. Looked up again just before a write, so a link changed while the user was asked is not
// followed. A lookup that fails (a loop, a target that cannot be read) is that failure, not a
// retarget: nothing resolved elsewhere.
function moved(file, t, roots, existing) {
  const now = resolveTarget(file, roots);
  if (now.stop) return now.stop;
  return now.path === t.path ? null : retargeted(file, now.path, existing);
}

// The result a write would give because the file no longer resolves to the path the user
// approved, or null when it still does, nothing was approved, or the file cannot be resolved
// (the write reports that itself). Lets a caller check the approval before its own checks.
export function approvalMoved(file, { roots, approvedPath }) {
  if (approvedPath === undefined) return null;
  const t = resolveTarget(file, roots);
  return !t.stop && t.path !== approvedPath ? retargeted(file, t.path, undefined) : null;
}

// The path a file's bytes live at, every link followed, or null when it cannot be written (a dangling
// link, an old devkit link, not a regular file). Two names with one target share it.
export function targetOf(file, roots) {
  const t = resolveTarget(file, roots);
  if (t.stop) return null;
  // Every link followed, a linked HOME or a system alias above it too, so two spellings of one
  // file are one file.
  try { return realLocation(t.path); } catch { return t.path; }
}

// Throws the first ManualEditError that writing `sections` ({ id, body, url }) into `text` meets.
// Each is worked out on the text as it stands, so a line number is the file's own, then all of
// them in turn. A section whose own text is broken is skipped: its write reports that.
function checkSections(text, sections) {
  const sound = sections.filter(({ id, body, url }) => {
    try { block(id, body, url, '\n'); return true; } catch (error) {
      if (error instanceof MarkerError) return false;
      throw error;
    }
  });
  for (const { id, body, url } of sound) upsertSection(text, id, body, url);
  sound.reduce((out, { id, body, url }) => upsertSection(out, id, body, url), text);
}

// The same for removing the sections `ids`.
function checkRemovals(text, ids) {
  for (const id of ids) findSection(text, id);
  ids.reduce((out, id) => removeSection(out, id).text, text);
}

// Every section in `sections` ({ id, body, url }, in the order they will be written) worked out
// on the file in memory, without writing or asking: the first failure, as applySectionToFile would
// report it, or null. A caller writes none of them when one fails, so a file in doubt is left whole.
export function previewSections(file, sections, roots) {
  const t = resolveTarget(file, roots);
  if (t.stop || sections.length === 0) return null;
  let text;
  try {
    text = t.missing ? '' : readText(t.path);
  } catch {
    return null;
  }
  try {
    checkSections(text, sections);
  } catch (error) {
    const id = sections.some(s => s.id === error.id) ? error.id : sections[0].id;
    return failed(file, t, error, 'paste', id);
  }
  return null;
}

// Puts one section into the file.
// statuses: created | updated | unchanged | skipped-symlink | legacy-link | failed
// `prefix` is the text a new file starts with, ahead of the section. With `approvedPath`, every
// write must land on exactly that path, link or not.
// A rejected confirmSymlink (Ctrl-C at the prompt) propagates to the caller.
// `alongside`: every section ({ id, body, url }) going into this file in the same run, this one
// among them. None is written when any is in doubt, checked again after the symlink prompt.
export async function applySectionToFile(file, { id, body, url, confirmSymlink, prefix = '', roots, approvedPath, alongside }) {
  const write = [{ id, body, url }];
  const check = [...(alongside ?? []).filter(s => s.id !== id), ...write];
  return (await applySections(file, { write, check, confirmSymlink, prefix, roots, approvedPath })).get(id);
}

// Every section in `sections` ({ id, body, url }, in the order they are written) put into the file
// in one pass: one symlink prompt, one write. Written one at a time, each with its own prompt, an
// edit made while the user was asked about a later section could leave an earlier one in and the
// later one refused. Returns a Map from id to the result applySectionToFile would give for that
// section: the first one written into a new file is `created` and the rest `updated`, one already
// in place is `unchanged`, and a refusal of the file is the `failed` of each section it was going
// to write.
// `confirmSymlink` also gets the ids of the sections that would change. `alongside` is as for
// applySectionToFile: sections going into the same file under another name, checked and not written.
export async function applySectionsToFile(file, { sections, confirmSymlink, prefix = '', roots, approvedPath, alongside }) {
  const check = [...(alongside ?? []).filter(s => !sections.some(w => w.id === s.id)), ...sections];
  return applySections(file, { write: sections, check, confirmSymlink, prefix, roots, approvedPath });
}

// `write` goes in, in order; every section in `check` must be sound on the file for any to.
async function applySections(file, { write, check, confirmSymlink, prefix, roots, approvedPath }) {
  const results = new Map();
  const sound = [];
  for (const s of write) {
    // A fault in devkit's own block is reported as that, whether or not the file is written.
    try { block(s.id, s.body, s.url, '\n'); sound.push(s); } catch (error) { results.set(s.id, failed(file, {}, error, 'paste', s.id)); }
  }
  if (sound.length === 0) return results;
  const each = result => {
    for (const s of sound) results.set(s.id, result(s));
    return results;
  };
  const all = result => each(() => result);
  const fail = (t, error) => each(s => failed(file, t, error, 'paste', s.id));
  // The text with every section in, and the ids of those that changed it.
  const put = text => {
    const changed = new Set();
    let out = text;
    for (const s of sound) {
      const next = upsertSection(out, s.id, s.body, s.url);
      if (next !== out) changed.add(s.id);
      out = next;
    }
    return { out, changed };
  };
  const ids = sound.map(s => s.id);
  const t = resolveTarget(file, roots);
  if (t.stop) return all(t.stop);
  if (approvedPath !== undefined && t.path !== approvedPath) return all(retargeted(file, t.path, undefined));
  if (t.missing && t.link && !(await confirmSymlink(t.link, t.path, ids))) {
    return all({ status: 'skipped-symlink', path: t.link, resolved: t.path, existing: false });
  }
  let before;
  let after;
  let changed;
  let existing;
  try {
    if (t.missing) {
      checkSections(prefix, check);
      const text = put(prefix).out;
      // Created at the path the user approved, not by following the link again.
      if (t.link) {
        const elsewhere = moved(file, t, roots, false);
        if (elsewhere) return all(elsewhere);
      }
      fs.mkdirSync(path.dirname(t.path), { recursive: true });
      if (t.link) {
        const elsewhere = moved(file, t, roots, false);
        if (elsewhere) return all(elsewhere);
      }
      createFile(t.path, text);
      return each(s => ({ status: s === sound[0] ? 'created' : 'updated', path: t.path }));
    }
    before = readText(t.path);
    checkSections(before, check);
    ({ out: after, changed } = put(before));
    existing = new Map(sound.map(s => [s.id, findSection(before, s.id) !== null]));
  } catch (error) {
    return fail(t, error);
  }
  const unchanged = { status: 'unchanged', path: t.path };
  if (after === before) return all(unchanged);
  // The sections this pass set out to write. One already in place was never going to be written
  // and is never asked about: whatever happens from here, it is `unchanged`, as it is when each
  // section is written on its own.
  const stale = changed;
  const only = (result, also = []) => each(s => stale.has(s.id) || also.includes(s.id) ? result(s) : unchanged);
  if (t.link) {
    if (!(await confirmSymlink(t.link, t.path, ids.filter(id => stale.has(id))))) {
      return only(s => ({ status: 'skipped-symlink', path: t.link, resolved: t.path, existing: existing.get(s.id) }));
    }
    // The answer can take a while: an edit made meanwhile is kept, and the change is worked out
    // again from the file as it now stands. A link moved meanwhile is not followed.
    try {
      const elsewhere = moved(file, t, roots, undefined);
      if (elsewhere) return only(s => elsewhere.retargeted ? { ...elsewhere, existing: existing.get(s.id) } : elsewhere);
      const now = readText(t.path);
      if (now !== before) {
        const next = recompute(t.path, now, current => {
          checkSections(current, check);
          return put(current);
        });
        // The yes covers the sections the prompt named. An edit that would have another one
        // written too is not covered by it: nothing is written, and a re-run asks about them all.
        const more = ids.filter(id => next.changed.has(id) && !stale.has(id));
        if (more.length > 0) {
          const named = `the devkit ${more.join(' and ')} section${more.length > 1 ? 's' : ''}`;
          const error = new Error(`changed while waiting for the answer, and now ${named} would change too; re-run to be asked about ${more.length > 1 ? 'them' : 'it'}`);
          return only(s => failed(file, t, error, 'paste', s.id), more);
        }
        ({ out: after, changed } = next);
        if (after === now) return all(unchanged);
      }
    } catch (error) {
      return only(s => failed(file, t, error, 'paste', s.id));
    }
  }
  try {
    replaceFile(t.path, after);
  } catch (error) {
    // An edit made during the prompt may have put one of them in place already.
    return each(s => changed.has(s.id) ? failed(file, t, error, 'paste', s.id) : unchanged);
  }
  return each(s => changed.has(s.id) ? { status: 'updated', path: t.path } : unchanged);
}

// The change applied again to a file that moved while the user was asked, or a conflict saying
// why it no longer applies.
function recompute(file, text, change) {
  try {
    return change(text);
  } catch (error) {
    const message = `changed while waiting for the answer, and now ${error.message}`;
    throw error instanceof ManualEditError ? new ManualEditError(message, { doubt: error.doubt, id: error.id }) : new Error(message);
  }
}

// statuses: removed | absent | skipped-symlink | legacy-link | failed
// `alongside`: the ids of every section coming out of this file in the same run. None is removed
// when any is in doubt, checked again after the symlink prompt.
export async function removeSectionFromFile(file, { id, confirmSymlink, roots, approvedPath, alongside }) {
  const ids = [...new Set([...(alongside ?? []), id])];
  const t = resolveTarget(file, roots);
  if (t.stop) return t.stop;
  if (approvedPath !== undefined && t.path !== approvedPath) return retargeted(file, t.path, undefined);
  if (t.missing) return { status: 'absent', path: file };
  let text;
  let before;
  try {
    before = readText(t.path);
    const result = removeSection(before, id);
    if (!result.removed) return { status: 'absent', path: t.path };
    checkRemovals(before, ids);
    text = result.text;
  } catch (error) {
    return failed(file, t, error, 'delete', id);
  }
  if (t.link) {
    if (!(await confirmSymlink(t.link, t.path))) {
      return { status: 'skipped-symlink', path: t.link, resolved: t.path, existing: true };
    }
    try {
      const elsewhere = moved(file, t, roots, true);
      if (elsewhere) return elsewhere;
      const now = readText(t.path);
      if (now !== before) {
        const result = recompute(t.path, now, current => {
          checkRemovals(current, ids);
          return removeSection(current, id);
        });
        if (!result.removed) return { status: 'absent', path: t.path };
        text = result.text;
      }
    } catch (error) {
      return failed(file, t, error, 'delete', id);
    }
  }
  try {
    replaceFile(t.path, text);
  } catch (error) {
    return failed(file, t, error, 'delete', id);
  }
  return { status: 'removed', path: t.path, empty: text === '' };
}

// What uninstall would find, read without writing or asking. A missing file, a dangling link and
// an old devkit link carry no section; a path that cannot be looked up is failed. Anything else that is not a regular file is reported, so
// a FIFO is never opened.
// statuses: present | absent | failed
export function inspectSection(file, id, roots) {
  const t = resolveTarget(file, roots);
  if (t.stop) return t.stop.status === 'failed' ? t.stop : { status: 'absent', path: file };
  if (t.missing) return { status: 'absent', path: file };
  try {
    const span = findSection(readText(t.path), id);
    return span
      ? { status: 'present', path: t.path, link: t.link, offset: span.begin.start }
      : { status: 'absent', path: t.path };
  } catch (error) {
    return failed(file, t, error, 'delete', id);
  }
}
