#!/usr/bin/env node
// devkit-requests — check a request log against the chat it was taken from.
//
//   devkit-requests             every message the log does not account for
//   devkit-requests show <id>   one message in full
//   devkit-requests open        what is still open in the log, by level
//
// A request log is <git common dir>/devkit/requests/<work>.md, written by the agent as
// share/planner/request-log.md says. This script only reads: the log, and the record the harness
// keeps of the chat, which holds every message whole after the agent's own context has been
// compacted. A message is accounted for when its id (m- and eight hex digits) is anywhere in a
// log of this repository, so running it twice gives the same answer.
//
// Claude Code's record is ${CLAUDE_CONFIG_DIR:-~/.claude}/projects/*/<CLAUDE_CODE_SESSION_ID>.jsonl;
// Codex's is ${CODEX_HOME:-~/.codex}/{sessions,archived_sessions}/**/rollout-*-<CODEX_THREAD_ID>.jsonl.
// Neither format is documented. What the harness is known to add is left out; anything else of
// unknown origin is printed as unclassified, and a record that can't be read is an error, so a
// format change shows instead of passing for a clean log.
// Exit: 0 done, 2 something could not be checked (stderr says what).

import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';

const USAGE = 'usage: devkit-requests [show <id> | open]';
const BY_HAND = 'check the conversation by hand';
const ID = /\bm-[0-9a-f]{8}\b/g;
const RECENT = 10;
const LONG = 1500;
const LONG_REPLY = 600;

