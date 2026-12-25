// bin/devkit-requests.mjs: reads the chat's own record and prints every message the request log
// (<git common dir>/devkit/requests/*.md) does not account for. Every record here is synthetic.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { isolatedGitEnv } from './helpers/git-env.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = path.join(ROOT, 'bin', 'devkit-requests.mjs');
const CHAT = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const THREAD = '01900000-0000-7000-8000-000000000001';
const START = '2026-01-05T15:00:00-05:00';

const at = minute => new Date(Date.parse('2026-01-05T20:00:00Z') + minute * 60_000).toISOString();
let seq = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++seq).padStart(12, '0')}`;
const said = (minute, content, extra = {}) => ({
  type: 'user', uuid: uuid(), timestamp: at(minute), isSidechain: false, promptSource: 'sdk',
  message: { role: 'user', content }, ...extra,
});
const queued = (minute, prompt, attachment = {}, extra = {}) => ({
  type: 'attachment', uuid: uuid(), timestamp: at(minute), isSidechain: false,
  attachment: { type: 'queued_command', commandMode: 'prompt', prompt, ...attachment }, ...extra,
});
const enqueued = (minute, content) => ({ type: 'queue-operation', operation: 'enqueue', timestamp: at(minute), sessionId: CHAT, content });
const codexSaid = (minute, texts, kinds, extra = {}) => ({
  type: 'response_item', timestamp: at(minute),
  payload: {
    type: 'message', role: 'user', id: `msg_${uuid()}`,
    content: texts.map(text => ({ type: 'input_text', text })),
    ...(kinds ? { internal_chat_message_metadata_passthrough: { content_item_kinds: kinds } } : {}), ...extra,
  },
});

function setup({ branch = 'feat/thing' } = {}) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'devkit-requests-')));
  const repo = path.join(dir, 'repo');
  fs.mkdirSync(repo);
  const { env: base, cleanup } = isolatedGitEnv();
  after(() => { cleanup(); fs.rmSync(dir, { recursive: true, force: true }); });
  for (const name of ['CLAUDE_CODE_SESSION_ID', 'CODEX_THREAD_ID', 'CODEX_HOME', 'CLAUDE_CONFIG_DIR']) delete base[name];
  const env = { ...base, HOME: dir, CLAUDE_CONFIG_DIR: path.join(dir, 'claude'), CODEX_HOME: path.join(dir, 'codex'), TZ: 'America/New_York' };
  const git = (...args) => execFileSync('git', ['-C', repo, ...args], { env, encoding: 'utf8' });
  git('init', '-q', '-b', branch);
  git('-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '--allow-empty', '-m', 'one');
  const logs = path.join(repo, '.git', 'devkit', 'requests');
  const jsonl = records => records.map(r => (typeof r === 'string' ? r : JSON.stringify(r))).join('\n') + '\n';
  return {
    dir, repo, env, git, logs,
    claude(records, id = CHAT, project = '-some-project') {
      const file = path.join(env.CLAUDE_CONFIG_DIR, 'projects', project, `${id}.jsonl`);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, jsonl(records));
      return file;
    },
    codex(records, { id = THREAD, source = 'vscode', folder = 'sessions/2026/01/05' } = {}) {
      const file = path.join(env.CODEX_HOME, folder, `rollout-2026-01-05T15-00-00-${id}.jsonl`);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, jsonl([{ type: 'session_meta', timestamp: at(0), payload: { id, source } }, ...records]));
      return file;
    },
    log(name, body) {
      fs.mkdirSync(logs, { recursive: true });
      fs.writeFileSync(path.join(logs, `${name}.md`), body);
      return path.join(logs, `${name}.md`);
    },
    run(args = [], { chat = CHAT, thread, cwd = repo, extra = {} } = {}) {
      const e = { ...env, ...extra };
      if (chat) e.CLAUDE_CODE_SESSION_ID = chat;
      if (thread) e.CODEX_THREAD_ID = thread;
      const r = spawnSync(process.execPath, [SCRIPT, ...args], { cwd, env: e, encoding: 'utf8' });
      return { code: r.status, out: r.stdout, err: r.stderr };
    },
  };
}

const header = ({ status = 'ACTIVE', branch = 'feat/thing', pr = '', chats = [`claude-${CHAT} since ${START}`] } = {}) =>
  `# Requests: thing\n\nstatus: ${status}\nbranch: ${branch}\n${pr && `pr: ${pr}\n`}${chats.map(c => `chat: ${c}\n`).join('')}\n`;
const TABLE = '| ID | Asked | Your words | Status | Priority | Needed | Where it went | Msg |\n|---|---|---|---|---|---|---|---|\n';
const idOf = (out, words) => {
  const block = out.split(/\n(?=m-[0-9a-f]{8} )/).find(b => b.includes(words));
  assert.ok(block, `no message holding ${JSON.stringify(words)} in:\n${out}`);
  return block.match(/m-[0-9a-f]{8}/)[0];
};

test('prints each message the log does not hold, with an id, a local time and who sent it', () => {
  const f = setup();
  f.claude([said(1, 'make the header blue'), said(2, [{ type: 'text', text: 'and the footer red' }])]);
  f.log('thing', header() + TABLE);
  const r = f.run();
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /^m-[0-9a-f]{8} · 2026-01-05T15:01:00-05:00 · user\nmake the header blue$/m);
  assert.match(r.out, /and the footer red/);
  assert.match(r.out, /^2 not in the log$/m);
});

test('a message whose id is anywhere in the log is accounted for, and running again changes nothing', () => {
  const f = setup();
  f.claude([said(1, 'make the header blue'), said(2, 'thanks'), said(3, 'and the footer red')]);
  const file = f.log('thing', header() + TABLE);
  const first = f.run();
  assert.equal(f.run().out, first.out, 'reading twice gives the same answer');
  const [blue, thanks, red] = ['make the header blue', 'thanks', 'and the footer red'].map(w => idOf(first.out, w));
  fs.appendFileSync(file, `| REQ-1 | 15:01 | make the header blue | open | guess | this PR | — | ${blue} |\n\nNot requests: ${thanks}\n`);
  const second = f.run();
  assert.doesNotMatch(second.out, /· user\n(make the header blue|thanks)/);
  assert.match(second.out, /footer red/);
  fs.appendFileSync(file, `| REQ-2 | 15:03 | and the footer red | open | guess | this PR | — | ${red} |\n`);
  const third = f.run();
  assert.match(third.out, /^all 3 messages are in the log \(from 2026-01-05T15:00:00-05:00\)$/m);
  assert.doesNotMatch(third.out, /· user/);
});

