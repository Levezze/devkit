#!/usr/bin/env node
// devkit-requests — check a request log against the chat it was taken from.
//
//   devkit-requests             the messages this work's log is missing, then what is still open
//   devkit-requests <log>       the same for one log, by its path or file name, on any branch
//   devkit-requests show <id>   one message in full
//
// A request log is <git common dir>/devkit/requests/<work>.md, written by the agent as
// share/planner/request-log.md says. This script only reads: the log, and the record the harness
// keeps of the chat, which holds every message whole after the agent's own context has been
// compacted. A message is accounted for when its id (m- and eight hex digits) is anywhere in a
// log of this repository, so running it twice gives the same answer.
//
// Claude Code's record is ${CLAUDE_CONFIG_DIR:-~/.claude}/projects/*/<CLAUDE_CODE_SESSION_ID>.jsonl;
// Codex's is ${CODEX_HOME:-~/.codex}/{sessions,archived_sessions}/**/rollout-*-<CODEX_THREAD_ID>.jsonl.
// Neither format is documented, so it never calls a log complete that it could not check: what the
// harness is known to add is left out, anything else of unknown origin is printed as unclassified,
// Claude Code's own queue is compared with what was delivered, and a record that can't be read is
// an error. Not read: answers to Codex's own request_user_input.
// Exit: 0 done, 2 something could not be checked (stderr says what).

import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';

const USAGE = 'usage: devkit-requests [<log> | show <id>]';
const BY_HAND = 'check the conversation by hand';
const ID = /\bm-[0-9a-f]{8}\b/g;
const RECENT = 10;
const LONG = 1500;
const LONG_REPLY = 600;
const LONG_ROW = 160;

