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

const header = ({ status = 'ACTIVE', branch = 'feat/thing', chats = [`claude-${CHAT} since ${START}`] } = {}) =>
  `# Requests: thing\n\nstatus: ${status}\nbranch: ${branch}\n${chats.map(c => `chat: ${c}\n`).join('')}\n`;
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
  assert.doesNotMatch(second.out, /header blue|thanks/);
  assert.match(second.out, /footer red/);
  fs.appendFileSync(file, `| REQ-2 | 15:03 | and the footer red | open | guess | this PR | — | ${red} |\n`);
  const third = f.run();
  assert.match(third.out, /^all 3 messages are in the log$/m);
  assert.doesNotMatch(third.out, /footer red/);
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
    said(10, '<command-name>/model</command-name>\n<command-message>model</command-message>\n<command-args>MODEL-ARGS</command-args>'),
    said(11, '<ci-monitor-event>CI-EVENT</ci-monitor-event>'),
    queued(12, 'QUEUED-NOTE', { commandMode: 'task-notification' }),
    queued(13, '<agent-message from="a1">\n[Subagent hand-back] HAND-BACK</agent-message>', { origin: { kind: 'peer' }, isMeta: true }),
    queued(14, '<system-reminder>QUEUED-REMINDER</system-reminder>', { origin: { kind: 'human' } }),
    said(15, 'Delegated task finished. DELEGATE-NOTE'),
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

test("a typed skill command counts by its arguments, and without any it asks for nothing", () => {
  const f = setup();
  f.claude([
    said(1, '<command-message>plan-feature</command-message>\n<command-name>/plan-feature</command-name>\n<command-args>a dashboard for exports</command-args>'),
    said(2, '<command-message>pr-review</command-message>\n<command-name>/pr-review</command-name>'),
  ]);
  f.log('thing', header() + TABLE);
  const { out } = f.run();
  assert.match(out, /· user\n\/plan-feature a dashboard for exports$/m);
  assert.match(out, /^1 not in the log$/m);
});

test('an answer picked or typed in a question dialog is caught, with its question', () => {
  const f = setup();
  const answers = (minute, map) => said(minute, [{ type: 'tool_result', tool_use_id: 't', content: 'The user answered' }], {
    toolUseResult: { questions: Object.keys(map).map(question => ({ question, options: [] })), answers: map },
  });
  f.claude([
    answers(1, { 'What must this PR hold?': 'All of it tonight, and the export too', 'Which color?': ['Blue', 'Green'] }),
    answers(2, { 'Skipped?': '[User did not answer this question — they sent a message instead. Treat that message as their response; do not re-ask.]' }),
  ]);
  f.log('thing', header() + TABLE);
  const { out } = f.run();
  assert.match(out, /· user, answering a question\nWhat must this PR hold\?\n→ All of it tonight, and the export too\nWhich color\?\n→ Blue, Green$/m);
  assert.match(out, /^1 not in the log$/m);
});