test('messages before the time the work began are left out', () => {
  const f = setup();
  f.claude([said(-10, 'an older topic'), said(0, 'the message that asked for this work')]);
  f.log('thing', header() + TABLE);
  const { out } = f.run();
  assert.doesNotMatch(out, /older topic/);
  assert.match(out, /the message that asked for this work/, 'the founding message itself is a request');
});

test('a message sent while the agent was working is caught, with the quick reply it got', () => {
  const f = setup();
  const mid = queued(2, 'also sort the list', { source_uuid: uuid(), origin: { kind: 'human' } });
  const other = queued(3, [{ type: 'text', text: 'and add a filter' }]);
  const reply = (minute, text, extra, link = {}) => ({
    type: 'attachment', uuid: uuid(), timestamp: at(minute), ...link,
    attachment: { type: 'hook_additional_context', content: ['The user sent a message while you were working.', `The user has read this reply of yours: "${text}"`, 'Treat the reply as said. HOOK-NOTE'], ...extra },
  });
  f.claude([mid, reply(2.1, 'I will sort it before the PR.', { answersRow: mid.attachment.source_uuid }),
    other, reply(3.1, 'The filter comes after.', {}, { parentUuid: other.uuid })]);
  f.log('thing', header() + TABLE);
  const { out } = f.run();
  assert.match(out, /also sort the list\n {2}quick reply: I will sort it before the PR\.$/m);
  assert.match(out, /and add a filter\n {2}quick reply: The filter comes after\.$/m);
  assert.doesNotMatch(out, /HOOK-NOTE/);
  assert.match(out, /^2 not in the log$/m, 'a quick reply is not a message of its own');
});

test('what the harness wrote is not a request', () => {
  const f = setup();
  f.claude([
    said(1, 'the real one'),
    said(2, [{ type: 'tool_result', tool_use_id: 't', content: 'TOOL-OUTPUT' }]),
    said(3, 'SKILL-BODY', { isMeta: true }),
    said(4, 'SUBAGENT-PROMPT', { isSidechain: true }),
    said(5, 'This session is being continued. COMPACTION', { isCompactSummary: true }),
    said(6, 'TASK-NOTE', { origin: { kind: 'task-notification' }, promptSource: 'system' }),
    said(7, '<system-reminder>\nREMINDER-ONLY\n</system-reminder>'),
    said(8, '[Request interrupted by user]'),
    said(9, '<local-command-stdout>LOCAL-OUTPUT</local-command-stdout>'),
    said(10, '<command-name>/model</command-name>\n<command-message>model</command-message>\n<command-args></command-args>'),
    said(11, '<ci-monitor-event>CI-EVENT</ci-monitor-event>'),
    queued(12, 'QUEUED-NOTE', { commandMode: 'task-notification' }),
    queued(13, '<agent-message from="a1">\n[Subagent hand-back] HAND-BACK</agent-message>', { origin: { kind: 'peer' }, isMeta: true }),
    queued(14, '<system-reminder>QUEUED-REMINDER</system-reminder>', { origin: { kind: 'human' } }),
    said(15, 'Delegated task node:delegated-task:command%3A1 (Review) in child thread x: DELEGATE-NOTE'),
    said(15, 'Update on pull request #7 (https://example.com/7), which T3 Code is watching for you:\n- CHECKS-NOTE'),
    said(15, 'Background command completed (exit 0): COMMAND-NOTE'),
    said(16, 'Another Claude session sent a message:\n<agent-message from="a1">\n[Subagent hand-back] LATER-HAND-BACK</agent-message>', { origin: { kind: 'peer' }, isMeta: true }),
    said(17, '<side-sessions-event>SIDE-EVENT</side-sessions-event>'),
  ]);
  f.log('thing', header() + TABLE);
  const { out } = f.run();
  assert.match(out, /the real one/);
  assert.match(out, /^1 not in the log$/m);
  assert.doesNotMatch(out, /[A-Z]{2,}-[A-Z]{2,}|COMPACTION/);
});

test("a reminder in front of the user's words is cut, not the words", () => {
  const f = setup();
  f.claude([said(1, '<system-reminder>\nREMINDER\n</system-reminder>\n\nfix the menu')]);
  f.log('thing', header() + TABLE);
  const { out } = f.run();
  assert.match(out, /· user\nfix the menu$/m);
  assert.doesNotMatch(out, /REMINDER/);
});

test('a typed skill command is a request, with or without arguments; a command of the app only with words after it', () => {
  const f = setup();
  f.claude([
    said(1, '<command-message>plan-feature</command-message>\n<command-name>/plan-feature</command-name>\n<command-args>a dashboard for exports</command-args>'),
    said(2, '<command-message>pr-review</command-message>\n<command-name>/pr-review</command-name>'),
    said(3, '<command-name>/compact</command-name>\n<command-message>compact</command-message>\n<command-args></command-args>'),
    said(3, '<command-name>/model</command-name>\n<command-message>model</command-message>\n<command-args>SETTING</command-args>'),
    said(4, '<command-name>/compact</command-name>\n<command-message>compact</command-message>\n<command-args>then add the export</command-args>'),
  ]);
  f.log('thing', header() + TABLE);
  const { out } = f.run();
  assert.match(out, /· user\n\/plan-feature a dashboard for exports$/m);
  assert.match(out, /· user\n\/pr-review$/m);
  assert.match(out, /· user\n\/compact then add the export$/m);
  assert.doesNotMatch(out, /SETTING/, 'one word after an app command is its setting');
  assert.match(out, /^3 not in the log$/m);
});