let failed = false;
function warn(message) {
  console.error(`devkit-requests: ${message}`);
  failed = true;
}
function die(message) {
  warn(message);
  process.exit(2);
}
function git(...args) {
  try {
    return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
}

// ---- The chat's record ----

// Session records reach hundreds of megabytes, so a line is only decoded when it holds one of the
// needles, which are searched for in the raw bytes.
function* linesHolding(file, needles) {
  const marks = needles.map(n => Buffer.from(n));
  const fd = fs.openSync(file, 'r');
  const chunk = Buffer.allocUnsafe(8 * 1024 * 1024);
  let rest = [];
  const wanted = line => marks.some(mark => line.includes(mark));
  try {
    for (let read; (read = fs.readSync(fd, chunk, 0, chunk.length, null)) > 0;) {
      let from = 0;
      for (let end; (end = chunk.subarray(0, read).indexOf(10, from)) !== -1; from = end + 1) {
        const piece = chunk.subarray(from, end);
        const line = rest.length ? Buffer.concat([...rest, piece]) : piece;
        rest = [];
        if (wanted(line)) yield { text: line.toString('utf8'), whole: true };
      }
      if (from < read) rest.push(Buffer.from(chunk.subarray(from, read)));
    }
    const last = Buffer.concat(rest);
    if (last.length && wanted(last)) yield { text: last.toString('utf8'), whole: false };
  } finally {
    fs.closeSync(fd);
  }
}

const idFor = key => `m-${crypto.createHash('sha256').update(key).digest('hex').slice(0, 8)}`;

const textOf = content => {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.map(c => (c?.type === 'text' ? c.text ?? '' : c?.type ? `[${c.type}]` : '')).filter(Boolean).join('\n');
};

// Text the harness sends in the user's place, and a subagent handing its own result back.
const NOT_THE_USER = [
  '[Request interrupted by user', '<local-command-', '<task-notification', '<ci-monitor-event', '<side-sessions-event',
  'This session is being continued from a previous conversation', 'Delegated task finished.', 'Delegated task node:',
  'Note: the T3 server restarted', 'Background command completed (exit ', 'Update on pull request #',
];
const HAND_BACK = /^<agent-message[^>]*>\s*\[Subagent hand-back\]/;
const FROM_AGENT = ['[T3 Code: the agent in T3 thread', '<cross-session-message'];

// What a message says and who sent it, or null when the harness wrote it.
function read(raw) {
  let text = raw.trim().replace(/^Another Claude session sent a message:\s*/, '');
  for (let reminder; (reminder = text.match(/^<system-reminder>[\s\S]*?<\/system-reminder>\s*/));) text = text.slice(reminder[0].length);
  if (!text || HAND_BACK.test(text) || NOT_THE_USER.some(start => text.startsWith(start))) return null;
  // The app's own commands (/model, /compact) start with their name, a skill with its message.
  if (text.startsWith('<command-name>')) return null;
  if (text.startsWith('<command-message>')) {
    const args = text.match(/<command-args>([\s\S]*?)<\/command-args>/)?.[1].trim();
    return args ? { from: 'user', text: `${text.match(/<command-name>(.*?)<\/command-name>/)?.[1] ?? ''} ${args}`.trim() } : null;
  }
  return { from: FROM_AGENT.some(start => text.startsWith(start)) ? 'another agent' : 'user', text };
}

const answered = pairs => ({
  from: 'user, answering a question',
  text: pairs.map(([question, answer]) => `${question}\n→ ${[answer].flat().join(', ')}`).join('\n'),
});
const SAID = /To tell you how to proceed, the user said:\n([\s\S]+)/;
const NO_ANSWER = '[User did not answer this question';

function fromClaude(d) {
  if (d.isSidechain) return null;
  const queued = d.type === 'attachment' && d.attachment?.type === 'queued_command' ? d.attachment : null;
  if (d.type !== 'user' && !queued) return null;
  const content = queued ? queued.prompt : d.message?.content;
  const results = Array.isArray(content) ? content.filter(c => c?.type === 'tool_result') : [];
  if (results.length) {
    const answers = Object.entries(d.toolUseResult?.answers ?? {}).filter(([, a]) => !String(a).startsWith(NO_ANSWER));
    if (answers.length) return answered(answers);
    const comment = results.filter(r => r.is_error).map(r => textOf(r.content).match(SAID)?.[1]).find(Boolean);
    return comment ? { from: 'user, refusing a tool call', text: comment.trim() } : null;
  }
  if (d.isCompactSummary || queued?.commandMode === 'task-notification') return null;
  const origin = (queued?.origin ?? d.origin)?.kind;
  if (origin === 'task-notification') return null;
  const message = read(textOf(content));
  if (!message) return null;
  if (origin === 'peer') return { ...message, from: 'another agent' };
  if (origin && origin !== 'human') return { ...message, from: `unclassified (${origin})` };
  // With no origin, the meta flag marks what the harness injected: skill bodies, image notes.
  if (d.isMeta || queued?.isMeta) return null;
  return message;
}

const CODEX_USER = /^user\.(text|image|audio)$/;
const CODEX_HARNESS = /^(user\.heartbeat|generic\.turn_aborted|(environments|agents_md|additional_content|skills|plugins)\..*)$/;
const CODEX_WRAPPER = /^(<(environment_context|user_instructions|turn_aborted|heartbeat|user_action|skill|in-app-browser-context)\b|# AGENTS\.md instructions )/;

function fromCodex(d, subagent) {
  const p = d.payload;
  if (d.type !== 'response_item' || p?.type !== 'message' || p.role !== 'user') return null;
  const kinds = p.internal_chat_message_metadata_passthrough?.content_item_kinds;
  const texts = [];
  let unknown = '';
  for (const [i, item] of (p.content ?? []).entries()) {
    const kind = kinds?.[i];
    const text = item?.text ?? (item?.type ? `[${item.type.replace(/^input_/, '')}]` : '');
    if (kind && CODEX_HARNESS.test(kind)) continue;
    if (CODEX_WRAPPER.test(text.trimStart())) continue;
    if (kind && !CODEX_USER.test(kind)) unknown = kind;
    texts.push(text);
  }
  const message = read(texts.join('\n'));
  if (!message) return null;
  if (unknown) return { ...message, from: `unclassified (${unknown})` };
  if (subagent) return { ...message, from: 'another agent' };
  const reply = message.text.match(/^<send_user_message_question_reply>([\s\S]*?)<\/send_user_message_question_reply>/)?.[1];
  if (reply === undefined) return message;
  try { return answered(JSON.parse(reply).map(r => [r.question, r.answer])); } catch { return { ...message, text: reply.trim() }; }
}

function walk(dir, match, depth = 4) {
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return []; }
  return entries.flatMap(e => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return depth ? walk(p, match, depth - 1) : [];
    return match(e.name) ? [p] : [];
  });
}

function recordFiles(tool, session) {
  if (tool === 'claude') {
    return walk(path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'projects'), n => n === `${session}.jsonl`, 1);
  }
  const home = process.env.CODEX_HOME || path.join(os.homedir(), '.codex');
  return ['sessions', 'archived_sessions'].flatMap(d => walk(path.join(home, d), n => n.startsWith('rollout-') && n.endsWith(`-${session}.jsonl`)));
}

const REPLY = /^The user has read this reply[^:]*:\s*([\s\S]*)$/;

