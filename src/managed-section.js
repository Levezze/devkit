// Managed sections: devkit's block inside an instruction file the user owns.
//
//   <!-- devkit:begin <id> [repo-url] -->
//   ...devkit content...
//   <!-- devkit:end <id> -->
//
// A marker is a line holding only that comment, from column 0 and outside any fenced code block, matched on
// `devkit:begin <id>` / `devkit:end <id>` alone, so a changed or missing URL replaces the section
// in place. Nothing outside the markers is ever changed, apart from the one line break that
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

export class MarkerError extends Error {}
// A file devkit will not replace, whose section the user can still paste in by hand.
export class ManualEditError extends Error {}

// A marker is a whole line holding only the comment, from column 0 as devkit writes it:
// `<!-- devkit:begin <id> [url] -->` or `<!-- devkit:end <id> -->`. An indented comment (an
// example in a list item's code block), a line with anything else on it, or a comment left open
// is the user's text. Only begin takes the URL, and the URL never holds `-->`.
const MARKER = /^<!--[ \t]*devkit:(begin|end)[ \t]+([\w-]+)(?:[ \t]+(\S+?))?[ \t]*-->[ \t]*\r?$/;
function markerOf(line) {
  const m = MARKER.exec(line);
  if (!m || (m[3] !== undefined && (m[1] !== 'begin' || m[3].includes('-->')))) return null;
  return m;
}
// A fenced code block opens with three or more backticks or tildes, indented at most three
// spaces past its container, and closes on a line of the same character at least as long. Markers
// inside are text. A fence inside a list item, or opened on the item's own line (`- ```sh`,
// `10. ```sh`, `- 1) ~~~`), belongs to the item: its closing line sits at the item's content
// column, so it may be indented (tabs included) up to that column plus three, and a non-blank line
// indented less than that column ends the item, and the fence with it. So a column-0 marker is
// never inside a list item's fence, and an appended section ends one left open. A blank line is
// empty or holds only spaces and tabs; any other character, a nonbreaking space included, is
// text. Trailing CRs are not part of a line: a lone CR kept before an appended CRLF leaves
// `\r\r\n`, and the line before it must still read as a marker or a closing fence.
const FENCE_LINE = /^([ \t]*)(`{3,}|~{3,})(.*)$/;
const LIST_MARKER = /(?:[-+*]|(\d{1,9})[.)])/y;
const ITEM_AT = /(?:[-+*]|(\d{1,9})[.)])(?=[ \t]|$)/y;
const FENCE_RUN = /(`{3,}|~{3,})(.*)$/y;
const FENCE_CLOSE = /^([ \t]*)(`{3,}|~{3,})[ \t]*$/;
const HEADING = /^ {0,3}#{1,6}(?:[ \t]|$)/;
const SETEXT = /^ {0,3}(?:=+|-+)[ \t]*$/;
const QUOTE = /^ {0,3}> ?/;
const HTML_COMMENT = /^ {0,3}<!--/;
const BLANK = /^[ \t]*$/;
const LEAD = /^[ \t]*/;
// Stands for an HTML comment block left open in a quote, where a fence's characters would go.
const COMMENT = '<!--';
const TRAIL = /[ \t]*$/y;
const BOM = '﻿';

// A backtick fence's info string has no backticks; with one, the line is inline code.
const fenceOf = (chars, info, indent) => (chars[0] === '`' && info.includes('`') ? null : { chars, indent });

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

// Leading whitespace in columns, starting at column `from`, a tab reaching the next multiple of four.
function indentOf(line, from = 0) {
  let col = from;
  for (const ch of line) {
    if (ch === ' ') col += 1;
    else if (ch === '\t') col += 4 - (col % 4);
    else break;
  }
  return col - from;
}

// Three or more of one of - * _, alone on the line but for spaces and tabs.
function isBreak(line) {
  return indentOf(line) <= 3 && /^(?:-{3,}|\*{3,}|_{3,})$/.test(line.replace(/[ \t]/g, ''));
}

// The fence a line's own text opens, indented at most three, or null.
function fenceAt(s) {
  const f = FENCE_LINE.exec(s);
  return f && indentOf(f[1]) <= 3 ? fenceOf(f[2], f[3], 0) : null;
}

// The list item a line starts at column `indent` (its leading whitespace), or null: whether it is
// ordered and not 1, whether it is empty, and the content columns of it and of any item nested on
// the same line (`- 1. x`), each the marker's end plus the one to four columns after it, or plus
// one when five or more follow, or nothing does. Read left to right, so linear in the line.
function listItem(line, indent) {
  let pos = LEAD.exec(line)[0].length;
  let col = indent;
  const cols = [];
  let first = null;
  let empty = false;
  for (;;) {
    ITEM_AT.lastIndex = pos;
    const m = ITEM_AT.exec(line);
    if (!m) break;
    first ??= m;
    pos += m[0].length;
    const end = col + m[0].length;
    TRAIL.lastIndex = pos;
    empty = TRAIL.test(line);
    let gap = 0;
    for (; line[pos] === ' ' || line[pos] === '\t'; pos++) gap += line[pos] === ' ' ? 1 : 4 - ((end + gap) % 4);
    col = end + (empty || gap > 4 ? 1 : gap);
    cols.push(col);
    if (empty || gap > 4) break;
  }
  if (!first) return null;
  return { notOne: first[1] !== undefined && Number(first[1]) !== 1, empty: cols.length === 1 && empty, innerEmpty: empty, cols };
}

// The fence a list item's line opens, or null. Read left to right, one list marker at a time, so
// the time is linear in the line. Each marker is followed by one to four columns of spaces or
// tabs (five or more start indented code); the fence's column is the item's content column.
function itemFence(line, indent) {
  let pos = LEAD.exec(line)[0].length;
  let col = indent;
  for (;;) {
    LIST_MARKER.lastIndex = pos;
    if (!LIST_MARKER.exec(line)) return null;
    col += LIST_MARKER.lastIndex - pos;
    pos = LIST_MARKER.lastIndex;
    let gap = 0;
    for (; line[pos] === ' ' || line[pos] === '\t'; pos++) gap += line[pos] === ' ' ? 1 : 4 - ((col + gap) % 4);
    if (gap < 1 || gap > 4) return null;
    col += gap;
    FENCE_RUN.lastIndex = pos;
    const run = FENCE_RUN.exec(line);
    if (run) return fenceOf(run[1], run[2], col);
  }
}

// A quote line's text past every `>`, and how many it had.
function quoteBody(line) {
  let s = line;
  let depth = 0;
  for (; QUOTE.test(s); depth++) s = s.replace(QUOTE, '');
  return { body: s, depth };
}

// Whether text (its leading whitespace removed) starts a block that ends an open paragraph: a
// heading, break, fence, comment, quote, or a list item. In the paragraph's own container
// (`inside`), only a bullet or 1. with text does; outside it, the paragraph continues only lazily,
// and any item starts a list.
function interrupts(s, inside) {
  if (HEADING.test(s) || isBreak(s) || HTML_COMMENT.test(s) || fenceAt(s) || s.startsWith('>')) return true;
  const item = listItem(s, 0);
  return item !== null && (!inside || (!item.empty && !item.notOne));
}

// What a line that starts a block holds once its quote and list markers are read past: whether
// it is paragraph text, how many quotes it sits in, the content column of the list item it sits in
// inside the innermost quote (counted from that quote's text), and the fence it opens inside a
// quote, if any (a heading, break, fence, comment, empty item or indented code is no paragraph text).
function textOf(line) {
  const text = line.replace(LEAD, '');
  let s = text;
  // A break holds only one of `-*_` besides spaces and tabs, so it can start no earlier than the
  // run of those that ends the line, found once per character: checking each marker's rest whole
  // would make a line of many markers quadratic.
  const runs = {};
  const breakAt = () => {
    const c = s[0];
    if (c !== '-' && c !== '*' && c !== '_') return false;
    if (runs[c] === undefined) {
      let i = text.length;
      while (i > 0 && (text[i - 1] === c || text[i - 1] === ' ' || text[i - 1] === '\t')) i--;
      runs[c] = i;
    }
    return text.length - s.length >= runs[c] && isBreak(s);
  };
  let depth = 0;
  let col = 0;
  let item = null;
  const done = (text, fence = null, comment = false) => ({ text, depth, item, fence: depth > 0 ? fence : null, comment });
  for (;;) {
    const fence = fenceAt(s);
    if (fence) return done(false, fence.chars);
    // A comment block runs to the first line holding `-->`, which may be this one.
    if (HTML_COMMENT.test(s)) return done(false, s.includes('-->') ? null : COMMENT, !s.includes('-->'));
    if (BLANK.test(s) || HEADING.test(s) || breakAt()) return done(false);
    const quote = s[0] === '>';
    let width;
    if (quote) {
      width = s[1] === ' ' ? 2 : 1;
      depth += 1;
    } else {
      ITEM_AT.lastIndex = 0;
      const m = ITEM_AT.exec(s);
      if (!m) return done(true);
      width = m[0].length;
    }
    const rest = s.slice(width);
    const gap = indentOf(rest, width);
    if ((!quote && BLANK.test(rest)) || gap > (quote ? 3 : 4)) return done(false);
    if (quote) {
      col = gap;
      item = null;
    } else {
      item = col + width + gap;
      col = item;
    }
    s = rest.replace(LEAD, '');
  }
}

// The marker lines outside code fences, and the top-level fence still open at the end of the
// text, if any. A byte order mark is not part of the first line: it is skipped for matching, and
// a marker on that line starts after it, so a change to the section keeps it.
//
// Lists and quotes are followed as far as fences need, after CommonMark: the content columns of
// the open list items, and where the open paragraph sits: at the top level, in an item, or in a
// quote. A line that would continue a paragraph (one at the top level, or in the item the line
// stays in) cannot start an ordered item other than 1, or an empty item: it is that paragraph's
// text. After a paragraph the line has left, such as one in a quote or an item it is dedented
// from, it starts a new list. A line that starts no block continues the open paragraph, even
// dedented (a lazy line), and keeps its items open; any other line indented less than an item's
// content column closes that item. A line is read relative to the innermost item it is indented
// into, so a heading or fence there counts as one.
function scan(text) {
  const found = [];
  let fence = null;
  let quoted = null;
  let quoteAt = 0;
  let quoteDepth = 0;
  let quoteItem = null;
  let comment = null;
  let paragraph = null;
  let emptyItem = false;
  const items = [];
  // The content column of the innermost open item a line indented `indent` sits in, or 0. The
  // columns increase inward, so a binary search finds it.
  const containerOf = indent => {
    let lo = 0;
    let hi = items.length - 1;
    let col = 0;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (items[mid] <= indent) { col = items[mid]; lo = mid + 1; } else hi = mid - 1;
    }
    return col;
  };
  for (const l of lines(text)) {
    const skip = l.start === 0 && l.line.startsWith(BOM) ? BOM.length : 0;
    const raw = l.line.slice(skip);
    let end = raw.length;
    while (end > 0 && raw.charCodeAt(end - 1) === 13) end--;
    const line = raw.slice(0, end);
    const blank = BLANK.test(line);
    const indent = indentOf(line);
    // An item may begin with one blank line, not two: an empty item's line then a blank ends it.
    if (emptyItem && blank) items.pop();
    emptyItem = false;
    if (fence && fence.indent > 0 && !blank && indent < fence.indent) fence = null;
    if (fence) {
      const close = FENCE_CLOSE.exec(line);
      if (close && indentOf(close[1]) <= fence.indent + 3 && close[2][0] === fence.chars[0] && close[2].length >= fence.chars.length) fence = null;
      paragraph = null;
      continue;
    }
    // An HTML comment block (CommonMark type 2) holds every line as text through the first one
    // holding `-->`. Opened in a list item, it ends with the item, like a fence there.
    if (comment) {
      if (comment.indent > 0 && !blank && indent < comment.indent) comment = null;
      else {
        if (line.includes('-->')) comment = null;
        continue;
      }
    }
    if (blank) {
      paragraph = null;
      quoted = null;
      continue;
    }
    // Inside a quote: a fence opened there holds its lines until it closes, and a paragraph
    // there takes every line that starts no block. A line continues the quote only from the
    // container the quote opened in. A line outside the quote ends a fence in it, since code has
    // no lazy lines.
    if ((quoted !== null || paragraph === 'quote') && indent - quoteAt <= 3 && containerOf(indent) === quoteAt && line.replace(LEAD, '').startsWith('>')) {
      const { body, depth } = quoteBody(line.replace(LEAD, ''));
      if (quoted !== null) {
        // A fence opened in a list item inside the quote ends with the item: on a line with text
        // left of the item's content column. That line is then read like any other.
        if (quoteItem === null || BLANK.test(body) || indentOf(body) >= quoteItem) {
          if (quoted === COMMENT) {
            if (body.includes('-->')) quoted = null;
            continue;
          }
          const close = FENCE_CLOSE.exec(body);
          if (close && indentOf(close[1]) <= 3 && close[2][0] === quoted[0] && close[2].length >= quoted.length) quoted = null;
          continue;
        }
      } else {
        // The paragraph's own container: its quote, and the list item in that quote, if any.
        const inside = depth >= quoteDepth && (quoteItem === null || indentOf(body) >= quoteItem);
        if (inside && SETEXT.test(body)) {
          paragraph = null;
          continue;
        }
        if (!BLANK.test(body) && (indentOf(body) >= 4 || !interrupts(body.replace(LEAD, ''), inside))) continue;
      }
    }
    quoted = null;
    const base = containerOf(indent);
    const body = indent - base <= 3 ? line.replace(LEAD, '') : null;
    const innermost = items.length ? items[items.length - 1] : 0;
    const continues = paragraph === 'top' || (paragraph === 'item' && items.length > 0 && indent >= innermost);
    if (continues && body !== null && SETEXT.test(body)) {
      paragraph = null;
      continue;
    }
    const brk = body !== null && isBreak(body);
    const item = body === null || brk ? null : listItem(line, indent);
    const starts = item !== null && (!continues || !(item.empty || item.notOne));
    const own = body === null ? null : fenceAt(body);
    const block = starts || brk || own || (body !== null && (HEADING.test(body) || body.startsWith('>') || HTML_COMMENT.test(body)));
    if (paragraph !== null && !block) continue;
    while (items.length && items[items.length - 1] > indent) items.pop();
    // One at a time: spreading a line of thousands of nested items would overflow the stack.
    if (starts) for (const col of item.cols) items.push(col);
    const open = own ? { chars: own.chars, indent: base } : starts ? itemFence(line, indent) : null;
    if (open) {
      fence = open;
      paragraph = null;
      continue;
    }
    const m = markerOf(line);
    if (m) found.push({ start: l.start + skip, end: l.end, kind: m[1], id: m[2] });
    emptyItem = starts && item.innerEmpty;
    const held = body === null ? null : textOf(line);
    // A quote opened on an item's line sits in that item.
    if (held && held.depth > 0) {
      quoteAt = starts ? items[items.length - 1] : base;
      quoteDepth = held.depth;
      quoteItem = held.item;
    }
    quoted = held?.fence ?? null;
    if (held?.comment && held.depth === 0) comment = { indent: starts ? items[items.length - 1] : base };
    if (!held?.text) paragraph = null;
    else paragraph = held.depth > 0 ? 'quote' : starts || items.length ? 'item' : 'top';
  }
  return { markers: found, openFence: fence && fence.indent === 0 ? fence.chars : null, openComment: comment !== null && comment.indent === 0 };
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
    const { openFence: fence, openComment } = scan(text);
    if (fence) {
      throw new MarkerError(`the file ends inside an unclosed ${fence} code fence, so an appended section would read as code. Close the fence, then re-run.`);
    }
    // The comment would run on to the begin marker's own `-->`, so that marker would be text.
    if (openComment) {
      throw new MarkerError('the file ends inside an unclosed HTML comment (`<!--` with no `-->`), so an appended section would read as part of it. Close the comment, then re-run.');
    }
    out = `${text}${separatorFor(text, eol)}${fresh}${eol}`;
  } else {
    // The end line's own break, and any lone CR kept before it, stay outside the section.
    const endText = text.slice(span.end.start, span.end.end).replace(/\r*\n?$/, '');
    out = text.slice(0, span.begin.start) + fresh + text.slice(span.end.start + endText.length);
  }
  // Written only if the next run finds it again; otherwise every run would add another copy.
  if (!sections(out).get(id)) throw new MarkerError(`the "${id}" section would not be found again once written`);
  return out;
}

// The inverse of an append: the section's lines, and the one line break devkit put before it,
// unless taking that break would join the user's lines on either side. The break is the one the
// text before the block ends with, so a CRLF pair is never split, whatever the block's own ending.
export function removeSection(text, id) {
  const span = sections(text).get(id);
  if (!span) return { text, removed: false };
  let before = text.slice(0, span.begin.start);
  const after = text.slice(span.end.end);
  const sep = /\r?\n$/.exec(before)?.[0];
  if (sep) {
    const stripped = before.slice(0, -sep.length);
    if (after === '' || stripped === '' || stripped === BOM || stripped.endsWith('\n')) before = stripped;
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

const homeRoot = () => path.resolve(process.env.HOME || os.homedir());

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
      return { stop: { status: 'skipped-symlink', path: file, message: `${file} is a symlink to a missing file` } };
    }
    if (!target.isFile()) {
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
// `byHand` says what the user does instead, for a file left to them: paste the block in, or
// delete the marked lines.
function replaceFile(file, text, byHand) {
  const st = fs.statSync(file);
  if ((st.mode & 0o200) === 0) throw new Error('read-only (its owner has no write permission), so it is left as it is');
  fs.accessSync(file, fs.constants.W_OK);
  if (st.nlink > 1) {
    throw new ManualEditError(`has ${st.nlink} hard links, and replacing the file would leave the others on the old text; ${byHand}`);
  }
  if (hasAcl(file)) {
    throw new ManualEditError(`has an ACL, which replacing the file would drop; ${byHand}`);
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

const failed = (file, t, error) => ({
  status: 'failed', path: file, message: `${t.path ?? file}: ${error.message}`,
  ...(error instanceof ManualEditError ? { manual: true } : {}),
});

const PASTE = 'edit it by hand, pasting in the devkit block';
const deleteByHand = id => `edit it by hand, deleting the lines from devkit:begin ${id} through devkit:end ${id}`;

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

// statuses: created | updated | unchanged | skipped-symlink | legacy-link | failed
// `prefix` is the text a new file starts with, ahead of the section. With `approvedPath`, every
// write must land on exactly that path, link or not.
// A rejected confirmSymlink (Ctrl-C at the prompt) propagates to the caller.
// The result a write would give because the file no longer resolves to the path the user
// approved, or null when it still does, nothing was approved, or the file cannot be resolved
// (the write reports that itself). Lets a caller check the approval before its own checks.
export function approvalMoved(file, { roots, approvedPath }) {
  if (approvedPath === undefined) return null;
  const t = resolveTarget(file, roots);
  return !t.stop && t.path !== approvedPath ? retargeted(file, t.path, undefined) : null;
}

export async function applySectionToFile(file, { id, body, url, confirmSymlink, prefix = '', roots, approvedPath }) {
  const t = resolveTarget(file, roots);
  if (t.stop) return t.stop;
  if (approvedPath !== undefined && t.path !== approvedPath) return retargeted(file, t.path, undefined);
  if (t.missing && t.link && !(await confirmSymlink(t.link, t.path))) {
    return { status: 'skipped-symlink', path: t.link, resolved: t.path, existing: false };
  }
  let before;
  let after;
  let existing;
  try {
    if (t.missing) {
      const text = upsertSection(prefix, id, body, url);
      // Created at the path the user approved, not by following the link again.
      if (t.link) {
        const elsewhere = moved(file, t, roots, false);
        if (elsewhere) return elsewhere;
      }
      fs.mkdirSync(path.dirname(t.path), { recursive: true });
      if (t.link) {
        const elsewhere = moved(file, t, roots, false);
        if (elsewhere) return elsewhere;
      }
      createFile(t.path, text);
      return { status: 'created', path: t.path };
    }
    before = readText(t.path);
    existing = findSection(before, id) !== null;
    after = upsertSection(before, id, body, url);
  } catch (error) {
    return failed(file, t, error);
  }
  if (after === before) return { status: 'unchanged', path: t.path };
  if (t.link) {
    if (!(await confirmSymlink(t.link, t.path))) {
      return { status: 'skipped-symlink', path: t.link, resolved: t.path, existing };
    }
    // The answer can take a while: an edit made meanwhile is kept, and the change is worked out
    // again from the file as it now stands. A link moved meanwhile is not followed.
    try {
      const elsewhere = moved(file, t, roots, existing);
      if (elsewhere) return elsewhere;
      const now = readText(t.path);
      if (now !== before) {
        after = recompute(t.path, now, current => upsertSection(current, id, body, url));
        if (after === now) return { status: 'unchanged', path: t.path };
      }
    } catch (error) {
      return failed(file, t, error);
    }
  }
  try {
    replaceFile(t.path, after, PASTE);
  } catch (error) {
    return failed(file, t, error);
  }
  return { status: 'updated', path: t.path };
}

// The change applied again to a file that moved while the user was asked, or a conflict saying
// why it no longer applies.
function recompute(file, text, change) {
  try {
    return change(text);
  } catch (error) {
    throw new Error(`changed while waiting for the answer, and now ${error.message}`);
  }
}

// statuses: removed | absent | skipped-symlink | legacy-link | failed
export async function removeSectionFromFile(file, { id, confirmSymlink, roots, approvedPath }) {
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
    text = result.text;
  } catch (error) {
    return failed(file, t, error);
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
        const result = recompute(t.path, now, current => removeSection(current, id));
        if (!result.removed) return { status: 'absent', path: t.path };
        text = result.text;
      }
    } catch (error) {
      return failed(file, t, error);
    }
  }
  try {
    replaceFile(t.path, text, deleteByHand(id));
  } catch (error) {
    return failed(file, t, error);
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
    return failed(file, t, error);
  }
}