test('an answer picked or typed in a question dialog is caught, with its question', () => {
  const f = setup();
  const answers = (minute, map) => said(minute, [{ type: 'tool_result', tool_use_id: 't', content: 'The user answered' }], {
    toolUseResult: { questions: Object.keys(map).map(question => ({ question, options: [] })), answers: map },
  });
  f.claude([
    answers(1, { 'What must this PR hold?': 'All of it tonight, and the export too', 'Which color?': ['Blue', 'Green'] }),
    said(1, [{ type: 'tool_result', tool_use_id: 't', content: 'The user answered' }], {
      toolUseResult: { questions: [], answers: { 'Ship it?': 'Yes' }, annotations: { 'Ship it?': { preview: 'PREVIEW', notes: 'and add an export' } } },
    }),
    said(1, [{ type: 'tool_result', tool_use_id: 't', content: 'none' }], { toolUseResult: { answers: null, annotations: null } }),
    said(1, [{ type: 'tool_result', tool_use_id: 't', content: 'one' }], { toolUseResult: { answers: { 'Now?': 'Later' }, annotations: null } }),
    answers(2, { 'Skipped?': '[User did not answer this question — they sent a message instead. Treat that message as their response; do not re-ask.]' }),
  ]);
  f.log('thing', header() + TABLE);
  const { out } = f.run();
  assert.match(out, /· user, answering a question\nWhat must this PR hold\?\n→ All of it tonight, and the export too\nWhich color\?\n→ Blue, Green$/m);
  assert.match(out, /Ship it\?\n→ Yes\n {2}note: and add an export$/m, 'what they typed beside the option they picked');
  assert.match(out, /Now\?\n→ Later$/m);
  assert.doesNotMatch(out, /PREVIEW/);
  assert.match(out, /^3 not in the log$/m);
});

test('what the user typed while refusing a tool call is caught, and a plain refusal is not', () => {
  const f = setup();
  const refuse = (minute, content) => said(minute, [{ type: 'tool_result', is_error: true, tool_use_id: 't', content }], { toolUseResult: 'x' });
  f.claude([
    refuse(1, "The user doesn't want to proceed with this tool use. To tell you how to proceed, the user said:\nkeep it a mock-up"),
    refuse(2, "The user doesn't want to proceed with this tool use. The tool use was rejected."),
    said(3, [{ type: 'tool_result', tool_use_id: 't', content: 'a file that quotes: To tell you how to proceed, the user said:\nQUOTED' }]),
    refuse(4, "AssertionError: expected The user doesn't want to proceed with this tool use. To tell you how to proceed, the user said:\nQUOTED-IN-AN-ERROR"),
  ]);
  f.log('thing', header() + TABLE);
  const { out } = f.run();
  assert.match(out, /· user, refusing a tool call\nkeep it a mock-up$/m);
  assert.match(out, /^1 not in the log$/m);
});

test('a message from another agent is labelled, and one of unknown origin is shown rather than dropped', () => {
  const f = setup();
  f.claude([
    said(1, '[T3 Code: the agent in T3 thread "Lead" sent this message, not the user.]\n\nadd a retry'),
    queued(2, '<cross-session-message from="local_1">rename the flag</cross-session-message>', { origin: { kind: 'peer' }, isMeta: true }),
    said(2, 'Another Claude session sent a message:\n<agent-message from="a1">merge it now</agent-message>'),
    said(3, 'from somewhere new', { origin: { kind: 'carrier-pigeon' }, isMeta: true }),
  ]);
  f.log('thing', header() + TABLE);
  const { out } = f.run();
  assert.match(out, /· another agent\n.*\n*.*add a retry/);
  assert.match(out, /· another agent\n<cross-session-message[^\n]*rename the flag/);
  assert.match(out, /· another agent\n<agent-message[^\n]*merge it now/, "a peer's words are never the user's, with no origin to say so");
  assert.match(out, /· unclassified \(carrier-pigeon\)\nfrom somewhere new$/m);
});

test("a person's message that reads like a notice from the app is kept, words after a notice included", () => {
  const f = setup();
  f.claude([
    said(1, 'Update on pull request #42: please fix the contents table'),
    said(2, 'Background command completed (exit 1): why did this fail?', { origin: { kind: 'human' } }),
    said(3, '<task-notification>\nNOTICE\n</task-notification>\nwhat is this about?'),
  ]);
  f.log('thing', header() + TABLE);
  const { out } = f.run();
  assert.match(out, /fix the contents table/);
  assert.match(out, /why did this fail/);
  assert.match(out, /· user\nwhat is this about\?$/m);
  assert.doesNotMatch(out, /NOTICE/);
});

test('a message that was queued and never reached the agent is shown, and one that did is not shown twice', () => {
  const f = setup();
  f.claude([
    enqueued(1, 'also sort the list'), queued(2, 'also sort the list', { origin: { kind: 'human' } }),
    enqueued(3, 'the first half of what I wanted to say to you here'), enqueued(3, 'the second half of what I wanted to say to you here'),
    said(4, 'the first half of what I wanted to say to you here\nthe second half of what I wanted to say to you here'),
    enqueued(5, '/plan-feature a dashboard'), said(6, '<command-message>plan-feature</command-message>\n<command-name>/plan-feature</command-name>\n<command-args>a dashboard</command-args>'),
    enqueued(7, '/compact'), said(8, '<command-name>/compact</command-name>\n<command-message>compact</command-message>\n<command-args></command-args>'),
    enqueued(9, '<task-notification>TASK-NOTE</task-notification>'),
    enqueued(10, '<cross-session-message from="x">PEER-NOTE</cross-session-message>'),
    enqueued(11, 'and write the prompt properly'),
  ]);
  f.log('thing', header() + TABLE);
  const { out } = f.run();
  assert.match(out, /· user, queued; nothing shows the agent got it\nand write the prompt properly$/m);
  assert.equal(out.match(/sort the list/g).length, 1);
  assert.match(out, /^4 not in the log$/m);
  assert.doesNotMatch(out, /[A-Z]{2,}-[A-Z]{2,}/);
});

test('each queued message needs a delivery of its own, of all its words', () => {
  const f = setup();
  const long = 'please look at the export again and '.repeat(8);
  f.claude([
    said(1, 'keep going'), enqueued(2, 'keep going'),
    enqueued(3, 'sort the list by name'), said(4, 'sort the list by name'), enqueued(5, 'sort the list by name'),
    enqueued(6, `${long}keep the date`), said(7, `${long}drop the date`),
    enqueued(8, 'yes'), enqueued(8, 'and no tests'), said(9, 'yes\nand no tests'),
    enqueued(10, 'no'), said(11, 'no idea what that was'),
  ]);
  f.log('thing', header() + TABLE);
  const { out } = f.run();
  assert.deepEqual(lostIn(out).map(l => l.slice(-21)), ['keep going', 'sort the list by name', 'again and keep the date', 'no'].map(l => l.slice(-21)));

  // Everything arrived: two messages as one, then the first one's words again by themselves.
  const g = setup();
  g.claude([enqueued(1, 'yes'), enqueued(1, 'and no tests'), said(2, 'yes\nand no tests'), enqueued(3, 'yes'), said(4, 'yes')]);
  g.log('thing', header() + TABLE);
  assert.deepEqual(lostIn(g.run().out), []);

  const h = setup();
  h.claude([
    // Nothing arrived as "please\ndeploy": the lines around another message are not one message.
    enqueued(1, 'please\ndeploy'), enqueued(2, 'do not'), said(3, 'please\ndo not\ndeploy'),
    enqueued(4, 'yes\nand no tests'), enqueued(5, 'yes'), said(6, 'yes\nand no tests\nyes'),
    enqueued(7, 'ok\nand no docs'), enqueued(7, 'ok'), enqueued(7, 'add a filter'), said(8, 'ok\nand no docs'), said(8, 'ok\nadd a filter'),
  ]);
  h.log('thing', header() + TABLE);
  assert.deepEqual(lostIn(h.run().out), ['please']);
});