test('what the user typed while refusing a tool call is caught, and a plain refusal is not', () => {
  const f = setup();
  const refuse = (minute, content) => said(minute, [{ type: 'tool_result', is_error: true, tool_use_id: 't', content }], { toolUseResult: 'x' });
  f.claude([
    refuse(1, "The user doesn't want to proceed with this tool use. To tell you how to proceed, the user said:\nkeep it a mock-up"),
    refuse(2, "The user doesn't want to proceed with this tool use. The tool use was rejected."),
    said(3, [{ type: 'tool_result', tool_use_id: 't', content: 'a file that quotes: To tell you how to proceed, the user said:\nQUOTED' }]),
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
    said(3, 'from somewhere new', { origin: { kind: 'carrier-pigeon' }, isMeta: true }),
  ]);
  f.log('thing', header() + TABLE);
  const { out } = f.run();
  assert.match(out, /· another agent\n.*\n*.*add a retry/);
  assert.match(out, /· another agent\n<cross-session-message[^\n]*rename the flag/);
  assert.match(out, /· unclassified \(carrier-pigeon\)\nfrom somewhere new$/m);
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
  assert.match(after, /second job/);
  assert.doesNotMatch(after, /first job|third job/);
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

test("a new chat on the log's branch is told to add itself, and the earlier chat is still read", () => {
  const f = setup();
  f.claude([said(1, 'asked earlier')], OTHER);
  f.claude([said(60, 'please continue')]);
  f.log('thing', header({ chats: [`claude-${OTHER} since ${START}`] }) + TABLE);
  const { out } = f.run();
  assert.match(out, /asked earlier/);
  assert.match(out, /this chat is not in/);
  assert.ok(out.includes(`chat: claude-${CHAT} since <time>`));
  assert.match(out, /please continue/);
});

test('Codex: the user, a question answered and another agent are told apart from what the app adds', () => {
  const f = setup();
  f.codex([
    codexSaid(1, ['APP-CONTEXT', 'make the header blue'], ['environments.environment_context', 'user.text']),
    codexSaid(2, ['HEARTBEAT'], ['user.heartbeat']),
    codexSaid(3, ['<send_user_message_question_reply>\n[{"question":"Which?","answer":"both"}]\n</send_user_message_question_reply>'], ['user.text']),
    codexSaid(4, ['[T3 Code: the agent in T3 thread "Lead" sent this message, not the user.]\n\nadd a retry'], ['user.text']),
    codexSaid(5, ['Delegated task finished. NOTE-ONLY'], ['user.text']),
    codexSaid(5, ['Background command completed (exit 0): COMMAND-NOTE'], ['user.text']),
    codexSaid(5, ['Update on pull request #1 (https://example.com/1): CHECKS-NOTE'], ['user.text']),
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

test('a malformed chat line stops instead of being skipped', () => {
  const f = setup();
  f.claude([said(1, 'make the header blue')]);
  for (const bad of [`claude-${CHAT}`, `claude-${CHAT} since yesterday`, `claude-../../x since ${START}`, `gemini-1 since ${START}`]) {
    f.log('thing', header({ chats: [bad] }) + TABLE);
    const r = f.run();
    assert.equal(r.code, 2, bad);
    assert.match(r.err, /thing\.md: cannot read the line "chat: /);
  }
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

test('open lists what is left, by level, with the rows that have no level', () => {
  const f = setup();
  f.log('thing', header() + TABLE + ROWS);
  const r = f.run(['open']);
  assert.equal(r.code, 0, r.err);
  const part = name => r.out.split(/\n(?=[a-z])/).find(p => p.startsWith(name)) ?? '';
  assert.match(part('this PR: 1'), /REQ-2 · open · this PR \(guess\) · sort by name \| date/);
  assert.match(part('must do: 1'), /REQ-3 · doing · must do by Friday \(you\) · export to CSV/);
  assert.match(part('can wait: 1'), /REQ-4 · open · can wait \(you\) · dark mode/);
  assert.match(part('no level: 1'), /REQ-7 · open · no level yet/);
  assert.doesNotMatch(r.out, /REQ-[1568] /);
});

test('open works by branch without a chat, and off a logged branch it lists every active log', () => {
  const f = setup({ branch: 'main' });
  f.log('thing', header({ branch: 'feat/thing' }) + TABLE + ROWS);
  f.log('two', header({ branch: 'feat/two' }) + TABLE);
  f.log('old', header({ status: 'DONE', branch: 'feat/old' }) + TABLE + ROWS);
  const { code, out } = f.run(['open'], { chat: null });
  assert.equal(code, 0);
  assert.match(out, /thing\.md \(branch feat\/thing\)/);
  assert.match(out, /two\.md \(branch feat\/two\)\nnothing open/);
  assert.doesNotMatch(out, /old\.md/);
  f.git('checkout', '-q', '-b', 'feat/two');
  const only = f.run(['open'], { chat: null }).out;
  assert.match(only, /two\.md \(branch feat\/two\)\nnothing open/);
  assert.doesNotMatch(only, /REQ-/, "another branch's rows stay out");
  assert.match(only, /^Also active: .*thing\.md \(branch feat\/thing\)$/m, 'but its log is named, for a merge run from here');
});

test('open says so when there is no log, and stops on a log whose table it cannot read', () => {
  const f = setup();
  assert.match(f.run(['open'], { chat: null }).out, /no active request log in this repository/);
  f.log('thing', `${header()}| ID | Words |\n|---|---|\n| REQ-1 | x |\n`);
  const r = f.run(['open']);
  assert.equal(r.code, 2);
  assert.match(r.err, /thing\.md: .*Status and Needed/);
});

test('it writes nothing, and an unknown command prints the usage', () => {
  const f = setup();
  f.claude([said(1, 'make the header blue')]);
  const file = f.log('thing', header() + TABLE);
  const before = fs.statSync(file).mtimeMs;
  f.run(); f.run(['open']);
  assert.deepEqual(fs.readdirSync(f.logs), ['thing.md']);
  assert.equal(fs.statSync(file).mtimeMs, before);
  const bad = f.run(['close']);
  assert.equal(bad.code, 2);
  assert.match(bad.err, /usage: devkit-requests/);
  assert.equal(spawnSync(process.execPath, [SCRIPT], { cwd: f.dir, env: { ...f.env, CLAUDE_CODE_SESSION_ID: CHAT }, encoding: 'utf8' }).status, 2, 'outside a repository');
});