let failed = false;
function warn(message) {
  console.error(`devkit-requests: ${message}`);
  failed = true;
}
class Stop extends Error {}
function die(message) {
  throw new Stop(message);
}
function git(args, input = '') {
  try {
    return execFileSync('git', args, { input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
}
// What a read gives, or undefined with a warning; a file or folder that isn't there is no error,
// unless it was there a moment ago (listed).
function reading(what, read, { listed = false } = {}) {
  try {
    return read();
  } catch (e) {
    if (!e.code) throw e;
    if (listed || e.code !== 'ENOENT') warn(`cannot read ${what} (${e.code}); ${BY_HAND}`);
    return undefined;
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

// Text the harness sends in the user's place: blocks in tags, which the user's words can follow,
// and notices, which are only told from a person's words by their exact shape.
const TAGGED = /^<(system-reminder|task-notification|local-command-[a-z]+|ci-monitor-event|side-sessions-event)\b[^>]*>[\s\S]*?<\/\1>\s*/;
const NOTICES = [
  /^\[Request interrupted by user[^\]]*\]$/,
  /^This session is being continued from a previous conversation/,
  /^Delegated task node:delegated-task:/,
  /^Note: the T3 server restarted, and this background work was cancelled/,
  /^Background command completed \(exit -?\d+\): /,
  /^Update on pull request #\d+ \(https?:\/\/\S+\), which T3 Code is watching for you/,
];
const RELAYED = /^Another Claude session sent a message:\s*/;
const NOT_TYPED = /^\[MESSAGE FROM NON-USER SOURCE[^\]\n]*\]\s*/;
const HAND_BACK = /^<agent-message[^>]*>\s*\[Subagent hand-back\]/;
const FROM_AGENT = /^(\[T3 Code: the agent in T3 thread|<cross-session-message\b|<agent-message\b)/;

// The text without what the harness put in front of it; plain() also gives a typed command as it was typed.
function untagged(raw) {
  let text = raw.trim();
  for (let tagged; (tagged = text.match(TAGGED));) text = text.slice(tagged[0].length);
  return text;
}
function plain(raw) {
  const text = untagged(raw);
  if (!/^<command-(name|message)>/.test(text)) return text;
  const part = name => text.match(new RegExp(`<command-${name}>([\\s\\S]*?)</command-${name}>`))?.[1].trim() ?? '';
  return `${part('name')} ${part('args')}`.trim();
}

// The app's own commands (/model, /compact) are recorded with their name first, a skill with its
// message. Alone they ask for nothing, and neither does the one setting a switch takes (/model opus).
// Any other words after one may ("/compact then add the export").
const SWITCH = /^\/(model|effort|fast|theme|color|output-style) [!-~]+$/;
const asksNothing = (raw, text) => untagged(raw).startsWith('<command-name>') && (!/\s/.test(text) || SWITCH.test(text));

// What a message says and who sent it, or null when the harness wrote it.
function read(raw, { typed = false } = {}) {
  const relayed = RELAYED.test(raw.trim());
  const text = plain(raw.trim().replace(RELAYED, ''));
  if (!text || HAND_BACK.test(text) || (!typed && NOTICES.some(shape => shape.test(text)))) return null;
  return { from: relayed || FROM_AGENT.test(text) ? 'another agent' : 'user', text, ...(asksNothing(raw, text) && { empty: true }) };
}

const answered = pairs => ({
  from: 'user, answering a question',
  text: pairs.map(([question, answer, note]) => `${question}\n→ ${[answer].flat().join(', ')}${note ? `\n  note: ${note}` : ''}`).join('\n'),
});
const REFUSED = /^The user doesn't want to proceed with this tool use\.[\s\S]*?To tell you how to proceed, the user said:\n([\s\S]+)/;
const NO_ANSWER = '[User did not answer this question';

const claudeContent = d => (d.attachment ? d.attachment.prompt : d.message?.content);

function fromClaude(d) {
  if (d.isSidechain) return null;
  const queued = d.type === 'attachment' && d.attachment?.type === 'queued_command' ? d.attachment : null;
  if (d.type !== 'user' && !queued) return null;
  const content = claudeContent(d);
  const results = Array.isArray(content) ? content.filter(c => c?.type === 'tool_result') : [];
  if (results.length) {
    const { answers, annotations } = d.toolUseResult ?? {};
    const given = Object.entries(answers ?? {}).filter(([, a]) => !String(a).startsWith(NO_ANSWER));
    if (given.length) return answered(given.map(([question, a]) => [question, a, annotations?.[question]?.notes]));
    const comment = results.filter(r => r.is_error).map(r => textOf(r.content).match(REFUSED)?.[1]).find(Boolean);
    return comment ? { from: 'user, refusing a tool call', text: comment.trim() } : null;
  }
  if (d.isCompactSummary || queued?.commandMode === 'task-notification') return null;
  const origin = (queued?.origin ?? d.origin)?.kind;
  if (origin === 'task-notification') return null;
  const message = read(textOf(content), { typed: origin === 'human' });
  if (!message) return null;
  if (origin === 'peer') return { ...message, from: 'another agent' };
  if (origin && origin !== 'human') return { ...message, from: `unclassified (${origin})` };
  // With no origin, the meta flag marks what the harness injected: skill bodies, image notes.
  if ((d.isMeta || queued?.isMeta) && message.from === 'user') return null;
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
  return (reading(dir, () => fs.readdirSync(dir, { withFileTypes: true })) ?? []).flatMap(e => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return depth ? walk(p, match, depth - 1) : [];
    return match(e.name) ? [p] : [];
  });
}

// HOME first, as the shells and the installer do; Windows alone would ignore it.
const userHome = () => process.env.HOME || os.homedir();

function recordFiles(tool, session) {
  if (tool === 'claude') {
    return walk(path.join(process.env.CLAUDE_CONFIG_DIR || path.join(userHome(), '.claude'), 'projects'), n => n === `${session}.jsonl`, 1);
  }
  const home = process.env.CODEX_HOME || path.join(userHome(), '.codex');
  return ['sessions', 'archived_sessions'].flatMap(d => walk(path.join(home, d), n => n.startsWith('rollout-') && n.endsWith(`-${session}.jsonl`)));
}

const REPLY = /^The user has read this reply[^:]*:\s*([\s\S]*)$/;
// A text as lines with nothing but its words, each between two breaks, so one can be found whole in another.
const words = raw => `\n${plain(raw).replace(/<\/?pasted_content[^>]*>/g, '').split('\n').map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n')}\n`;

// Every message of one chat, oldest first, or null when it has no record to read.
function messagesOf(chat) {
  const [, tool, session] = chat.match(/^(claude|codex)-(.+)$/);
  const files = recordFiles(tool, session);
  if (!files.length) {
    warn(`no record found for ${chat}, so its messages were not read; ${BY_HAND}`);
    return null;
  }
  const messages = new Map();
  const replies = [];
  const byRecord = new Map();
  // What the user sent while the agent worked is recorded twice: when it was queued, and when it
  // reached the agent. Both keep every place they stand in, since a chat can have several files and
  // one can repeat another's lines.
  const queue = new Map();
  const deliveries = new Map();
  const note = (map, key, place, found) => {
    if (!map.has(key)) map.set(key, { ...found, places: [] });
    map.get(key).places.push(place);
  };
  let unread = 0;
  const add = (key, time, message) => {
    const found = { id: idFor(key), chat, time, ...message };
    messages.set(found.id, found);
    byRecord.set(key, found);
    return found;
  };
  // Lines of one file are in the order things happened, though their clocks can be some ms off and
  // an old line can be written again. Between files only a later time tells.
  const firstIn = (found, file) => found.places.find(p => p.file === file)?.line;
  const reached = (delivery, entry) => {
    const shared = entry.places.map(p => p.file).filter(file => firstIn(delivery, file) !== undefined);
    if (!shared.length) return delivery.time > entry.time;
    return shared.some(file => firstIn(delivery, file) > firstIn(entry, file)) && !(delivery.time < entry.time - 1000);
  };
  const take = ({ text, whole }, state, place) => {
    // Most of a record is tool output; only an answer or a refusal in it is the user's.
    if (text.includes('"type":"tool_result"') && !text.includes('"answers"') && !text.includes('the user said:')) return;
    let d;
    try { d = JSON.parse(text); } catch { if (whole) unread++; return; }
    if (d.type === 'session_meta') { state.subagent = Boolean(d.payload?.source?.subagent); return; }
    const time = Date.parse(d.timestamp);
    if (d.type === 'queue-operation') {
      if (d.operation !== 'enqueue' || d.content === undefined) return;
      if (typeof d.content !== 'string' || Number.isNaN(time)) unread++;
      else {
        // The same words queued twice in one moment are two messages.
        const same = `${d.timestamp} ${d.content}`;
        const nth = (state.queued.get(same) ?? 0) + 1;
        state.queued.set(same, nth);
        note(queue, nth > 1 ? `${d.timestamp}#${nth} ${d.content}` : same, place, { time, content: d.content });
      }
      return;
    }
    if (d.attachment?.type === 'hook_additional_context') {
      const reply = [d.attachment.content].flat().map(c => String(c).match(REPLY)?.[1]).find(Boolean);
      if (reply) replies.push({ text: reply.trim().replace(/^"([\s\S]*)"$/, '$1'), row: d.attachment.answersRow, parent: d.parentUuid, key: d.uuid ?? `${d.timestamp} ${reply}`, time });
      return;
    }
    const message = tool === 'claude' ? fromClaude(d) : fromCodex(d, state.subagent);
    if (!message) return;
    const key = d.uuid ?? d.payload?.id ?? `${d.timestamp} ${message.text}`;
    // What the harness injected is a delivery only as a whole: a line inside it may be a quote.
    if (tool === 'claude' && message.from !== 'another agent') {
      const sent = textOf(claudeContent(d));
      const injected = (d.isMeta || d.attachment?.isMeta || NOT_TYPED.test(sent)) && message.from !== 'user';
      note(deliveries, key, place, injected ? { time, prompt: sent.replace(NOT_TYPED, '').trim(), parts: [] } : { time, parts: [words(sent)] });
    }
    if (message.empty) return;
    if (Number.isNaN(time)) { unread++; return; }
    const found = add(key, time, message);
    if (d.attachment?.source_uuid) byRecord.set(d.attachment.source_uuid, found);
  };
  const needles = tool === 'claude' ? ['"user"', '"queued_command"', '"hook_additional_context"', '"queue-operation"'] : ['"user"', '"session_meta"'];
  for (const file of files) {
    const state = { subagent: false, queued: new Map() };
    let line = 0;
    reading(file, () => { for (const found of linesHolding(file, needles)) take(found, state, { file, line: line++ }); }, { listed: true });
  }
  for (const reply of replies) {
    const message = byRecord.get(reply.row) ?? byRecord.get(reply.parent);
    if (message) message.reply = reply.text;
    else if (Number.isNaN(reply.time)) unread++;
    else add(reply.key, reply.time, { from: 'the app, in your voice', text: `quick reply: ${reply.text}` });
  }
  // Each entry needs a delivery of its own that holds all its words: several can arrive as one
  // message, and the same words sent twice are two messages. The longest entry picks first, since it
  // fits in the fewest places and a shorter one could take words out of its delivery; among equals
  // the latest, since the fewest deliveries came after it.
  // The record doesn't say where one message of a delivery ends. So lines of two messages that together
  // read like a third can be taken for it, and what they belong to is then shown as lost.
  const byTime = map => [...map].sort(([, a], [, b]) => a.time - b.time);
  const arrived = byTime(deliveries).map(([, d]) => d);
  const sent = byTime(queue)
    .map(([key, entry]) => ({ ...entry, key, message: read(entry.content), wanted: words(entry.content) }))
    .filter(({ message }) => message?.from === 'user' && !message.empty);
  for (const entry of [...sent].reverse().sort((a, b) => b.wanted.length - a.wanted.length)) {
    const after = arrived.filter(d => reached(d, entry));
    // An injected prompt can be nothing else's delivery, so it goes first and leaves the user's words
    // to the user's messages.
    const injected = after.find(d => d.prompt === entry.content.trim());
    const holds = part => part.includes(entry.wanted);
    const parts = after.find(d => d.parts.some(holds))?.parts;
    entry.arrived = Boolean(injected || parts);
    if (injected) injected.prompt = undefined;
    else if (parts) {
      // What stood on both sides of a message stays two parts, never read as one.
      const nth = parts.findLastIndex(holds);
      const start = parts[nth].lastIndexOf(entry.wanted);
      parts.splice(nth, 1, `${parts[nth].slice(0, start)}\n`, `\n${parts[nth].slice(start + entry.wanted.length)}`);
    }
  }
  for (const { key, time, message } of sent.filter(entry => !entry.arrived)) {
    add(key, time, { ...message, from: 'user, queued; nothing shows the agent got it' });
  }
  if (unread) warn(`${unread} line${unread === 1 ? '' : 's'} of the record of ${chat} could not be read; ${BY_HAND}`);
  if (!messages.size && !unread) warn(`no message was recognised in the record of ${chat}: it can't be opened, or its format has changed; ${BY_HAND}`);
  return [...messages.values()].sort((a, b) => a.time - b.time);
}

// Local time with its offset: what a person reads, and exact enough for a log's `since`.
function stamp(time) {
  const offset = -new Date(time).getTimezoneOffset();
  const local = new Date(time + offset * 60_000).toISOString().slice(0, 19);
  const two = n => String(Math.trunc(n)).padStart(2, '0');
  return `${local}${offset < 0 ? '-' : '+'}${two(Math.abs(offset) / 60)}:${two(Math.abs(offset) % 60)}`;
}

const cut = (text, max, note = '') => (text.length <= max ? text : `${text.slice(0, max).trimEnd()} …${note}`);

function show(message, { full = false } = {}) {
  const most = max => (full ? Infinity : max);
  const note = ` [cut: devkit-requests show ${message.id} prints all of it]`;
  console.log(`${message.id} · ${stamp(message.time)} · ${message.from}`);
  console.log(cut(message.text, most(LONG), note));
  if (message.reply) console.log(`  quick reply: ${cut(message.reply, most(LONG_REPLY), note)}`);
  console.log('');
}

// ---- The logs ----

const CHAT = /^((?:claude|codex)-[A-Za-z0-9-]+) since (\S+)$/;

// A log decides what still has to be done, so only the user's own folder is read.
function isYours(dir, stat = fs.statSync) {
  const found = reading(dir, () => stat(dir));
  if (!found) return false;
  if (found.isDirectory() && (!process.getuid || found.uid === process.getuid())) return true;
  warn(`${dir} is not a folder of yours, so it was not read`);
  return false;
}

function readLogs(dirs) {
  return dirs.flatMap(dir => {
    const names = reading(dir, () => fs.readdirSync(dir)) ?? [];
    return names.filter(n => n.endsWith('.md')).sort().flatMap(name => {
      const file = path.join(dir, name);
      const text = reading(file, () => fs.readFileSync(file, 'utf8'), { listed: true })?.replace(/\r\n/g, '\n');
      if (text === undefined) return [];
      const field = key => text.match(new RegExp(`^${key}:(.*)$`, 'm'))?.[1].trim() ?? '';
      const chats = [];
      const unreadable = [];
      for (const [line, value] of text.matchAll(/^chat:(.*)$/gm)) {
        const m = value.trim().match(CHAT);
        const since = m ? Date.parse(m[2]) : NaN;
        if (Number.isNaN(since)) unreadable.push(line);
        else chats.push({ chat: m[1], since });
      }
      return { file, text, chats, unreadable, branch: field('branch'), pr: field('pr'), done: /^done\b/i.test(field('status')) };
    });
  });
}

const CLOSED = /^(done|later|replaced|dropped)([^a-z]|$)/;
const LEVELS = ['this PR', 'must do', 'can wait'];

function openRows(log) {
  const table = log.text.split('\n').filter(l => l.startsWith('|'))
    .map(l => l.replace(/\\\|/g, '\u0001').split('|').slice(1, -1).map(c => c.replaceAll('\u0001', '|').trim()));
  const at = table.findIndex(cells => cells.includes('Status') && cells.includes('Needed'));
  if (at === -1) {
    warn(`${log.file}: no table with the columns Status and Needed; read it by hand`);
    return null;
  }
  const column = name => table[at].indexOf(name);
  return table.slice(at + 1).filter(cells => !cells.every(c => /^:?-*:?$/.test(c))).map(cells => {
    const cell = name => cells[column(name)] ?? '';
    const needed = cell('Needed');
    const level = LEVELS.find(l => needed.toLowerCase().startsWith(l.toLowerCase()));
    return { id: cell('ID'), words: cell('Your words'), status: cell('Status'), needed, level };
  }).filter(row => !CLOSED.test(row.status.toLowerCase()));
}

const nameOf = log => `${log.file} (${[`branch ${log.branch || 'none'}`, log.pr].filter(Boolean).join(', ')})`;

function printOpen(log) {
  console.log(nameOf(log));
  const rows = openRows(log);
  if (rows && !rows.length) console.log('nothing open');
  for (const level of rows ? [...LEVELS, undefined] : []) {
    const here = rows.filter(r => r.level === level);
    if (!here.length) continue;
    console.log(`${level ?? 'no level'}: ${here.length}`);
    for (const r of here) {
      const detail = level && r.needed.length > level.length ? ` · ${r.needed}` : '';
      console.log(`  ${r.id} · ${r.status || 'no status'}${detail} · ${cut(r.words, LONG_ROW)}`);
    }
  }
  console.log('');
}

// ---- The command ----

const startLine = chat => `chat: ${chat} since <time>`;

function main([command, arg, ...extra]) {
  const showing = command === 'show';
  if (extra.length || (showing ? !/^m-[0-9a-f]{8}$/.test(arg ?? '') : arg !== undefined)) die(USAGE);
  const common = git(['rev-parse', '--path-format=absolute', '--git-common-dir']);
  if (!common) die('not inside a git repository; run it from the checkout you work in');
  const dir = path.join(common, 'devkit', 'requests');
  const fallback = path.join('/tmp', `devkit-requests-${process.getuid?.() ?? 'user'}`, git(['hash-object', '--stdin'], common));
  // Another user could have made the fallback folder, or its parent, first, or put a link there.
  const logs = readLogs([
    ...(isYours(dir) ? [dir] : []),
    ...([path.dirname(fallback), fallback].every(d => isYours(d, fs.lstatSync)) ? [fallback] : []),
  ]);
  // Claude Code started from a Codex shell inherits Codex's id, and the other way round, so both
  // can be set. Each has to be in the log, or it is reported.
  const here = [];
  if (process.env.CLAUDE_CODE_SESSION_ID) here.push(`claude-${process.env.CLAUDE_CODE_SESSION_ID}`);
  if (process.env.CODEX_THREAD_ID) here.push(`codex-${process.env.CODEX_THREAD_ID}`);

  if (showing) {
    const chats = new Set([...here, ...logs.flatMap(l => l.chats.map(c => c.chat))]);
    for (const chat of chats) {
      const message = messagesOf(chat)?.find(m => m.id === arg);
      if (!message) continue;
      show(message, { full: true });
      failed = false;
      return;
    }
    die(`no message ${arg} in ${[...chats].join(', ') || 'any chat a log names'}`);
  }

  const branch = git(['branch', '--show-current']);
  const names = (log, chat) => log.chats.some(c => c.chat === chat);
  const active = logs.filter(l => !l.done);
  const mine = command === undefined
    ? active.filter(l => here.some(chat => names(l, chat)) || (branch && l.branch === branch))
    : logs.filter(l => l.file === path.resolve(command) || path.basename(l.file) === command);
  if (command !== undefined && !mine.length) die(`no request log ${command} in ${dir}\n${USAGE}`);
  if (!here.length && !mine.length) {
    die(`neither CLAUDE_CODE_SESSION_ID nor CODEX_THREAD_ID is set and no log is on this branch, so there is nothing to read; ${BY_HAND}${active.length ? `. Active here: ${active.map(nameOf).join(', ')}` : ''}`);
  }

  const known = new Set(logs.flatMap(l => l.text.match(ID) ?? []));
  const since = new Map();
  for (const { chat, since: time } of mine.flatMap(l => l.chats)) since.set(chat, Math.min(time, since.get(chat) ?? Infinity));
  for (const log of mine) {
    for (const line of log.unreadable) warn(`${log.file}: cannot read the line "${line}"; it is "chat: <claude|codex>-<session id> since <ISO time>"`);
  }

  let total = 0;
  let missing = 0;
  for (const [chat, start] of since) {
    const all = messagesOf(chat);
    const messages = all?.filter(m => m.time >= start) ?? [];
    if (all?.length && !messages.length) {
      warn(`no message in ${chat} since ${stamp(start)}, and its last one is from ${stamp(all.at(-1).time)}: correct the time on its "chat:" line`);
    }
    const unlogged = messages.filter(m => !known.has(m.id));
    total += messages.length;
    missing += unlogged.length;
    if (unlogged.length) console.log(`chat ${chat}\n`);
    unlogged.forEach(m => show(m));
  }

  const unlisted = here.filter(chat => !mine.some(l => names(l, chat)));
  if (command !== undefined) {
    if (!since.size) warn(`${mine.map(l => l.file).join(', ')} names no chat to read; ${BY_HAND}`);
    if (!here.length) console.log(`No session id is set here, so this chat was not compared with that log; ${BY_HAND} if any of the work was asked for in it.\n`);
    for (const chat of unlisted) console.log(`This chat is not in that log. If any of the work was asked for here, add the line, with the time it was first asked for:\n${startLine(chat)}\n`);
  } else {
    if (!here.length) warn(`neither CLAUDE_CODE_SESSION_ID nor CODEX_THREAD_ID is set, so this chat's own messages were not read; ${BY_HAND}`);
    for (const chat of unlisted) {
      if (mine.length) console.log(`this chat is not in ${mine.map(l => l.file).join(', ')}. Its recent messages:\n`);
      else {
        console.log(`no request log names this chat or the branch ${branch || '(detached)'}. A log goes in ${dir}, or in ${fallback} when the harness won't let you write there.`);
        if (active.length) console.log(`Active here: ${active.map(nameOf).join(', ')}`);
        console.log('Recent messages of this chat:\n');
      }
      const unlogged = (messagesOf(chat) ?? []).filter(m => !known.has(m.id));
      unlogged.slice(-RECENT).forEach(m => show(m));
      if (unlogged.length > RECENT) console.log(`${unlogged.length - RECENT} earlier ones are not shown.`);
      console.log(`Add this line to the log, with the time of the message that asked for the work, and run this again:\n${startLine(chat)}\n`);
    }
  }

  mine.forEach(printOpen);
  if (!mine.length) return;
  const others = command === undefined ? active.filter(l => !mine.includes(l)) : [];
  if (others.length) console.log(`Also active here, not checked: ${others.map(nameOf).join(', ')}\n`);
  if (missing) console.log(`${missing} not in the log`);
  else if (!failed && (command !== undefined || !unlisted.length)) {
    const from = since.size === 1 ? ` (from ${stamp([...since.values()][0])})` : '';
    const whose = command !== undefined && !(here.length && !unlisted.length) ? ' of the chats it names' : '';
    console.log(`all ${total} message${total === 1 ? '' : 's'}${whose} ${total === 1 ? 'is' : 'are'} in the log${from}`);
  }
}

// A reader that closes early (head) is no error. The exit code is set, never forced: exiting now
// would drop what a slow pipe has not taken yet.
process.stdout.on('error', e => { if (e.code !== 'EPIPE') throw e; });
try {
  main(process.argv.slice(2));
} catch (e) {
  if (!(e instanceof Stop)) throw e;
  warn(e.message);
}
process.exitCode = failed ? 2 : 0;