const lostIn = out => out.split(/\n(?=m-[0-9a-f]{8} )/).filter(b => b.includes('nothing shows the agent got it')).map(b => b.trim().split('\n')[1]);

test('only a message that reached the agent after it was queued counts as its delivery', () => {
  const f = setup();
  f.claude([
    enqueued(1, 'add the export'),
    said(2, 'This session is being continued from a previous conversation.\nadd the export\nmore', { isCompactSummary: true }),
    said(3, 'add the export', { isSidechain: true }), said(4, 'add the export', { isMeta: true }),
    queued(5, '<agent-message from="a1">\nadd the export\n</agent-message>', { origin: { kind: 'peer' } }),
    said(6, 'go'), { ...enqueued(6, 'go'), timestamp: new Date(Date.parse(at(6)) + 1000).toISOString() },
    // The delivery is recorded after the queue entry, but its own clock can read a little earlier.
    { ...enqueued(7, 'and a filter'), timestamp: new Date(Date.parse(at(7)) + 11).toISOString() }, said(7, 'and a filter'),
    enqueued(8, 'look at the list please'), said(9, 'look at <pasted_content id="1">the list</pasted_content> please'),
    enqueued(10, 'then this\nROW ONE'), said(11, 'then this\n<pasted_content id="2">\nROW ONE\n</pasted_content>'),
  ]);
  f.log('thing', header() + TABLE);
  assert.deepEqual(lostIn(f.run().out), ['add the export', 'go']);

  // An old message written into the record again is not the delivery of what was queued since.
  const g = setup();
  const old = said(2, 'go');
  g.claude([old, enqueued(10, 'go'), { ...enqueued(2, 'go'), timestamp: new Date(Date.parse(at(2)) + 600).toISOString() }, old]);
  g.log('thing', header() + TABLE);
  assert.deepEqual(lostIn(g.run().out), ['go', 'go']);
});

test('a chat with several record files is matched by time between them, and a line both hold counts once', () => {
  const f = setup();
  // Read first, but written later: the earlier "go" is not the delivery of the later one.
  f.claude([enqueued(10, 'go')], CHAT, '-a');
  f.claude([said(2, 'go')], CHAT, '-b');
  f.log('thing', header() + TABLE);
  assert.deepEqual(lostIn(f.run().out), ['go']);

  const g = setup();
  g.claude([said(5, 'ship the export')], CHAT, '-a');
  g.claude([enqueued(4, 'ship the export')], CHAT, '-b');
  g.log('thing', header() + TABLE);
  assert.deepEqual(lostIn(g.run().out), [], 'delivered in the file that is read first');

  // The second file repeats the first and goes on: one "yes" was delivered, the other was not.
  const h = setup();
  const start = [enqueued(1, 'yes'), said(2, 'yes'), enqueued(3, 'yes'), enqueued(4, 'add the export')];
  h.claude(start, CHAT, '-a');
  h.claude([...start, said(5, 'add the export')], CHAT, '-b');
  h.log('thing', header() + TABLE);
  assert.deepEqual(lostIn(h.run().out), ['yes']);

  // Two files at one time say nothing about which came first, so the request is shown.
  const i = setup();
  const shared = said(2, 'start here');
  i.claude([said(2, 'go'), shared], CHAT, '-a');
  i.claude([shared, enqueued(2, 'go')], CHAT, '-b');
  i.log('thing', header() + TABLE);
  assert.deepEqual(lostIn(i.run().out), ['go']);
});

test('only the setting of an app command is dropped, never words that could ask for something', () => {
  const command = (name, args) => `<command-name>/${name}</command-name>\n<command-message>${name}</command-message>\n<command-args>${args}</command-args>`;
  const f = setup();
  f.claude([
    said(1, command('model', 'SETTING')), said(2, command('effort', 'high')),
    said(3, command('compact', '保留所有测试要求')), said(4, command('compact', 'briefly')), said(5, command('model', 'opus then add the export')),
    // A queued app command that asks for nothing is not lost either.
    enqueued(6, command('model', 'SETTING')),
    said(7, command('fast', '先把导出功能加上')), said(8, command('model', 'opus[1m]')),
  ]);
  f.log('thing', header() + TABLE);
  const { out } = f.run();
  assert.match(out, /· user\n\/compact 保留所有测试要求$/m);
  assert.match(out, /· user\n\/compact briefly$/m);
  assert.match(out, /· user\n\/model opus then add the export$/m);
  assert.match(out, /· user\n\/fast 先把导出功能加上$/m);
  assert.doesNotMatch(out, /SETTING|high|1m/);
  assert.match(out, /^4 not in the log$/m);
});

test('an app command the harness injected is not the delivery of what the user queued', () => {
  const block = '<command-name>/compact</command-name>\n<command-message>compact</command-message>\n<command-args>keep the rules\nfix the export</command-args>';
  const f = setup();
  f.claude([
    enqueued(1, 'fix the export'), said(2, block, { isMeta: true }), queued(3, block, { commandMode: 'task-notification' }),
    said(4, block, { isMeta: true, origin: { kind: 'carrier-pigeon' } }), queued(5, block, { isMeta: true, origin: { kind: 'carrier-pigeon' } }),
    said(6, '[MESSAGE FROM NON-USER SOURCE - NOT USER INPUT]\n<system-reminder>\nfix the export\n</system-reminder>\n\nREMINDED', { origin: { kind: 'carrier-pigeon' } }),
  ]);
  f.log('thing', header() + TABLE);
  assert.deepEqual(lostIn(f.run().out), ['fix the export']);

  // The app's own prompt arrives that way too, as a whole.
  const g = setup();
  const prompt = '<system-reminder>\nREMINDER-TEXT\n</system-reminder>\n\ncarry on please';
  g.claude([enqueued(1, prompt), enqueued(1, 'carry on please'), said(2, `[MESSAGE FROM NON-USER SOURCE - NOT USER INPUT]\n${prompt}`, { isMeta: true, origin: { kind: 'carrier-pigeon' } })]);
  g.log('thing', header() + TABLE);
  assert.deepEqual(lostIn(g.run().out), ['carry on please'], "the user's own words are not the app's prompt");
});