// Every message of one chat, oldest first.
function messagesOf(chat) {
  const [, tool, session] = chat.match(/^(claude|codex)-(.+)$/);
  const files = recordFiles(tool, session);
  if (!files.length) {
    warn(`no record found for ${chat}, so its messages were not read; ${BY_HAND}`);
    return [];
  }
  const messages = new Map();
  const replies = [];
  const byRecord = new Map();
  let unread = 0;
  for (const file of files) {
    let subagent = false;
    const needles = tool === 'claude' ? ['"type":"user"', '"queued_command"', '"hook_additional_context"'] : ['"role":"user"', '"session_meta"'];
    for (const { text, whole } of linesHolding(file, needles)) {
      // Most of a record is tool output; only an answer or a refusal in it is the user's.
      if (text.includes('"type":"tool_result"') && !text.includes('"answers"') && !text.includes('the user said:')) continue;
      let d;
      try { d = JSON.parse(text); } catch { if (whole) unread++; continue; }
      if (d.type === 'session_meta') { subagent = typeof d.payload?.source === 'object' && d.payload.source !== null; continue; }
      if (d.attachment?.type === 'hook_additional_context') {
        const reply = [d.attachment.content].flat().map(c => String(c).match(REPLY)?.[1]).find(Boolean);
        if (reply) replies.push({ text: reply.trim().replace(/^"([\s\S]*)"$/, '$1'), row: d.attachment.answersRow, parent: d.parentUuid });
        continue;
      }
      const message = tool === 'claude' ? fromClaude(d) : fromCodex(d, subagent);
      if (!message) continue;
      const time = Date.parse(d.timestamp);
      if (Number.isNaN(time)) { unread++; continue; }
      const key = d.uuid ?? d.payload?.id ?? `${d.timestamp} ${message.text}`;
      const found = { id: idFor(key), chat, time, ...message };
      messages.set(found.id, found);
      byRecord.set(key, found);
      if (d.attachment?.source_uuid) byRecord.set(d.attachment.source_uuid, found);
    }
  }
  for (const reply of replies) {
    const message = byRecord.get(reply.row) ?? byRecord.get(reply.parent);
    if (message) message.reply = reply.text;
  }
  if (unread) warn(`${unread} line${unread === 1 ? '' : 's'} of the record of ${chat} could not be read; ${BY_HAND}`);
  if (!messages.size && !unread) warn(`no message was recognised in the record of ${chat}: its format may have changed; ${BY_HAND}`);
  return [...messages.values()].sort((a, b) => a.time - b.time);
}

// Local time with its offset: what a person reads, and exact enough for a log's `since`.
function stamp(time) {
  const offset = -new Date(time).getTimezoneOffset();
  const local = new Date(time + offset * 60_000).toISOString().slice(0, 19);
  const two = n => String(Math.trunc(n)).padStart(2, '0');
  return `${local}${offset < 0 ? '-' : '+'}${two(Math.abs(offset) / 60)}:${two(Math.abs(offset) % 60)}`;
}

function show(message, { full = false } = {}) {
  const cut = (text, max, note) => (full || text.length <= max ? text : `${text.slice(0, max).trimEnd()} … [cut: ${note}]`);
  console.log(`${message.id} · ${stamp(message.time)} · ${message.from}`);
  console.log(cut(message.text, LONG, `devkit-requests show ${message.id} prints all of it`));
  if (message.reply) console.log(`  quick reply: ${cut(message.reply, LONG_REPLY, `devkit-requests show ${message.id}`)}`);
  console.log('');
}

// ---- The logs ----

const CHAT = /^((?:claude|codex)-[A-Za-z0-9-]+) since (\S+)$/;

function readLogs(dir) {
  let names;
  try { names = fs.readdirSync(dir).filter(n => n.endsWith('.md')).sort(); } catch { return []; }
  return names.map(name => {
    const file = path.join(dir, name);
    const text = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
    const head = text.split(/^\|/m, 1)[0];
    const field = key => head.match(new RegExp(`^${key}: (.*)$`, 'm'))?.[1].trim() ?? '';
    const chats = [...head.matchAll(/^chat: (.*)$/gm)].map(([line, value]) => {
      const m = value.trim().match(CHAT);
      const since = m ? Date.parse(m[2]) : NaN;
      if (Number.isNaN(since)) die(`${file}: cannot read the line "${line}"; it is "chat: <claude|codex>-<session id> since <ISO time>"`);
      return { chat: m[1], since };
    });
    return { file, text, chats, branch: field('branch'), active: field('status') === 'ACTIVE' };
  });
}

const CLOSED = /^(done|later|replaced|dropped)([^a-z]|$)/;
const LEVELS = ['this PR', 'must do', 'can wait'];

function openRows(log) {
  const table = log.text.split('\n').filter(l => l.startsWith('|'))
    .map(l => l.replace(/\\\|/g, '\u0001').split('|').slice(1, -1).map(c => c.replaceAll('\u0001', '|').trim()));
  const at = table.findIndex(cells => cells.includes('Status') && cells.includes('Needed'));
  if (at === -1) die(`${log.file}: no table with the columns Status and Needed; read it by hand`);
  const column = name => table[at].indexOf(name);
  return table.slice(at + 1).filter(cells => !cells.every(c => /^:?-*:?$/.test(c))).map(cells => {
    const cell = name => cells[column(name)] ?? '';
    const needed = cell('Needed');
    const level = LEVELS.find(l => needed.toLowerCase().startsWith(l.toLowerCase()));
    return { id: cell('ID'), words: cell('Your words'), status: cell('Status'), needed, level };
  }).filter(row => !CLOSED.test(row.status.toLowerCase()));
}