test("a prompt of the app and the user's own words are matched apart, whichever came first", () => {
  const prompt = '<system-reminder>\nREMINDER-TEXT\n</system-reminder>\n\ncarry on please';
  const own = minute => said(minute, 'carry on please');
  const injected = minute => said(minute, `[MESSAGE FROM NON-USER SOURCE - NOT USER INPUT]\n${prompt}`, { isMeta: true, origin: { kind: 'carrier-pigeon' } });
  const queues = [[enqueued(1, prompt), enqueued(2, 'carry on please')], [enqueued(1, 'carry on please'), enqueued(2, prompt)]];
  for (const queue of queues) {
    for (const arrivals of [[own(3), injected(4)], [injected(3), own(4)]]) {
      const f = setup();
      f.claude([...queue, ...arrivals]);
      f.log('thing', header() + TABLE);
      assert.deepEqual(lostIn(f.run().out), []);
    }
  }
});

test('a message that stands alone between others already found is taken there, not inside a longer one', () => {
  const f = setup();
  f.claude([
    enqueued(1, 'yes\nand no docs'), enqueued(2, 'yes'), enqueued(3, 'add a filter'),
    said(4, 'yes\nadd a filter\nyes\nand no docs'),
  ]);
  f.log('thing', header() + TABLE);
  assert.deepEqual(lostIn(f.run().out), []);
});

test("a short message is not cut out of a longer one's delivery when it arrived on its own", () => {
  const f = setup();
  f.claude([
    enqueued(1, 'yes\nand no docs'), enqueued(2, 'add a filter'), enqueued(3, 'yes'),
    said(4, 'yes\nand no docs'), said(5, 'add a filter\nyes'),
  ]);
  f.log('thing', header() + TABLE);
  assert.deepEqual(lostIn(f.run().out), []);
});

test('messages queued in one moment and lost are shown in the order they were queued', () => {
  const f = setup();
  f.claude([enqueued(1, 'the longer of the two'), enqueued(1, 'short')]);
  f.log('thing', header() + TABLE);
  assert.deepEqual(lostIn(f.run().out), ['the longer of the two', 'short']);
});

test('the same words queued twice in one moment are two messages, each with an id that stays', () => {
  const f = setup();
  f.claude([enqueued(1, 'yes'), enqueued(1, 'yes'), enqueued(1, 'yes 1')]);
  const file = f.log('thing', header() + TABLE);
  const first = f.run().out;
  assert.deepEqual(lostIn(first), ['yes', 'yes', 'yes 1']);
  const ids = [...first.matchAll(/^m-[0-9a-f]{8}/gm)].map(m => m[0]);
  assert.equal(new Set(ids).size, 3);
  fs.appendFileSync(file, `\nNot requests: ${ids[0]}\n`);
  assert.deepEqual([...f.run().out.matchAll(/^m-[0-9a-f]{8}/gm)].map(m => m[0]), ids.slice(1));
});

test("a folder of logs that is another user's is not read, and it says so", () => {
  const f = setup();
  f.claude([said(1, 'make the header blue')]);
  f.log('thing', header() + TABLE + '| REQ-1 | x | NOT-YOURS | open | normal (you) | this PR (you) | — | — |\n');
  const r = f.run([], { extra: { NODE_OPTIONS: "--import=data:text/javascript,process.getuid=()=>4294967" } });
  assert.doesNotMatch(r.out, /NOT-YOURS/);
  assert.match(r.err, /requests is not a folder of yours/);
  assert.equal(r.code, 2);
});

const quickReply = (minute, text, extra = {}) => ({
  type: 'attachment', uuid: uuid(), timestamp: at(minute), parentUuid: uuid(),
  attachment: { type: 'hook_additional_context', content: [`The user has read this reply of yours: "${text}"`] }, ...extra,
});

test('a quick reply that matches no message is shown on its own, since it may hold a promise', () => {
  const f = setup();
  f.claude([said(1, 'make the header blue'), quickReply(2, 'I will add the export next.'), quickReply(3, 'And the filter.', { uuid: undefined })]);
  f.log('thing', header() + TABLE);
  const r = f.run();
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /· the app, in your voice\nquick reply: I will add the export next\.$/m);
  assert.match(r.out, /· the app, in your voice\nquick reply: And the filter\.$/m, 'one recorded without an id');
});

test('a queued message or a quick reply it cannot read is counted, never skipped', () => {
  const f = setup();
  const now = said(1, 'make the header blue');
  f.log('thing', header() + TABLE);
  for (const bad of [
    { ...enqueued(2, 'and the footer red'), timestamp: 'soon' },
    enqueued(2, [{ type: 'text', text: 'and the footer red' }]),
    quickReply(2, 'I will.', { timestamp: undefined }),
  ]) {
    f.claude([now, bad]);
    const r = f.run();
    assert.equal(r.code, 2, JSON.stringify(bad));
    assert.match(r.err, /1 line .* could not be read/);
  }
  f.claude([now, enqueued(2, undefined)]);
  assert.equal(f.run().code, 0, 'an entry with no text says nothing');
});

test('an image without words is still a message', () => {
  const f = setup();
  f.claude([said(1, [{ type: 'image', source: {} }])]);
  f.log('thing', header() + TABLE);
  assert.match(f.run().out, /· user\n\[image\]$/m);
});

test('a long message is cut in the list, and show prints it whole', () => {
  const f = setup();
  f.claude([said(1, `${'long words '.repeat(400)}THE-END`)]);
  f.log('thing', header() + TABLE);
  const { out } = f.run();
  assert.doesNotMatch(out, /THE-END/);
  const id = idOf(out, 'long words');
  assert.match(out, new RegExp(`devkit-requests show ${id}`));
  const shown = f.run(['show', id]);
  assert.equal(shown.code, 0, shown.err);
  assert.match(shown.out, /THE-END/);
  assert.equal(f.run(['show', 'm-00000000']).code, 2);
});

test('every chat the log names is read, each from its own start', () => {
  const f = setup();
  f.claude([said(1, 'asked in the first chat')], OTHER, '-another-project');
  f.claude([said(1, 'a different job in this chat'), said(30, 'carried on here')]);
  f.log('thing', header({ chats: [`claude-${OTHER} since ${START}`, `claude-${CHAT} since 2026-01-05T15:20:00-05:00`] }) + TABLE);
  const { out } = f.run();
  assert.match(out, /asked in the first chat/);
  assert.match(out, /carried on here/);
  assert.doesNotMatch(out, /a different job/);
});

test('the log is found by chat from any checkout, so a run on the wrong branch still reads it', () => {
  const f = setup();
  f.claude([said(1, 'make the header blue')]);
  f.log('thing', header({ branch: 'feat/elsewhere' }) + TABLE);
  const wt = path.join(f.dir, 'wt');
  f.git('worktree', 'add', '-q', '-b', 'fix/x', wt);
  for (const cwd of [f.repo, wt]) assert.match(f.run([], { cwd }).out, /make the header blue/);
});

test('two logs of one chat: a message in either is accounted for, a finished one included', () => {
  const f = setup();
  f.claude([said(1, 'first job'), said(2, 'second job'), said(3, 'third job')]);
  const file = f.log('two', header({ branch: 'feat/two' }) + TABLE);
  const { out } = f.run();
  f.log('one', header({ status: 'DONE', branch: 'feat/one' }) + TABLE + `| REQ-1 | x | first job | done | you | this PR | abc | ${idOf(out, 'first job')} |\n`);
  f.log('three', header({ branch: 'feat/three' }) + TABLE + `| REQ-1 | x | third job | open | you | this PR | — | ${idOf(out, 'third job')} |\n`);
  fs.appendFileSync(file, '\n');
  const after = f.run().out;
  assert.match(after, /· user\nsecond job/);
  assert.doesNotMatch(after, /· user\n(first|third) job/);
  assert.doesNotMatch(after, /one\.md/, 'a finished log is not listed again');
});

test('with no log, it says where one goes and shows recent messages with the line that starts it', () => {
  const f = setup();
  f.claude([said(1, 'make the header blue')]);
  f.log('else', header({ branch: 'feat/else', chats: [`claude-${OTHER} since ${START}`] }) + TABLE);
  const r = f.run();
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /no request log names this chat or the branch feat\/thing/);
  assert.ok(r.out.includes(f.logs), 'names the folder');
  assert.match(r.out, /else\.md \(branch feat\/else\)/, 'names the active logs that exist, so the wrong checkout shows');
  assert.match(r.out, /make the header blue/);
  assert.ok(r.out.includes(`chat: claude-${CHAT} since <time>`), r.out);
});

test("with this work's log found, the other active ones are named without their contents", () => {
  const f = setup();
  f.claude([said(1, 'make the header blue')]);
  f.log('thing', header() + TABLE);
  f.log('else', header({ branch: 'feat/else', pr: 'https://example.com/pull/9', chats: [`claude-${OTHER} since ${START}`] }) + TABLE + '| REQ-1 | x | NOT-THIS-ONE | open | normal (you) | this PR (you) | — | — |\n');
  f.log('old', header({ status: 'DONE', branch: 'feat/old' }) + TABLE);
  const r = f.run();
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /else\.md \(branch feat\/else, https:\/\/example\.com\/pull\/9\)/, 'a merge from this chat may be of that PR');
  assert.doesNotMatch(r.out, /NOT-THIS-ONE|old\.md/);
  assert.match(r.out, /^1 not in the log$/m);
});

test("a chat the log doesn't name is told to add itself, and nothing is called complete until it has", () => {
  const f = setup();
  f.claude([said(1, 'asked earlier')], OTHER);
  f.claude(Array.from({ length: 14 }, (_, i) => said(60 + i, `new words ${i}.`)));
  const file = f.log('thing', header({ chats: [`claude-${OTHER} since ${START}`] }) + TABLE);
  const first = f.run().out;
  assert.match(first, /asked earlier/, 'the earlier chat is still read');
  fs.appendFileSync(file, `\nNot requests: ${idOf(first, 'asked earlier')}\n`);
  const { out } = f.run();
  assert.match(out, /this chat is not in .*thing\.md/);
  assert.ok(out.includes(`chat: claude-${CHAT} since <time>`));
  assert.match(out, /new words 13\./);
  assert.doesNotMatch(out, /new words 3\./);
  assert.match(out, /4 earlier ones are not shown/);
  assert.doesNotMatch(out, /messages are in the log/, 'its own messages were not checked');
});

test('with both session ids set, a log that names one of them does not hide the other', () => {
  const f = setup();
  f.codex([codexSaid(1, ['asked in Codex'], ['user.text'])]);
  f.claude([said(2, 'asked in Claude Code')]);
  const file = f.log('thing', header({ chats: [`codex-${THREAD} since ${START}`] }) + TABLE);
  fs.appendFileSync(file, `\nNot requests: ${idOf(f.run([], { thread: THREAD }).out, 'asked in Codex')}\n`);
  const { out } = f.run([], { thread: THREAD });
  assert.match(out, /asked in Claude Code/);
  assert.doesNotMatch(out, /messages are in the log/);
});

test('Codex: the user, a question answered and another agent are told apart from what the app adds', () => {
  const f = setup();
  f.codex([
    codexSaid(1, ['APP-CONTEXT', 'make the header blue'], ['environments.environment_context', 'user.text']),
    codexSaid(2, ['HEARTBEAT'], ['user.heartbeat']),
    codexSaid(3, ['<send_user_message_question_reply>\n[{"question":"Which?","answer":"both"}]\n</send_user_message_question_reply>'], ['user.text']),
    codexSaid(4, ['[T3 Code: the agent in T3 thread "Lead" sent this message, not the user.]\n\nadd a retry'], ['user.text']),
    codexSaid(5, ['Delegated task node:delegated-task:command%3A1 (Review) in child thread x: NOTE-ONLY'], ['user.text']),
    codexSaid(5, ['Background command completed (exit 0): COMMAND-NOTE'], ['user.text']),
    codexSaid(5, ['Update on pull request #1 (https://example.com/1), which T3 Code is watching for you:\n- CHECKS-NOTE'], ['user.text']),
    codexSaid(6, ['something new'], ['shiny.new_kind']),
    codexSaid(7, ['AGENTS-FILE', 'SKILL-TEXT', 'TURN-NOTE', 'PLUGIN-NOTE', 'PAGE-TEXT'],
      ['agents_md.instructions', 'skills.selected_skill_instructions', 'generic.turn_aborted', 'plugins.recommendations', 'additional_content.browser_tabs']),
    { type: 'response_item', timestamp: at(8), payload: { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'ASSISTANT-TEXT' }] } },
  ]);
  f.log('thing', header({ chats: [`codex-${THREAD} since ${START}`] }) + TABLE);
  const r = f.run([], { chat: null, thread: THREAD });
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /· user\nmake the header blue$/m);
  assert.match(r.out, /· user, answering a question\nWhich\?\n→ both$/m);
  assert.match(r.out, /· another agent\n.*add a retry/s);
  assert.match(r.out, /· unclassified \(shiny\.new_kind\)\nsomething new$/m);
  assert.match(r.out, /^4 not in the log$/m);
  assert.doesNotMatch(r.out, /[A-Z]{2,}-[A-Z]{2,}|HEARTBEAT/);
});