function printOpen(log) {
  console.log(`${log.file} (branch ${log.branch || 'none'})`);
  const rows = openRows(log);
  if (!rows.length) console.log('nothing open');
  for (const level of [...LEVELS, undefined]) {
    const here = rows.filter(r => r.level === level);
    if (!here.length) continue;
    console.log(`${level ?? 'no level'}: ${here.length}`);
    for (const r of here) {
      const detail = level && r.needed.length > level.length ? ` · ${r.needed}` : '';
      console.log(`  ${r.id} · ${r.status || 'no status'}${detail} · ${r.words}`);
    }
  }
  console.log('');
}

// ---- Commands ----

const [command, arg, ...extra] = process.argv.slice(2);
const usable = command === undefined || (command === 'open' && arg === undefined) || (command === 'show' && /^m-[0-9a-f]{8}$/.test(arg ?? ''));
if (!usable || extra.length) die(USAGE);

const common = git('rev-parse', '--path-format=absolute', '--git-common-dir');
if (!common) die('not inside a git repository; run it from the checkout you work in');
const dir = path.join(common, 'devkit', 'requests');
const branch = git('branch', '--show-current');
const logs = readLogs(dir);
const active = logs.filter(l => l.active);

// Claude Code started from a Codex shell inherits Codex's id, and the other way round, so both
// can be set; the log's `chat:` lines say which one is meant.
const here = [];
if (process.env.CLAUDE_CODE_SESSION_ID) here.push(`claude-${process.env.CLAUDE_CODE_SESSION_ID}`);
if (process.env.CODEX_THREAD_ID) here.push(`codex-${process.env.CODEX_THREAD_ID}`);
const named = list => list.map(l => `${l.file} (branch ${l.branch || 'none'})`).join(', ');
const listed = log => log.chats.some(c => here.includes(c.chat));
const mine = active.filter(l => listed(l) || (branch && l.branch === branch));

if (command === 'open') {
  const onBranch = active.filter(l => branch && l.branch === branch);
  const wanted = onBranch.length ? onBranch : active;
  if (!wanted.length) console.log(`no active request log in this repository (${dir})`);
  wanted.forEach(printOpen);
  const others = active.filter(l => !wanted.includes(l));
  if (others.length) console.log(`Also active: ${named(others)}`);
  process.exit(failed ? 2 : 0);
}

if (!here.length) die(`neither CLAUDE_CODE_SESSION_ID nor CODEX_THREAD_ID is set, so this chat has no record to read; ${BY_HAND}`);

if (command === 'show') {
  const chats = new Set([...here, ...active.flatMap(l => l.chats.map(c => c.chat))]);
  for (const chat of chats) {
    const message = messagesOf(chat).find(m => m.id === arg);
    if (message) { show(message, { full: true }); process.exit(0); }
  }
  die(`no message ${arg} in ${[...chats].join(', ')}`);
}

const known = new Set(logs.flatMap(l => l.text.match(ID) ?? []));
const since = new Map();
for (const { chat, since: time } of mine.flatMap(l => l.chats)) since.set(chat, Math.min(time, since.get(chat) ?? Infinity));

let total = 0;
let missing = 0;
for (const [chat, start] of since) {
  const messages = messagesOf(chat).filter(m => m.time >= start);
  const unlogged = messages.filter(m => !known.has(m.id));
  total += messages.length;
  missing += unlogged.length;
  if (unlogged.length) console.log(`chat ${chat}\n`);
  unlogged.forEach(m => show(m));
}

if (!mine.some(listed)) {
  if (mine.length) console.log(`this chat is not in ${mine.map(l => l.file).join(', ')}. Its recent messages:\n`);
  else {
    console.log(`no request log names this chat or the branch ${branch || '(detached)'}. A log goes in ${dir}.`);
    if (active.length) console.log(`Active here: ${named(active)}`);
    console.log('Recent messages of this chat:\n');
  }
  for (const chat of here) {
    messagesOf(chat).filter(m => !known.has(m.id)).slice(-RECENT).forEach(m => show(m));
    console.log(`Add this line to the log, with the time of the message that asked for the work:\nchat: ${chat} since <time>\n`);
  }
}

if (mine.length) {
  if (missing) console.log(`${missing} not in the log`);
  else if (!failed) console.log(`all ${total} messages are in the log`);
  console.log(`log: ${mine.map(l => l.file).join(', ')}`);
}
process.exit(failed ? 2 : 0);