test("Codex: a record without kinds is read by its wrappers, and an archived session is found", () => {
  const f = setup();
  f.codex([
    codexSaid(1, ['<environment_context>\nAPP-CONTEXT\n</environment_context>']),
    codexSaid(1, ['# AGENTS.md instructions for /x\n\nAGENTS-FILE']),
    codexSaid(2, ['make the header blue']),
  ], { folder: 'archived_sessions' });
  f.log('thing', header({ chats: [`codex-${THREAD} since ${START}`] }) + TABLE);
  const { out } = f.run([], { chat: null, thread: THREAD });
  assert.match(out, /make the header blue/);
  assert.match(out, /^1 not in the log$/m);
});

test('it never reports a clean log it could not check', () => {
  const f = setup();
  f.log('thing', header() + TABLE);
  const gone = f.run();
  assert.equal(gone.code, 2);
  assert.match(gone.err, /no record found for claude-1111.*check the conversation by hand/s);
  assert.doesNotMatch(gone.out, /all \d+ messages/);

  f.claude([{ type: 'assistant', uuid: uuid(), timestamp: at(1), message: { content: 'x' } }]);
  const changed = f.run();
  assert.equal(changed.code, 2, 'a record with no message in it means the format moved');
  assert.match(changed.err, /no message was recognised.*check the conversation by hand/s);

  const none = f.run([], { chat: null });
  assert.equal(none.code, 2);
  assert.match(none.err, /neither CLAUDE_CODE_SESSION_ID nor CODEX_THREAD_ID/);
});

test('a start later than every message is an error, not a clean log', () => {
  const f = setup();
  f.claude([said(1, 'make the header blue')]);
  f.log('thing', header({ chats: [`claude-${CHAT} since 2026-01-05T20:00:00-05:00`] }) + TABLE);
  const r = f.run();
  assert.equal(r.code, 2);
  assert.match(r.err, /no message .*since 2026-01-05T20:00:00-05:00.*its last one is from 2026-01-05T15:01:00-05:00/s);
  assert.doesNotMatch(r.out, /messages are in the log/);
});

test('a record or a folder that cannot be opened is an error with exit 2, never an empty log', { skip: process.getuid?.() === 0 }, () => {
  const f = setup();
  const record = f.claude([said(1, 'make the header blue')]);
  f.log('thing', header() + TABLE);
  fs.chmodSync(record, 0);
  const unread = f.run();
  fs.chmodSync(record, 0o600);
  assert.equal(unread.code, 2);
  assert.match(unread.err, /cannot read .*jsonl.*check the conversation by hand/s);
  assert.doesNotMatch(unread.err, /\n {4}at /, 'no stack');
  fs.chmodSync(f.logs, 0);
  const folder = f.run();
  fs.chmodSync(f.logs, 0o700);
  assert.equal(folder.code, 2);
  assert.match(folder.err, /cannot read .*requests/);
});

test('one record written with other spacing is still read', () => {
  const f = setup();
  const spaced = JSON.stringify(said(2, 'and the footer red')).replaceAll('":', '": ');
  f.claude([said(1, 'make the header blue'), spaced]);
  f.log('thing', header() + TABLE);
  assert.match(f.run().out, /and the footer red/);
});

test('all of a long output arrives through a pipe that is read slowly', () => {
  const f = setup();
  f.claude([...Array.from({ length: 200 }, (_, i) => said(1 + i / 100, `${'word '.repeat(280)}${i}.`)), said(9, `${'long '.repeat(60_000)}THE-END`)]);
  f.log('thing', header() + TABLE);
  const slowly = args => execFileSync('sh', ['-c', '"$0" "$@" | { sleep 1; cat; }', process.execPath, SCRIPT, ...args],
    { cwd: f.repo, env: { ...f.env, CLAUDE_CODE_SESSION_ID: CHAT }, encoding: 'utf8', maxBuffer: 1 << 26 });
  const out = slowly([]);
  assert.ok(out.length > 1 << 17, `${out.length} characters`);
  assert.match(out, /^201 not in the log$/m);
  assert.match(slowly(['show', idOf(out, 'long long')]), /THE-END/);
});

test('a line that does not parse is counted, except a last line still being written', () => {
  const f = setup();
  const record = f.claude([said(1, 'make the header blue'), '{"type":"user","broken', said(2, 'the last whole one')]);
  fs.appendFileSync(record, '{"type":"user","half');
  f.log('thing', header() + TABLE);
  const r = f.run();
  assert.match(r.out, /the last whole one/);
  assert.match(r.err, /1 line .* could not be read/);
  assert.equal(r.code, 2, 'an unread line may be a request');
});

test("a chat line it cannot read is an error in this work's log, and never stops the check of another's", () => {
  const f = setup();
  f.claude([said(1, 'make the header blue')]);
  for (const bad of [`claude-${CHAT}`, `claude-${CHAT} since yesterday`, `claude-../../x since ${START}`, `gemini-1 since ${START}`]) {
    f.log('thing', header({ chats: [bad] }) + TABLE);
    const r = f.run();
    assert.equal(r.code, 2, bad);
    assert.match(r.err, /thing\.md: cannot read the line "chat: /);
    assert.doesNotMatch(r.out, /messages are in the log/);
  }
  f.log('thing', header() + TABLE);
  f.log('theirs', header({ branch: 'feat/theirs', chats: ['gemini-1 since then'] }) + 'no table\n');
  f.log('old', header({ status: 'DONE', branch: 'feat/old', chats: ['gemini-1 since then'] }));
  const r = f.run();
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /^1 not in the log$/m);
});

const ROWS = `| REQ-1 | 15:01 | make the header blue | done (abc1234) | high (you) | this PR (you) | U1.1 | m-aaaaaaaa |
| REQ-2 | 15:02, 15:40 | sort by name \\| date | open | high (you) | this PR (guess) | — | m-bbbbbbbb |
| REQ-3 | 15:03 | export to CSV | doing | normal (guess) | must do by Friday (you) | — | m-cccccccc |
| REQ-4 | 15:04 | dark mode | open | low (guess) | can wait (you) | — | m-dddddddd |
| REQ-5 | 15:05 | rename it | replaced by REQ-2 | normal (you) | this PR (you) | — | m-eeeeeeee |
| REQ-6 | 15:06 | a tour | later (issue 12) | low (you) | can wait (you) | issue 12 | m-ffffffff |
| REQ-7 | 15:07 | no level yet | open | normal (guess) | — | — | m-abababab |
| REQ-8 | 15:08 | dropped one | dropped (you) | normal (you) | this PR (you) | — | m-cdcdcdcd |
`;

test('every check ends with what is still open, by level: after a compaction that is the work left', () => {
  const f = setup();
  f.claude([said(1, 'make the header blue')]);
  const file = f.log('thing', header({ pr: 'https://example.com/pull/7' }) + TABLE + ROWS);
  fs.appendFileSync(file, `\nNot requests: ${idOf(f.run().out, 'make the header blue')}\n`);
  const r = f.run();
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /thing\.md \(branch feat\/thing, https:\/\/example\.com\/pull\/7\)$/m);
  const part = name => r.out.split(/\n(?=[a-z])/).find(p => p.startsWith(name)) ?? '';
  assert.match(part('this PR: 1'), /REQ-2 · open · this PR \(guess\) · sort by name \| date/);
  assert.match(part('must do: 1'), /REQ-3 · doing · must do by Friday \(you\) · export to CSV/);
  assert.match(part('can wait: 1'), /REQ-4 · open · can wait \(you\) · dark mode/);
  assert.match(part('no level: 1'), /REQ-7 · open · no level yet/);
  assert.doesNotMatch(r.out, /REQ-[1568] /);
  assert.match(r.out, /all 1 message/);
});

test('a log can be named: its own chats are checked from any branch and by any session', () => {
  const f = setup({ branch: 'main' });
  f.claude([said(1, 'asked during the review')], OTHER);
  f.claude([said(2, 'merge it')]);
  const file = f.log('thing', header({ chats: [`claude-${OTHER} since ${START}`] }) + TABLE + ROWS);
  f.log('two', header({ branch: 'feat/two', pr: 'https://example.com/pull/8' }) + TABLE + '| REQ-1 | x | NOT-THIS-ONE | open | normal (you) | this PR (you) | — | — |\n');
  const lost = f.run().out;
  assert.match(lost, /two\.md \(branch feat\/two, https:\/\/example\.com\/pull\/8\)/, 'from main it names the logs there are');
  for (const name of [file, 'thing.md']) {
    const r = f.run([name]);
    assert.equal(r.code, 0, r.err);
    assert.match(r.out, /asked during the review/);
    assert.match(r.out, /REQ-2 · open/);
    assert.doesNotMatch(r.out, /NOT-THIS-ONE|merge it/);
    assert.ok(r.out.includes(`chat: claude-${CHAT} since <time>`), 'the session is told how to add itself');
  }
  const bare = f.run([file], { chat: null });
  assert.equal(bare.code, 0, 'the log says which chats to read');
  assert.match(bare.out, /no session id/i, 'and this one, which may hold requests too, was not');
  fs.appendFileSync(file, `\nNot requests: ${idOf(bare.out, 'asked during the review')}\n`);
  for (const chat of [CHAT, null]) {
    const last = f.run([file], { chat }).out.trim().split('\n').at(-1);
    assert.match(last, /^all 1 message of the chats it names is in the log/, 'complete only for those');
  }
});

test('with no session id it still shows what is open, and says the chat was not read', () => {
  const f = setup();
  f.log('thing', header({ chats: [] }) + TABLE + ROWS);
  const r = f.run([], { chat: null });
  assert.equal(r.code, 2);
  assert.match(r.err, /check the conversation by hand/);
  assert.match(r.out, /REQ-2 · open/);
});

test('a log whose table it cannot read is an error', () => {
  const f = setup();
  f.claude([said(1, 'make the header blue')]);
  f.log('thing', `${header()}| ID | Words |\n|---|---|\n| REQ-1 | x |\n`);
  const r = f.run();
  assert.equal(r.code, 2);
  assert.match(r.err, /thing\.md: .*Status and Needed/);
  assert.match(r.out, /make the header blue/, 'the messages are still shown');
});

test('where the harness blocks writes to .git, the log in the fallback folder is found', () => {
  const f = setup();
  f.claude([said(1, 'make the header blue')]);
  const fallbackOf = one => {
    const said1 = one.run().out;
    const folder = said1.match(/or in (\/\S+) when/)?.[1];
    assert.ok(folder, said1);
    return folder;
  };
  const fallback = fallbackOf(f);
  after(() => fs.rmSync(fallback, { recursive: true, force: true }));
  fs.mkdirSync(fallback, { recursive: true, mode: 0o700 });
  fs.writeFileSync(path.join(fallback, 'thing.md'), header() + TABLE + ROWS);
  const r = f.run();
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /REQ-2 · open/);
  assert.match(r.out, /^1 not in the log$/m);
});

test('it writes nothing, and an unknown command prints the usage', () => {
  const f = setup();
  f.claude([said(1, 'make the header blue')]);
  const file = f.log('thing', header() + TABLE);
  const before = fs.statSync(file).mtimeMs;
  f.run(); f.run(['thing.md']);
  assert.deepEqual(fs.readdirSync(f.logs), ['thing.md']);
  assert.equal(fs.statSync(file).mtimeMs, before);
  for (const args of [['close'], ['show'], ['show', 'x'], ['thing.md', 'more']]) {
    const bad = f.run(args);
    assert.equal(bad.code, 2, args.join(' '));
    assert.match(bad.err, /usage: devkit-requests/);
  }
  assert.equal(spawnSync(process.execPath, [SCRIPT], { cwd: f.dir, env: { ...f.env, CLAUDE_CODE_SESSION_ID: CHAT }, encoding: 'utf8' }).status, 2, 'outside a repository');
});
