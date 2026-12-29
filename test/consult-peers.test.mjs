// Behaviour pins for skills/consult-peers: the rules a consult must keep, and its launch lines
// (scripts/ask.sh under scripts/deadline.sh) run against stub CLIs.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { shells } from './helpers/scripts.mjs';

const read = (rel) => fs.readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const skill = read('skills/consult-peers/SKILL.md');
const peers = read('skills/consult-peers/PEERS.md');
const SCRIPTS = fileURLToPath(new URL('../skills/consult-peers/scripts', import.meta.url));
const script = (name) => fs.readFileSync(path.join(SCRIPTS, name), 'utf8');

function section(doc, heading) {
  const start = doc.indexOf(`\n## ${heading}\n`);
  assert.ok(start >= 0, `has a ## ${heading} section`);
  const end = doc.indexOf('\n## ', start + 1);
  return doc.slice(start, end < 0 ? undefined : end);
}

test('the skill reads its own machine-only config section', () => {
  assert.match(skill, /devkit-config consult-peers/);
  assert.match(skill, /`none`/);
});

test('the user sees only a working status until every peer is back, then one answer', () => {
  assert.match(skill, /^⏳ \*Consulting codex · agy …\*$/m);
  assert.match(skill, /every peer is back/i);
  // D-21: the same line is posted again as each peer comes back, marking that peer only.
  assert.match(skill, /^⏳ \*Consulting codex ✓ · agy …\*$/m);
  assert.match(skill, /`✓`.*`✗`/);
  assert.match(skill, /none of (its|a peer's) answer/i);
  for (const part of ['Agree', 'Disagree', 'Unique', 'Questions for you']) assert.match(skill, new RegExp(part));
});

test('a prompt carries the user\'s own words, quoted with context, and asks peers to flag a different reading', () => {
  assert.match(skill, /The user's own words/);
  assert.match(skill, /verbatim/i);
  assert.match(skill, /different(ly)? reading|read the user's intent differently/i);
});

test('a prompt is written to a file and never pasted into a command', () => {
  assert.match(skill, /file tool/i);
  assert.match(skill, /never pasted into a command/);
});

test('outside git the setup makes nothing and fails', () => {
  const d = fs.mkdtempSync(path.join(tmp, 'nogit-'));
  const r = spawnSync('sh', [path.join(SCRIPTS, 'session-dir.sh'), 'claude-x'], { cwd: d, encoding: 'utf8', env: { ...process.env, GIT_CEILING_DIRECTORIES: d } });
  assert.notEqual(r.status, 0);
  assert.equal(r.stdout, '');
  assert.deepEqual(fs.readdirSync(d), []);
});

// Each host session gets its own peers: two chats on one plan never share a peer's session.
test('peers belong to the host session, not to a topic another chat can share', () => {
  assert.match(skill, /`devkit\/consult-peers\/<host>\/`/);
  assert.match(skill, /`<host>`/);
  assert.match(skill, /CLAUDE_CODE_SESSION_ID/);
  assert.match(skill, /its own peers/i);
  assert.match(skill, /never shared with another chat/);
});

test('sessions live under the git common dir, never /tmp', () => {
  assert.match(skill, /--git-common-dir/);
  assert.match(skill, /sessions\.json/);
  assert.doesNotMatch(skill, /\/tmp\//);
});

test('every peer is named [peer]-<topic> and runs read-only', () => {
  assert.match(skill, /\[peer\]-<topic>/);
  const lines = script('ask.sh').split('\n').filter((l) => l.startsWith('{ '));
  const of = (cli) => lines.filter((l) => l.includes(` ${cli} `) || l.startsWith(`{ ${cli} `));
  for (const cli of ['claude', 'codex']) assert.equal(of(cli).length, 2, `${cli}: a first turn and a resume`);
  for (const l of of('claude')) assert.match(l, /--permission-mode dontAsk .*--setting-sources "" --strict-mcp-config/);
  assert.match(of('codex')[0], /-s read-only/);
  assert.match(of('codex')[1], /sandbox_mode='"read-only"'/);
  for (const l of of('agy')) assert.match(l, /--mode plan --sandbox/);
});

// Measured: a resumed codex or claude session stays on the model it last ran on, so every resume states the default itself.
test('an override lasts one consultation for every peer', () => {
  const run = section(peers, 'Running a peer');
  assert.match(run, /`--model <model>`, `--effort <effort>`[^\n]*on every launch of that consultation, a dead resume's retry included/, 'every launch, the retry too');
  assert.match(run, /next consultation is back on the default/);
  const codex = section(peers, 'codex');
  assert.match(codex, /whatever model and effort Codex's own config names, as in `pr-review`/, 'the default is the user\'s own Codex default');
  assert.match(codex, /a resume passes what the config names now/, 'whatever the session last ran on, config edits included');
  assert.match(codex, /prints no value for the setting the user overrode, clear `session` and `started`[^.]*next consultation starts codex fresh/, 'an unnamed or refused setting can\'t undo an override, so the session must not outlive its consultation');
  assert.match(section(peers, 'claude'), /account's default/);
  for (const doc of [codex, script('ask.sh')]) assert.doesNotMatch(doc, /gpt-/, 'no codex model is pinned');
  for (const doc of [peers, skill]) assert.doesNotMatch(doc, /"override"|`override`/, 'no override state to keep or lose');
});

test('a codex session cleared after an override is never brought back from its output', () => {
  assert.match(section(peers, 'codex'), /Write the cleared id as `cleared` on the entry/, 'the file says which id was dropped');
  assert.match(skill, /An entry may also carry `cleared`/, 'the file\'s format names the field');
  assert.match(skill, /never the id the entry names as `cleared`/, 'the recovery rule itself has the exception');
  assert.match(skill, /A newer run's id is recovered as usual/, 'only that id is barred, not every later one');
});

test('a codex session no flag can move back is accepted, not hidden', () => {
  const codex = section(peers, 'codex');
  assert.match(codex, /dropped from the config[^.]*stays on it/, 'an unnamed setting leaves the resumed session where it was');
  assert.match(codex, /That is accepted/);
});

// A question about security is asked in sessions of its own, so no earlier turn reaches it and no later consult resumes it.
test('a security question gets fresh sessions, kept apart', () => {
  const s2 = skill.slice(skill.indexOf('## 2.'), skill.indexOf('## 3.'));
  assert.match(s2, /\*\*Security\.\*\* A question about security always goes to fresh sessions, kept apart: use `<host>-security-<n>` as `<host>`, with an `<n>` not used before/);
  const once = s2.slice(s2.indexOf('**One-off.**')).split('\n')[0];
  assert.match(once, /`session-dir\.sh --once`/);
  assert.match(once, /no quotes, paths or transcript/);
  assert.match(once, /first turn only/);
  assert.match(once, /Write no `sessions\.json`, put the answer where the skill says/);
});

// Measured on codex-cli 0.179.0: a first turn takes a trusted project's .codex/config.toml over the user's, so a
// resume that read only the user's file moved the session to another effort.
for (const sh of shells) {
  test(`${sh}: codex's model and effort come from the config a first turn would use`, () => {
    const d = fs.mkdtempSync(path.join(tmp, 'codex-'));
    const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t', CODEX_HOME: path.join(d, 'home'), CODEX_SYSTEM_CONFIG: path.join(d, 'system.toml') };
    const repo = path.join(d, 'repo');
    const linked = path.join(d, 'linked');
    const sub = path.join(repo, 'a', 'b');
    for (const dir of [path.join(d, 'home'), sub, path.join(repo, '.codex')]) fs.mkdirSync(dir, { recursive: true });
    for (const args of [['init', '-q', repo], ['-C', repo, 'commit', '-q', '--allow-empty', '-m', 'x'], ['-C', repo, 'worktree', 'add', '-q', '--detach', linked]]) assert.equal(spawnSync('git', args, { env }).status, 0);
    fs.mkdirSync(path.join(linked, '.codex'));
    const put = (user, project, system) => {
      for (const [f, text] of [[path.join(d, 'home/config.toml'), user], [path.join(d, 'system.toml'), system], [path.join(repo, '.codex/config.toml'), project], [path.join(linked, '.codex/config.toml'), project]]) {
        fs.rmSync(f, { force: true });
        if (text !== undefined) fs.writeFileSync(f, text);
      }
    };
    const got = (cwd) => {
      const r = spawnSync(sh, [path.join(SCRIPTS, 'codex-defaults.sh')], { cwd, env, encoding: 'utf8' });
      assert.equal(r.stderr, '');
      return r.stdout.replace(/^model: ?(.*)\neffort: ?(.*)\n$/, '$1|$2');
    };
    const trust = (dir, level = 'trusted') => `\n[projects."${dir}"]\ntrust_level = "${level}"\n`;
    const user = 'model = "user-m" # mine\nmodel_reasoning_effort = \'high\'\n';

    put(undefined, undefined, undefined);
    assert.equal(got(repo), '|', 'nothing configured, nothing passed');
    put(undefined, undefined, 'model = "sys-m"\n');
    assert.equal(got(repo), 'sys-m|', 'the system file is the last');
    put(user, 'model = "proj-m"\n', 'model = "sys-m"\n');
    assert.equal(got(repo), 'user-m|high', 'an untrusted project\'s file is ignored, as Codex ignores it');
    put(user + trust(repo), 'model = "proj-m"\n', undefined);
    assert.equal(got(repo), 'proj-m|high', 'a trusted project\'s file beats the user\'s, one setting at a time');
    assert.equal(got(sub), 'proj-m|high', 'from a folder below it too');
    assert.equal(got(linked), 'proj-m|high', 'a linked worktree with no entry takes the main checkout\'s trust');
    put(user + trust(repo) + trust(linked, 'untrusted'), 'model = "proj-m"\n', undefined);
    assert.equal(got(linked), 'user-m|high', 'but its own entry wins');
    put(user + trust(repo), 'model = "x; touch PWNED"\n', undefined);
    assert.equal(got(repo), '|high', 'a refused value never falls through to a file the first turn did not use');
    put('[profiles.fast]\nmodel = "profile-m"\n', undefined, undefined);
    assert.equal(got(repo), '|', 'a profile is not the top level');
    put('notes = """\nmodel = "in-text"\n"""\nmodel = "real-m"\n', undefined, undefined);
    assert.equal(got(repo), 'real-m|', 'text inside a multi-line string is no setting');
    put('# use \"\"\" or \'\'\' for long text\nmodel = "real-m" # and \"\"\" here\nmodel_reasoning_effort = "high"\n', undefined, undefined);
    assert.equal(got(repo), 'real-m|high', 'quotes inside a comment open no string');
    put('title = "a # b"\nquoted = "x \\" # \\"\\"\\""\nmodel = "real-m"\n', undefined, undefined);
    assert.equal(got(repo), 'real-m|', 'nor do a # or an escaped quote inside a string');
    put('notes = \"\"\"one line\"\"\"\npairs = [\n  ["a", "b"],\n  ["c"]\n]\nmodel = "real-m"\n', undefined, undefined);
    assert.equal(got(repo), 'real-m|', 'an array over several lines is no table header');
  });
}

test('the built-in peer set is every installed CLI minus the host\'s own', () => {
  const rule = section(peers, 'Peers');
  for (const cli of ['claude', 'codex', 'agy']) assert.match(rule, new RegExp(`\`${cli}\``));
  assert.match(rule, /host/i);
});

// The launch lines run with stub CLIs. The repository's path is hostile shell syntax, and the
// prompt holds $(...) and backticks: neither may run, and each stub must get the prompt intact.
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'consult-')));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const PROMPT = 'Question: does $(touch PWNED) or `touch PWNED2` run?\n';

function world(sh) {
  const d = fs.mkdtempSync(path.join(tmp, `${sh}-`));
  const repo = path.join(d, 'repo$(touch${IFS}PWNED)');
  fs.mkdirSync(repo);
  const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
  spawnSync('git', ['init', '-q', repo], { env });
  fs.mkdirSync(path.join(d, 'bin'));
  // Each stub records its arguments and its stdin, and prints what the real CLI prints.
  const out = {
    codex: `{"type":"thread.started","thread_id":"0199aaaa-bbbb-7ccc-8ddd-eeeeffff0000"}\n{"type":"item.completed","item":{"type":"agent_message","text":"codex answer"}}\n`,
    claude: `{"type":"result","session_id":"11111111-2222-4333-8444-555555555555","result":"claude answer"}\n`,
    agy: `{"conversation_id":"22222222-3333-4444-8555-666666666666","status":"SUCCESS","response":"agy answer"}\n`,
  };
  for (const [cli, o] of Object.entries(out)) {
    fs.writeFileSync(path.join(d, 'bin', cli), `#!/bin/sh\nprintf '%s\\n' "$@" > "${d}/${cli}.args"\ncat > "${d}/${cli}.stdin"\nprintf '%s' '${o}'\n`, { mode: 0o755 });
  }
  // The scripts start each other and the line with sh, so sh on PATH is the shell under test.
  fs.symlinkSync(spawnSync('sh', ['-c', `command -v ${sh}`], { encoding: 'utf8' }).stdout.trim(), path.join(d, 'bin', 'sh'));
  // The codex config a resume reads.
  fs.mkdirSync(path.join(d, 'codex-home'));
  fs.writeFileSync(path.join(d, 'codex-home', 'config.toml'), 'model = "config-model"\nmodel_reasoning_effort = "config-effort"\n');
  const pwned = () => ['PWNED', 'PWNED2'].some((f) => fs.existsSync(path.join(d, f)) || fs.existsSync(path.join(repo, f)));
  return { d, repo, pwned };
}

const HOST = 'claude-b8db694d-41f1-4135-ae2a-c36cef9d19dd';
const UUID = '11111111-2222-4333-8444-555555555555';
const ID = '0199aaaa-bbbb-7ccc-8ddd-eeeeffff0000';
const ENV = (w, PATH = `${w.d}/bin:${process.env.PATH}`) => ({ ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_CEILING_DIRECTORIES: w.d, CODEX_HOME: path.join(w.d, 'codex-home'), CODEX_SYSTEM_CONFIG: '/dev/null', PATH });

// The session directory with <run>'s prompt in it. `ask` is the argument list that launches a peer
// for that run, `wrap` the one that runs any line; `edit` changes deadline.sh in a copy.
function consult(w, sh, run, prompt = PROMPT) {
  const made = spawnSync(sh, [path.join(SCRIPTS, 'session-dir.sh'), HOST], { cwd: w.repo, env: ENV(w), encoding: 'utf8' });
  assert.equal(made.status, 0, made.stderr);
  const dir = path.join(w.repo, '.git', 'devkit', 'consult-peers', HOST);
  assert.equal(made.stdout, `${dir}\n`);
  if (prompt !== null) fs.writeFileSync(path.join(dir, `${run}.md`), prompt);
  const at = (edit) => {
    if (!edit) return SCRIPTS;
    const to = path.join(w.d, 'scripts');
    fs.cpSync(SCRIPTS, to, { recursive: true });
    const before = script('deadline.sh');
    const after_ = edit(before);
    assert.notEqual(after_, before, 'the edit changed the script');
    fs.writeFileSync(path.join(to, 'deadline.sh'), after_);
    return to;
  };
  const ask = (cli, { resume, edit, more = [] } = {}) => [path.join(at(edit), 'ask.sh'), cli, '--host', HOST, '--run', run, '--topic', 'consult-peers',
    ...(resume ? ['--resume', ID] : cli === 'claude' ? ['--session', UUID] : []), ...more];
  return { dir, ask, wrap: [path.join(SCRIPTS, 'deadline.sh'), HOST, run], file: (ext) => path.join(dir, `${run}.${ext}`) };
}
const go = (w, sh, args, { PATH, cwd = w.repo, input = '' } = {}) => spawnSync(sh, args, { cwd, env: ENV(w, PATH), encoding: 'utf8', input });

for (const sh of shells) {
  for (const cli of ['codex', 'claude', 'agy']) {
    // First turn and resume, under the deadline, from the hostile repository path.
    test(`${sh}: ${cli}'s first turn and resume take the prompt from its file, as data`, () => {
      const w = world(sh);
      const c = consult(w, sh, `1-${cli}`);
      assert.equal(fs.statSync(c.dir).mode & 0o777, 0o700, 'the session directory is owner-only: it holds the user\'s words');
      for (const resume of [false, true]) {
        for (const f of [c.file('exit'), c.file('out'), path.join(w.d, `${cli}.args`), path.join(w.d, `${cli}.stdin`)]) fs.rmSync(f, { force: true });
        const r = go(w, sh, c.ask(cli, { resume }));
        assert.equal(r.status, 0, r.stderr);
        assert.equal(fs.readFileSync(c.file('exit'), 'utf8').trim(), '0');
        assert.ok(fs.readFileSync(c.file('out'), 'utf8').includes('answer'));
        assert.ok(!fs.existsSync(c.file('timeout')));
        const args = fs.readFileSync(path.join(w.d, `${cli}.args`), 'utf8');
        const a = args.split('\n');
        const after1 = (flag) => a[a.indexOf(flag) + 1];
        if (cli === 'agy') {
          // agy -p reads no stdin, so it gets the prompt file's path; the user's words stay out of argv, where ps shows them.
          assert.ok(!args.includes(PROMPT.trim()), 'agy\'s argv holds none of the prompt');
          assert.ok(args.includes(c.file('md')), 'agy\'s argv names its prompt file');
          assert.ok(after1('-p').startsWith('[peer]-consult-peers '), 'agy\'s prompt starts with its name');
          // agy is the one peer pinned, to the model and effort pr-review pins.
          assert.equal(after1('--model'), 'gemini-4-neon-high', 'agy runs on Gemini 4 Neon, first turn and resume');
          assert.equal(after1('--effort'), 'high', 'at high effort');
          assert.equal(after1('--mode'), 'plan');
          if (resume) assert.equal(after1('--conversation'), ID);
          else assert.ok(!a.includes('--conversation'));
        } else assert.ok(fs.readFileSync(path.join(w.d, `${cli}.stdin`), 'utf8').includes(PROMPT.trim()), `${cli} got the prompt intact on stdin`);
        if (cli === 'codex' && resume) {
          assert.deepEqual(a.slice(0, 2), ['exec', 'resume']);
          assert.ok(a.includes(ID));
          assert.ok(a.includes('sandbox_mode="read-only"'), 'codex\'s quoted sandbox setting reached it as one argument');
          // The same default as pr-review's codex line: the user's own Codex config picks the model and effort.
          assert.equal(after1('-m'), 'config-model', 'a resumed codex returns to the config\'s model');
          assert.ok(a.includes('model_reasoning_effort="config-effort"'), 'and to its effort');
        } else if (cli === 'codex') {
          assert.equal(after1('-s'), 'read-only');
          assert.ok(!a.includes('-m') && !a.includes('--model'), 'a fresh codex session gets no model flag');
          assert.ok(!args.includes('model_reasoning_effort'), 'and no effort setting');
        }
        if (cli === 'claude') {
          assert.equal(after1('--permission-mode'), 'dontAsk');
          assert.equal(after1('--setting-sources'), '');
          assert.ok(a.includes('--strict-mcp-config'));
          if (resume) {
            assert.equal(after1('--resume'), ID);
            assert.equal(after1('--model'), 'default', 'a resumed claude returns to the account\'s default model');
          } else {
            assert.equal(after1('--session-id'), UUID);
            assert.equal(after1('-n'), '[peer]-consult-peers');
            assert.ok(!a.includes('--model'), 'a fresh claude session is on it already');
          }
        }
      }
      assert.ok(!w.pwned(), 'the prompt or the repository path ran as shell');
    });

    test(`${sh}: a model or effort the user asks for reaches ${cli} on a first turn and on a resume`, () => {
      const w = world(sh);
      const c = consult(w, sh, `1-${cli}`);
      const more = ['--model', 'other-model', ...(cli === 'claude' ? [] : ['--effort', 'low'])];
      for (const resume of [false, true]) {
        fs.rmSync(c.file('exit'), { force: true });
        assert.equal(go(w, sh, c.ask(cli, { resume, more })).status, 0);
        const a = fs.readFileSync(path.join(w.d, `${cli}.args`), 'utf8').split('\n');
        assert.equal(a[a.indexOf(cli === 'codex' ? '-m' : '--model') + 1], 'other-model');
        if (cli === 'codex') assert.ok(a.includes('model_reasoning_effort="low"'));
        if (cli === 'agy') assert.equal(a[a.indexOf('--effort') + 1], 'low');
      }
    });

    test(`${sh}: ${cli} is not launched and nothing is written when the setup fails`, () => {
      const w = world(sh);
      const c = consult(w, sh, `1-${cli}`);
      const nogit = fs.mkdtempSync(path.join(w.d, 'nogit-'));
      for (const resume of [false, true]) {
        const r = go(w, sh, c.ask(cli, { resume }), { cwd: nogit });
        assert.notEqual(r.status, 0, 'the failed lookup is the launch\'s status');
        assert.doesNotMatch(r.stderr, /\.exit|\.timeout/, 'nothing tried to write a record');
        assert.deepEqual(fs.readdirSync(nogit), []);
        assert.ok(!fs.existsSync(path.join(w.d, `${cli}.args`)), `${cli} never ran`);
      }
    });
  }

  // /plan:security asks peers that know nothing about the project, in sessions that aren't kept.
  test(`${sh}: a one-off starts each peer in an empty folder outside the project and keeps no session`, () => {
    const w = world(sh);
    const temp = path.join(w.d, 'temp dir');
    fs.mkdirSync(temp);
    const env = { ...ENV(w), TMPDIR: temp, OLDPWD: w.repo };
    const made = spawnSync(sh, [path.join(SCRIPTS, 'session-dir.sh'), '--once'], { cwd: w.repo, env, encoding: 'utf8' });
    assert.equal(made.status, 0, made.stderr);
    const dir = made.stdout.trimEnd();
    assert.equal(path.dirname(dir), temp);
    assert.equal(fs.statSync(dir).mode & 0o777, 0o700);
    assert.ok(!fs.existsSync(path.join(w.repo, '.git', 'devkit')), 'nothing is kept in the repository');
    for (const cli of ['codex', 'claude', 'agy']) {
      const stub = path.join(w.d, 'bin', cli);
      fs.writeFileSync(stub, fs.readFileSync(stub, 'utf8').replace('#!/bin/sh\n', `#!/bin/sh\npwd > "${w.d}/${cli}.cwd"\nls -A >> "${w.d}/${cli}.cwd"\nenv > "${w.d}/${cli}.env"\n`));
      fs.writeFileSync(path.join(dir, `1-${cli}.md`), PROMPT);
      const args = [path.join(SCRIPTS, 'ask.sh'), cli, '--host', dir, '--run', `1-${cli}`, '--topic', 'security', ...(cli === 'claude' ? ['--session', UUID] : [])];
      const r = spawnSync(sh, args, { cwd: w.repo, env, encoding: 'utf8', input: '' });
      assert.equal(r.status, 0, r.stderr);
      assert.equal(fs.readFileSync(path.join(dir, `1-${cli}.exit`), 'utf8').trim(), '0');
      assert.equal(fs.readFileSync(path.join(w.d, `${cli}.cwd`), 'utf8'), `${dir}/empty\n`, 'an empty folder');
      const a = fs.readFileSync(path.join(w.d, `${cli}.args`), 'utf8').split('\n');
      if (cli === 'codex') assert.ok(a.includes('--ephemeral') && a.includes('--skip-git-repo-check') && a.includes('read-only'));
      if (cli === 'claude') assert.ok(a.includes('--no-session-persistence'));
      assert.ok(!a.join('\n').includes(w.repo), 'no argument names the project');
      assert.doesNotMatch(fs.readFileSync(path.join(w.d, `${cli}.env`), 'utf8'), /^(OLD)?PWD=.*repo/m, 'nor does its folder history');
      const again = spawnSync(sh, [...args, '--resume', ID], { cwd: w.repo, env, encoding: 'utf8', input: '' });
      assert.match(again.stderr, /STOP: a one-off has no session to resume/);
    }
    // A configured peer brings its own line, which runs under deadline.sh and not through ask.sh.
    const mine = spawnSync(sh, [path.join(SCRIPTS, 'deadline.sh'), dir, '1-mine'], { cwd: w.repo, env, encoding: 'utf8', input: `{ pwd > "${w.d}/mine"; printf '%s\\n' "\${OLDPWD-none}" >> "${w.d}/mine"; echo 0 > "$D/1-mine.exit"; }\n` });
    assert.equal(mine.status, 0, mine.stderr);
    const [cwd, before] = fs.readFileSync(path.join(w.d, 'mine'), 'utf8').split('\n');
    assert.equal(cwd, `${dir}/empty`, 'a configured peer starts in the empty folder too');
    assert.ok(['none', `${dir}/empty`].includes(before), `OLDPWD names the project: ${before}`);
    const c = consult(w, sh, '1-codex');
    const other = c.ask('codex');
    other[other.indexOf('--host') + 1] = temp;
    assert.notEqual(go(w, sh, other).status, 0, 'any other folder is refused');
    assert.ok(!w.pwned());
  });

  test(`${sh}: a value that could be shell text or a flag is refused before anything runs`, () => {
    const w = world(sh);
    const c = consult(w, sh, '1-codex');
    const swap = (flag, value) => { const a = c.ask('codex', { resume: true, more: ['--model', 'm', '--effort', 'e'] }); a[a.indexOf(flag) + 1] = value; return a; };
    for (const flag of ['--host', '--run', '--topic', '--resume', '--model', '--effort']) {
      for (const bad of ['$(touch PWNED)', 'a b', "x'; touch PWNED; '", '-x', '../up', ...(flag === '--model' || flag === '--effort' ? [] : [''])]) {
        if (bad === '../up' && /model|effort/.test(flag)) continue;
        const r = go(w, sh, swap(flag, bad));
        assert.notEqual(r.status, 0, `${flag} ${bad}`);
        assert.match(r.stderr, /STOP/, `${flag} ${bad}`);
      }
    }
    assert.ok(!fs.existsSync(path.join(w.d, 'codex.args')), 'codex never ran');
    assert.ok(!w.pwned());
  });

  test(`${sh}: agy never runs on a missing or empty prompt file, first turn or resume`, () => {
    const w = world(sh);
    for (const resume of [false, true]) {
      for (const prompt of ['', null]) {
        const c = consult(w, sh, `${resume}-${prompt === null ? 'none' : 'empty'}-agy`, prompt);
        go(w, sh, c.ask('agy', { resume }));
        assert.ok(!fs.existsSync(path.join(w.d, 'agy.args')), `agy ran on a ${prompt === null ? 'missing' : 'empty'} prompt file`);
        assert.notEqual(fs.readFileSync(c.file('exit'), 'utf8').trim(), '0', 'the run is dead, not live');
      }
    }
  });
}

// The deadline wraps a launch line, so a foreground launch on a host with no background shell
// ends at the deadline too. Each stub leaves a child behind that would write late, and one also
// ignores TERM: the wrapper must end the whole tree, through its own process group (perl or
// setsid) or, with neither, by listing it, and record the timeout durably so a late .exit can't
// count.
// Each stub records three pids, its own and those of the two children it starts (the late writer
// and a 30-second sleeper), so the test can check that none of them is left alive, running or
// frozen.
const stub = (d, trap) => `#!/bin/sh\n${trap}echo $$ >> "${d}/pids"\ncat > /dev/null\n( ${trap}sleep 5; echo late > "${d}/late" ) &\necho $! >> "${d}/pids"\nsleep 30 &\necho $! >> "${d}/pids"\nwait\n`;
const STUBS = {
  'a child that writes late': (d) => stub(d, ''),
  'a CLI and child that ignore TERM': (d) => stub(d, "trap '' TERM; "),
};
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
// The pids a stub recorded. Never 0 or NaN from an empty or half-written file: process.kill(0, …)
// signals the caller's own group, which is the test runner's.
const pidsIn = (file) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split('\n').map(Number).filter((n) => Number.isInteger(n) && n > 0) : []);
const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

// A PATH with every tool the setup, the wrapper and the stubs need, but neither perl nor setsid,
// so the wrapper falls back to listing the tree.
function listingOnlyPath(w) {
  const bin = path.join(w.d, 'minbin');
  fs.mkdirSync(bin);
  for (const tool of ['dash', 'bash', 'zsh', 'git', 'mkdir', 'chmod', 'date', 'sleep', 'cat', 'pgrep', 'dirname', 'sed']) {
    const r = spawnSync('sh', ['-c', `command -v ${tool}`], { encoding: 'utf8' });
    if (r.status === 0) fs.symlinkSync(r.stdout.trim(), path.join(bin, tool));
  }
  for (const f of fs.readdirSync(path.join(w.d, 'bin'))) fs.symlinkSync(path.join(w.d, 'bin', f), path.join(bin, f));
  return bin;
}

// The listing walks the tree with pgrep. The case with none has a test of its own below.
const noPgrep = spawnSync('sh', ['-c', 'command -v pgrep']).status === 0 ? false : 'pgrep is not installed';

for (const sh of shells) {
  for (const mode of ['process group', 'listing']) {
    for (const [kind, stub] of Object.entries(STUBS)) {
      test(`${sh}, ${mode}: the deadline ends a run that outlives it (${kind}) and records the timeout`, { skip: mode === 'listing' && noPgrep }, () => {
        const w = world(sh);
        fs.writeFileSync(path.join(w.d, 'bin', 'claude'), stub(w.d), { mode: 0o755 });
        assert.match(script('deadline.sh'), /-ge 900 \]/, 'the deadline is 15 minutes');
        const c = consult(w, sh, '1-claude');
        const { dir } = c;
        const PATH = mode === 'listing' ? listingOnlyPath(w) : `${w.d}/bin:${process.env.PATH}`;
        const t0 = Date.now();
        go(w, sh, c.ask('claude', { edit: (b) => b.replaceAll('900', '3') }), { PATH });
        assert.ok(Date.now() - t0 < 15000, 'the wrapper returned at its deadline, not when the CLI would have');
        assert.ok(fs.existsSync(path.join(dir, '1-claude.timeout')), 'the timeout is recorded');
        spawnSync('sleep', ['5']);
        assert.ok(fs.existsSync(path.join(w.d, 'pids')), 'the stub started before the deadline');
        const pids = pidsIn(path.join(w.d, 'pids'));
        const left = pids.filter(alive);
        for (const pid of left) process.kill(pid, 'SIGKILL');
        assert.deepEqual(left, [], 'a process of the timed-out run is still alive, running or frozen');
        assert.ok(!fs.existsSync(path.join(w.d, 'late')), 'a process of the timed-out run lived on and wrote');
        assert.ok(!fs.existsSync(path.join(dir, '1-claude.exit')), 'the line\'s own shell was ended too, so no late .exit');
        assert.ok(!w.pwned(), 'the prompt or the repository path ran as shell');
      });
    }
  }

  // A host can end the wrapper itself: a tool call that reaches the harness's own limit, a stopped
  // background task. In process-group mode the line is outside the wrapper's group, so the host's
  // signal never reaches it: the wrapper must take the line down on its way out and leave the
  // record. The stub ignores TERM, so only the wrapper's own kill can end it. In process-group
  // mode the signal goes to the wrapper's group, as a harness sends it; in listing mode, where the
  // line shares that group, it goes to the wrapper alone, so the listing is what ends the line.
  for (const mode of ['process group', 'listing']) {
    test(`${sh}, ${mode}: a wrapper that is stopped ends its line too, and records it`, { timeout: 60000, skip: mode === 'listing' && noPgrep }, async () => {
      const w = world(sh);
      fs.writeFileSync(path.join(w.d, 'bin', 'claude'), STUBS['a CLI and child that ignore TERM'](w.d), { mode: 0o755 });
      const c = consult(w, sh, '1-claude');
      const { dir } = c;
      const PATH = mode === 'listing' ? listingOnlyPath(w) : `${w.d}/bin:${process.env.PATH}`;
      const child = spawn(sh, c.ask('claude'), { cwd: w.repo, env: ENV(w, PATH), detached: true, stdio: 'ignore' });
      const exited = new Promise((resolve) => child.on('exit', resolve));
      const pidsFile = path.join(w.d, 'pids');
      const started = () => fs.existsSync(pidsFile) && fs.readFileSync(pidsFile, 'utf8').trim().split('\n').length === 3;
      for (let i = 0; i < 300 && !started(); i += 1) await sleep(100);
      const pids = started() ? fs.readFileSync(pidsFile, 'utf8').trim().split('\n').map(Number) : [];
      try {
        assert.equal(pids.length, 3, 'the stub started its processes');
        process.kill(mode === 'listing' ? child.pid : -child.pid, 'SIGTERM');
        assert.equal(await Promise.race([exited.then(() => 'exited'), sleep(15000).then(() => 'still running')]), 'exited', 'the wrapper ended when it was stopped');
        for (let i = 0; i < 50 && pids.some(alive); i += 1) await sleep(100);
        assert.deepEqual(pids.filter(alive), [], 'a process of the stopped run is still alive, running or frozen');
        assert.ok(fs.existsSync(path.join(dir, '1-claude.timeout')), 'the stopped run is recorded, so nothing it wrote can count later');
        assert.ok(!fs.existsSync(path.join(dir, '1-claude.exit')), 'the line\'s own shell was ended too, so no late .exit');
        assert.ok(!w.pwned(), 'the prompt or the repository path ran as shell');
      } finally {
        for (const pid of [...pids, child.pid, -child.pid]) { try { process.kill(pid, 'SIGKILL'); } catch { /* already gone */ } }
      }
    });
  }

}

// --- the wrapper's stops, signals, branches and odd lines ---

// The wrapper started on its own, as a harness starts a tool call: a session of its own, so a
// signal can go to it alone or to its group.
function launch(w, sh, args, PATH) {
  const child = spawn(sh, args, { cwd: w.repo, env: ENV(w, PATH), detached: true, stdio: 'ignore' });
  const exited = new Promise((resolve) => child.on('exit', resolve));
  const within = (ms) => Promise.race([exited.then(() => 'exited'), sleep(ms).then(() => 'still running')]);
  const pids = () => pidsIn(path.join(w.d, 'pids'));
  const started = async () => { for (let i = 0; i < 300 && pids().length < 3; i += 1) await sleep(100); return pids(); };
  const gone = async (list) => { for (let i = 0; i < 50 && list.some(alive); i += 1) await sleep(100); return list.filter(alive); };
  const cleanup = () => { for (const pid of [...pids(), child.pid, -child.pid]) { try { process.kill(pid, 'SIGKILL'); } catch { /* already gone */ } } };
  return { child, within, started, gone, cleanup };
}
const TERM_DEAF = STUBS['a CLI and child that ignore TERM'];
// The listing-only PATH with a pgrep that logs each pid it is asked about and stalls while
// <d>/slow exists, so a test can tell when a walk of the tree has finished, and can land a signal
// inside one. `walked` waits until a walk that reached the stub's last process is over: the next
// walk has begun, so the finished one is what the wrapper holds.
function loggingPgrep(w) {
  const bin = listingOnlyPath(w);
  const real = fs.realpathSync(path.join(bin, 'pgrep'));
  fs.rmSync(path.join(bin, 'pgrep'));
  fs.writeFileSync(path.join(bin, 'pgrep'), `#!/bin/sh\necho "$2" >> "${w.d}/walks"\nif [ -f "${w.d}/slow" ]; then : > "${w.d}/walking"; sleep 4; fi\nexec ${real} "$@"\n`, { mode: 0o755 });
  const walked = async (pids) => {
    for (let i = 0; i < 300; i += 1) {
      const asked = pidsIn(path.join(w.d, 'walks'));
      const last = asked.indexOf(pids[2]);
      if (last >= 0 && asked.length > last + 1) return true;
      await sleep(100);
    }
    return false;
  };
  return { bin, walked };
}
const withSetsid = (w) => {
  const perl = spawnSync('sh', ['-c', 'command -v perl'], { encoding: 'utf8' }).stdout.trim();
  if (!perl) return null;
  const bin = listingOnlyPath(w);
  fs.writeFileSync(path.join(bin, 'setsid'), `#!/bin/sh\n: > "${w.d}/setsid.ran"\nexec ${perl} -e 'setpgrp(0, 0); exec @ARGV or exit 127' -- "$@"\n`, { mode: 0o755 });
  return bin;
};

for (const sh of shells) {
  // A configured peer's line is any shell text; the wrapper takes it on stdin, as written.
  test(`${sh}: the wrapper takes a line that holds a case, a quote and a backtick`, () => {
    const w = world(sh);
    const c = consult(w, sh, '1-claude');
    const r = go(w, sh, c.wrap, { input: '{ case "it\'s" in *s) : \'`\' ;; esac; echo 0 > "$D/1-claude.exit"; }\n' });
    assert.equal(r.status, 0, r.stderr);
    assert.doesNotMatch(r.stderr, /syntax error|unexpected/);
    assert.equal(fs.readFileSync(c.file('exit'), 'utf8').trim(), '0');
    assert.ok(!fs.existsSync(c.file('timeout')));
  });

  // A signal to the wrapper alone must not wait for the loop's sleep: a host that follows TERM
  // with KILL inside a second would end the wrapper before it ended its line. The sleep is made
  // long here so that waiting it out is seen.
  test(`${sh}: a wrapper stopped by a signal to itself alone ends its line at once`, { timeout: 60000 }, async () => {
    const w = world(sh);
    fs.writeFileSync(path.join(w.d, 'bin', 'claude'), TERM_DEAF(w.d), { mode: 0o755 });
    const c = consult(w, sh, '1-claude');
    const l = launch(w, sh, c.ask('claude', { edit: (b) => b.replaceAll('sleep 1', 'sleep 8') }), `${w.d}/bin:${process.env.PATH}`);
    try {
      const pids = await l.started();
      assert.equal(pids.length, 3, 'the stub started its processes');
      process.kill(l.child.pid, 'SIGTERM');
      assert.equal(await l.within(3000), 'exited', 'the wrapper waited out its sleep before it handled the signal');
      assert.deepEqual(await l.gone(pids), [], 'a process of the stopped run is still alive, running or frozen');
      assert.ok(fs.existsSync(c.file('timeout')), 'the stopped run is recorded');
    } finally { l.cleanup(); }
  });

  // With neither perl nor setsid the line shares the wrapper's group, so a signal a harness sends
  // to that group ends the line's own shell too, and the CLI it started is re-parented before the
  // wrapper can list it from the line's shell. The wrapper keeps the loop's last listing for that.
  test(`${sh}, listing: a wrapper stopped through its group still ends a CLI that ignores TERM`, { timeout: 60000, skip: noPgrep }, async () => {
    const w = world(sh);
    fs.writeFileSync(path.join(w.d, 'bin', 'claude'), TERM_DEAF(w.d), { mode: 0o755 });
    const c = consult(w, sh, '1-claude');
    const pg = loggingPgrep(w);
    const l = launch(w, sh, c.ask('claude'), pg.bin);
    try {
      const pids = await l.started();
      assert.equal(pids.length, 3, 'the stub started its processes');
      assert.ok(await pg.walked(pids), 'the wrapper listed the stub\'s processes');
      process.kill(-l.child.pid, 'SIGTERM');
      assert.equal(await l.within(15000), 'exited', 'the wrapper ended when it was stopped');
      assert.deepEqual(await l.gone(pids), [], 'a process of the stopped run is still alive, running or frozen');
      assert.ok(fs.existsSync(c.file('timeout')), 'the stopped run is recorded');
      assert.ok(!fs.existsSync(c.file('exit')), 'no late .exit');
    } finally { l.cleanup(); }
  });

  // The signal can land while the wrapper is listing the tree: the listing in progress is cut
  // short with the rest of the group, and must not replace the one before it.
  test(`${sh}, listing: a group signal that lands during a listing does not lose the one before it`, { timeout: 60000, skip: noPgrep }, async () => {
    const w = world(sh);
    fs.writeFileSync(path.join(w.d, 'bin', 'claude'), TERM_DEAF(w.d), { mode: 0o755 });
    const c = consult(w, sh, '1-claude');
    const pg = loggingPgrep(w);
    const l = launch(w, sh, c.ask('claude'), pg.bin);
    try {
      const pids = await l.started();
      assert.equal(pids.length, 3, 'the stub started its processes');
      assert.ok(await pg.walked(pids), 'the wrapper listed the stub\'s processes');
      fs.writeFileSync(path.join(w.d, 'slow'), '');
      fs.rmSync(path.join(w.d, 'walking'), { force: true });
      for (let i = 0; i < 100 && !fs.existsSync(path.join(w.d, 'walking')); i += 1) await sleep(50);
      assert.ok(fs.existsSync(path.join(w.d, 'walking')), 'a listing is in progress');
      process.kill(-l.child.pid, 'SIGTERM');
      assert.equal(await l.within(15000), 'exited', 'the wrapper ended when it was stopped');
      assert.deepEqual(await l.gone(pids), [], 'a process of the stopped run is still alive, running or frozen');
      assert.ok(fs.existsSync(c.file('timeout')), 'the stopped run is recorded');
    } finally { l.cleanup(); }
  });

  for (const signal of ['SIGINT', 'SIGHUP']) {
    test(`${sh}: a wrapper stopped with ${signal} ends its line too, and records it`, { timeout: 60000 }, async () => {
      const w = world(sh);
      fs.writeFileSync(path.join(w.d, 'bin', 'claude'), TERM_DEAF(w.d), { mode: 0o755 });
      const c = consult(w, sh, '1-claude');
      const l = launch(w, sh, c.ask('claude'), `${w.d}/bin:${process.env.PATH}`);
      try {
        const pids = await l.started();
        assert.equal(pids.length, 3, 'the stub started its processes');
        process.kill(-l.child.pid, signal);
        assert.equal(await l.within(15000), 'exited', 'the wrapper ended when it was stopped');
        assert.deepEqual(await l.gone(pids), [], 'a process of the stopped run is still alive, running or frozen');
        assert.ok(fs.existsSync(c.file('timeout')), 'the stopped run is recorded');
      } finally { l.cleanup(); }
    });
  }

  // A wrapper stopped after its line finished has a finished run: the record of its exit stays
  // and no timeout is written over it. The sleep is made long so the wrapper is still in its loop.
  for (const mode of ['process group', 'listing']) test(`${sh}, ${mode}: a wrapper stopped after its line finished keeps the run's exit and records no timeout`, { timeout: 60000 }, async () => {
    const w = world(sh);
    fs.writeFileSync(path.join(w.d, 'bin', 'claude'), `#!/bin/sh\ncat > /dev/null\nsleep 0.3\nprintf '%s' '{"type":"result","session_id":"11111111-2222-4333-8444-555555555555","result":"claude answer"}'\n`, { mode: 0o755 });
    const c = consult(w, sh, '1-claude');
    const l = launch(w, sh, c.ask('claude', { edit: (b) => b.replaceAll('sleep 1', 'sleep 8') }), mode === 'listing' ? listingOnlyPath(w) : `${w.d}/bin:${process.env.PATH}`);
    try {
      const written = () => fs.existsSync(c.file('exit')) && fs.readFileSync(c.file('exit'), 'utf8').endsWith('\n');
      for (let i = 0; i < 100 && !written(); i += 1) await sleep(100);
      assert.equal(fs.readFileSync(c.file('exit'), 'utf8').trim(), '0', 'the line finished');
      assert.equal(l.child.exitCode, null, 'the wrapper is still in its loop when it is stopped');
      process.kill(l.child.pid, 'SIGTERM');
      assert.equal(await l.within(15000), 'exited');
      assert.equal(fs.readFileSync(c.file('exit'), 'utf8').trim(), '0');
      assert.ok(!fs.existsSync(c.file('timeout')), 'a finished run was recorded as timed out');
    } finally { l.cleanup(); }
  });

  // The setsid branch, on a machine that has perl too: perl is taken off PATH and setsid is a stub
  // that starts a group as the real one does.
  test(`${sh}, setsid: the deadline ends the whole tree through the group setsid started`, (t) => {
    const w = world(sh);
    fs.writeFileSync(path.join(w.d, 'bin', 'claude'), TERM_DEAF(w.d), { mode: 0o755 });
    const PATH = withSetsid(w);
    if (!PATH) { t.skip('no perl on this machine to build a setsid stub with'); return; }
    const c = consult(w, sh, '1-claude');
    go(w, sh, c.ask('claude', { edit: (b) => b.replaceAll('900', '3') }), { PATH });
    try {
      assert.ok(fs.existsSync(path.join(w.d, 'setsid.ran')), 'the setsid branch ran');
      assert.ok(fs.existsSync(c.file('timeout')), 'the timeout is recorded');
      spawnSync('sleep', ['3']);
      const pids = pidsIn(path.join(w.d, 'pids'));
      assert.equal(pids.length, 3, 'the stub started its processes');
      assert.deepEqual(pids.filter(alive), [], 'a process of the timed-out run is still alive, running or frozen');
      assert.ok(!fs.existsSync(path.join(w.d, 'late')));
      assert.ok(!fs.existsSync(c.file('exit')));
    } finally {
      for (const pid of pidsIn(path.join(w.d, 'pids'))) { try { process.kill(pid, 'SIGKILL'); } catch { /* already gone */ } }
    }
  });

  // With no pgrep either, only the line's own shell is in reach: the wrapper still returns at the
  // deadline and records it, and the line's shell is ended, so no late .exit. What the CLI started
  // escapes, as the skill says.
  test(`${sh}, listing without pgrep: the deadline still returns, records the timeout and ends the line's shell`, () => {
    const w = world(sh);
    fs.writeFileSync(path.join(w.d, 'bin', 'claude'), STUBS['a child that writes late'](w.d), { mode: 0o755 });
    const bin = listingOnlyPath(w);
    fs.rmSync(path.join(bin, 'pgrep'), { force: true });
    const c = consult(w, sh, '1-claude');
    const t0 = Date.now();
    go(w, sh, c.ask('claude', { edit: (b) => b.replaceAll('900', '3') }), { PATH: bin });
    try {
      assert.ok(Date.now() - t0 < 15000, 'the wrapper returned at its deadline');
      assert.ok(fs.existsSync(c.file('timeout')), 'the timeout is recorded');
      assert.ok(!fs.existsSync(c.file('exit')), 'the line\'s own shell was ended');
    } finally {
      for (const pid of pidsIn(path.join(w.d, 'pids'))) { try { process.kill(pid, 'SIGKILL'); } catch { /* already gone */ } }
    }
  });
}

test('the skill says when the timeout record is written, and the script names what it cannot reach', () => {
  const run = section(peers, 'Running a peer');
  assert.match(run, /`<run>\.timeout`, when the run outlives its deadline or its script is stopped/);
  const head = script('deadline.sh').split('\n').filter((l) => l.startsWith('#')).join(' ').replace(/ # /g, ' ');
  assert.match(head, /the last two listings are kept/, 'the listing fallback when the wrapper is stopped through its group');
  assert.match(head, /the process tree is listed each second/);
  assert.match(head, /Neither file is left when this script is killed outright/);
});

test('a timed-out run stays dead: its record outranks a later .exit or .out, in every adoption path', () => {
  const live = section(peers, 'Live when');
  assert.match(live, /`<run>\.timeout`/);
  assert.match(live, /\.timeout[^\n]*dead[^\n]*whatever|whatever[^\n]*\.timeout/i);
  const s2 = skill.slice(skill.indexOf('## 2.'), skill.indexOf('## 3.'));
  assert.match(s2, /`\.out`[^\n]*(never|no)[^\n]*`\.timeout`|`\.timeout`[^\n]*never[^\n]*`\.out`/i);
  const s4 = skill.slice(skill.indexOf('## 4.'), skill.indexOf('## 5.'));
  assert.match(s4, /Deadline/);
  assert.match(s4, /foreground[^\n]*deadline|deadline[^\n]*foreground/i);
  assert.match(s4, /`\.timeout`/);
});

test('a background task that ended with neither an .exit nor a .timeout file is a dead launch, never waited on', () => {
  assert.match(skill, /ended with neither an `\.exit` nor a `\.timeout` file[^\n]*dead launch/i);
  assert.match(peers, /all hold: `\.exit` is `0`;[^\n]*Anything else is dead/, 'and nothing without an .exit counts');
});

test('the topic is fixed at the chat\'s first consult and names its peers for their life', () => {
  assert.match(skill, /first consult/i);
  assert.match(skill, /never (changes|rewritten|overwritten)/i);
  assert.doesNotMatch(skill, /tell the directories apart/);
  assert.doesNotMatch(skill, /on the same topic/);
});

test('an unset host session id never merges chats: the key needs a non-empty id', () => {
  assert.match(skill, /empty[^\n]*<tool>-<uuid>|<tool>-<uuid>[^\n]*empty/i);
});

test('no peer allowlist runs git status, which can take index.lock in the live checkout', () => {
  for (const doc of [peers, script('ask.sh'), read('skills/pr-review/PEERS.md')]) assert.doesNotMatch(doc, /Bash\(git status:\*\)/);
});

test('a fresh claude id is pending until its run is live, and a dead fresh run clears it', () => {
  assert.match(skill, /"started": null/);
  assert.match(skill, /pending/i);
  assert.match(skill, /dead fresh run[^\n]*clear/i);
});

test('a configured peer list still skips the host, and PEERS says so once', () => {
  assert.doesNotMatch(peers, /replaces the peer rule/);
  assert.match(section(peers, 'Peers'), /configured list/);
});

test('the session directory is made owner-only before the first file is written into it', () => {
  const s2 = skill.slice(skill.indexOf('## 2.'), skill.indexOf('## 3.'));
  assert.match(s2, /before (you write|writing) (anything|the first file)[^\n]*`session-dir\.sh <host>`/i);
});

// The setup prints the directory it made private, so the file tool writes into that
// same absolute path rather than one the host works out on its own. From a linked worktree that
// path is under the shared git common dir, not the worktree's own .git file.
for (const sh of shells) {
  test(`${sh}: the setup prints the owner-only directory it made, from a linked worktree too`, () => {
    const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'consult-setup-')));
    try {
      const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
      const repo = path.join(d, 'repo');
      spawnSync('git', ['init', '-q', repo], { env });
      spawnSync('git', ['-C', repo, 'commit', '-q', '--allow-empty', '-m', 'x'], { env });
      const linked = path.join(d, 'linked');
      assert.equal(spawnSync('git', ['-C', repo, 'worktree', 'add', '-q', '--detach', linked], { env }).status, 0);
      const want = path.join(repo, '.git', 'devkit', 'consult-peers', 'claude-x');
      for (const cwd of [repo, linked]) {
        const r = spawnSync(sh, [path.join(SCRIPTS, 'session-dir.sh'), 'claude-x'], { cwd, env, encoding: 'utf8' });
        assert.equal(r.status, 0, r.stderr);
        assert.equal(r.stdout, `${want}\n`);
        assert.equal(fs.statSync(want).mode & 0o777, 0o700);
      }
    } finally {
      fs.rmSync(d, { recursive: true, force: true });
    }
  });
}

test('agy is the one CLI that gets the prompt file\'s path as text, and the docs say so', () => {
  assert.doesNotMatch(skill, /each line in PEERS\.md reads the file/);
  assert.match(section(peers, 'agy'), /agy gets only the prompt file's path/);
});

test('the host\'s own fallback waits past the wrapper', () => {
  const live = section(peers, 'Live when');
  assert.match(live, /17 minutes/);
  assert.match(script('deadline.sh'), /date \+%s/, 'the wrapper measures wall time, not loop turns');
});

// D-22: naming the host's own CLI is not enough; the section must also say to run it anyway.
test('every site that tells a Claude-only machine how to get a peer says to run the host\'s CLI anyway', () => {
  const rule = section(peers, 'Peers');
  assert.match(rule.slice(rule.indexOf('With none left')), /run it anyway/);
  const setup = read('share/workflow-setup.md');
  const consult = setup.slice(setup.indexOf('### consult-peers'), setup.indexOf('### review-rules'));
  assert.match(consult.slice(consult.indexOf('Claude-only')), /run it anyway/);
});

// A peer devkit doesn't know is written from the reference's example, so the example has to hold what *Live when* asks for.
for (const sh of shells) {
  test(`${sh}: the reference's consult block for a peer of the user's own gives a live run, first turn and resume`, () => {
    const setup = read('share/workflow-setup.md');
    const block = setup.slice(setup.indexOf('### acme-review, for consults')).split('\n````')[0];
    const first = block.match(/```bash\n([^]*?)\n *```/)[1].trim();
    const [, flag, afterFlag] = block.match(/Resume: the same line with `([^`]+)` after `([^`]+)`/);
    const [, idKey] = block.match(/Session id: `(\w+)` in the JSON in `<run>\.out`/);
    const [, answerKey] = block.match(/Answer: `(\w+)` in the same JSON/);
    const w = world(sh);
    fs.writeFileSync(path.join(w.d, 'bin', 'acme-review'),
      `#!/bin/sh\nprintf '%s\\n' "$@" > "${w.d}/acme.args"\ncat > "${w.d}/acme.stdin"\nprintf '%s\\n' '${JSON.stringify({ [idKey]: ID, [answerKey]: 'acme answer' })}'\n`, { mode: 0o755 });
    for (const [run, line] of [['1-acme-review', first], ['2-acme-review', first.replace(afterFlag, `${afterFlag} ${flag}`)]]) {
      const c = consult(w, sh, run);
      const r = go(w, sh, c.wrap, { input: `${line.replaceAll('<run>', run).replaceAll('<id>', ID)}\n` });
      assert.equal(r.status, 0, r.stderr);
      assert.equal(fs.readFileSync(c.file('exit'), 'utf8').trim(), '0');
      assert.deepEqual(JSON.parse(fs.readFileSync(c.file('out'), 'utf8')), { [idKey]: ID, [answerKey]: 'acme answer' });
      assert.equal(fs.readFileSync(path.join(w.d, 'acme.stdin'), 'utf8'), PROMPT);
      assert.equal(fs.readFileSync(path.join(w.d, 'acme.args'), 'utf8').includes(ID), run.startsWith('2'), 'only a resume names the session');
    }
    assert.ok(!w.pwned());
  });

  test(`${sh}: the reference's line for another account names a folder the shell finds`, () => {
    const [, line] = read('share/workflow-setup.md').match(/run (export CODEX_HOME="[^`]*") in the same shell call\.`/);
    const r = spawnSync(sh, ['-c', `${line.replace(/<[^>]*>/, '.codex_work')}; printf '%s' "$CODEX_HOME"`], { env: { ...process.env, HOME: tmp }, encoding: 'utf8' });
    assert.equal(r.stdout, path.join(tmp, '.codex_work'));
  });
}

test('setup-devkit asks the advisor question only where a none section leaves room for its line', () => {
  const setupSkill = read('skills/setup-devkit/SKILL.md');
  const one = setupSkill.slice(setupSkill.indexOf('**With one `peers` section**')).split('\n\n')[0];
  assert.match(one, /After `none`, skip the advisor question/);
  const two = setupSkill.slice(setupSkill.indexOf('Then ask the same of **`consult-peers`**')).split('\n\n')[0];
  assert.match(two, /\*\*The advisor question\*\*[^:]*unless the section[^:]* is `none`:/);
});

// US-7, D-9: planning and grilling never assume the user has seen a concept, file, rule or decision.
for (const rel of ['share/planner/rounds.md', 'skills/grilling/SKILL.md']) {
  test(`${rel} gives a background line for anything the user hasn't seen`, () => {
    const doc = read(rel);
    assert.match(doc, /background line/i);
    assert.match(doc, /hasn't seen/);
    assert.match(doc, /one line/i);
  });

  test(`${rel} points at /consult-peers for a second reading`, () => {
    assert.match(read(rel), /\/consult-peers/);
  });
}

// P-1 (#93), widened at the user's request: the host's own advisor as an extra reading, on by a setting,
// for one consult by a flag or a skill's step, or by the agent's judgment.
test('the advisor is on by a setting, for one consult by --with-advisor, or by the agent\'s judgment, beside the peers or alone', () => {
  const adv = section(skill, 'Advisor');
  assert.match(adv, /`Advisor: on` line in the `consult-peers` section/, 'the setting');
  assert.doesNotMatch(adv, /built-in default doesn't ask it/, 'the built-in default no longer rules it out');
  assert.match(adv, /`\/consult-peers --with-advisor`/, 'the flag');
  assert.match(adv, /\*\*On by your judgment:\*\*/, 'the agent\'s judgment');
  assert.match(adv, /It is on for a consult in three ways:\n\n- \*\*On for every consult:\*\*[^\n]*\n- \*\*On for this consult only:\*\*[^\n]*\n- \*\*On by your judgment:\*\*[^\n]*\n\n/, 'the three ways stand as their own list');
  assert.doesNotMatch(adv, /\*\*This consult only:\*\*/, 'no label that echoes On for this consult only');
  assert.match(adv, /When the setting is already on, the flag is a no-op and the advisor runs as usual\./);
  assert.match(adv, /The next consult goes back to the setting\./, 'the flag lasts one consult');
  assert.match(adv, /one more reading beside the peers, or the only reading when no peer runs \(§1\)\./);
  assert.doesNotMatch(adv, /never counted as a peer/, 'the advisor may count as a peer');
  assert.doesNotMatch(adv, /never replaces a peer/, 'answering alone is not ruled out');
  assert.match(adv, /Claude Code's `advisor` tool/, 'names Claude Code\'s advisor tool as the example');
});

test('a section holding only the advisor line keeps the built-in peers', () => {
  const adv = section(skill, 'Advisor');
  assert.match(adv, /only `Advisor: on` keeps the built-in peers/);
  const setup = read('share/workflow-setup.md');
  const consult = setup.slice(setup.indexOf('### consult-peers'), setup.indexOf('### followups'));
  assert.match(consult, /^## consult-peers\n\nAdvisor: on\n/m, 'shows the advisor-only section');
});

test('a none section switches the peers off and never blocks the flag: the flag still runs the advisor alone', () => {
  // The advisor is the host's, not devkit's: no section can refuse the flag. Pin the rule wherever it is stated.
  const step1 = section(skill, '1. Peers');
  const adv = section(skill, 'Advisor');
  const setup = read('share/workflow-setup.md');
  const consult = setup.slice(setup.indexOf('### consult-peers'), setup.indexOf('### followups'));
  const setupSkill = read('skills/setup-devkit/SKILL.md');
  const setupPara = setupSkill.slice(setupSkill.indexOf('Then ask the same of **`consult-peers`**'));
  const setupConsult = setupPara.slice(0, setupPara.indexOf('\n\n'));
  assert.ok(setupConsult.length > 0, 'setup-devkit has its consult-peers paragraph');
  for (const [name, text] of [['§1', step1], ['Advisor', adv], ['workflow-setup', consult], ['setup-devkit', setupConsult]]) {
    assert.doesNotMatch(text, /switch(es)? (consulting|the advisor) off/, `${name} must not say none switches consulting or the advisor off`);
    assert.match(text, /`none`[^.]*the peers (are )?off/, `${name} says none switches the peers off`);
    assert.match(text, /`none`[^\n]*`(\/consult-peers )?--with-advisor`[^\n]*\bstill (runs|asks)\b[^\n]*\balone\b/, `${name} says the flag still runs the advisor alone under none`);
  }
  assert.match(adv, /the advisor belongs to the host, not to devkit\. A `none` section switches the peers off:/, 'the host owns the advisor; none switches only the peers off');
  assert.doesNotMatch(adv, /never refuse it for one consult/, 'the refusal rule is said once, in the No section\'s instructions sentence');
  assert.doesNotMatch(adv, /Config only turns it on/, 'a higher layer\'s none does end the every-consult setting');
  assert.equal(adv.split('never blocks the flag').length - 1, 1, 'said once');
  assert.match(adv, /`none` never blocks the flag/);
  assert.doesNotMatch(adv, /switches the peers off, never the advisor/, 'a higher layer\'s none does stop the every-consult setting');
  assert.doesNotMatch(adv, /leaves it off/, 'no second sense of off');
});

test('no section\'s instructions can refuse --with-advisor, and §1 says so where it says to follow them', () => {
  assert.match(section(skill, 'Advisor'), /No section's instructions can refuse the flag, or a skill's step that asks for the advisor, either\./);
  const step1 = section(skill, '1. Peers');
  assert.match(step1, /If it prints instructions, follow them exactly: they may name the peers, replace their lines in PEERS\.md or turn the advisor on, but never refuse `--with-advisor` or a skill's step that asks for the advisor \(\*Advisor\*\)\./);
  assert.equal(step1.split('(*Advisor*)').length - 1, 2, 'once in the instructions line, once in Advisor alone');
  assert.match(section(skill, 'Advisor'), /with `none`, `--with-advisor` or a skill's step that asks for the advisor still runs the advisor, alone/, 'under none, both per-consult triggers');
});

test('the advisor-alone path is written once, with the host guard, and both no-peer routes point at it', () => {
  const step1 = section(skill, '1. Peers');
  assert.match(step1, /If the body is `none`, the peers are off and no peer runs; `--with-advisor` or a skill's step that asks for the advisor still runs the advisor, alone: see \*Advisor alone\* below\./);
  assert.match(step1, /No peer left →[^\n]*\*Advisor alone\*/);
  const alone = step1.slice(step1.indexOf('**Advisor alone.**'));
  assert.equal(skill.split('**Advisor alone.**').length - 1, 1, 'exactly one Advisor alone paragraph');
  assert.match(alone, /With the advisor on \(the setting, `--with-advisor` or a skill's step that asks for it\) and the host has no advisor/, 'the explicit triggers');
  assert.match(alone, /a `none` body, or none left/);
  assert.match(step1, /No peer left → unless the advisor answers alone \(\*Advisor alone\*\), say which CLIs are missing or excluded and how to add one \(PEERS\.md \*Peers\*\), and stop\. When your judgment opened \*Advisor alone\*, still name the missing CLIs and how to add one, in one line\./, 'the setting and the flag keep Advisor alone as it was; only the judgment route adds the hint');
  assert.match(alone, /the advisor is on for this consult \(\*Advisor\*\) and the host has one/);
  assert.match(alone, /the host has no advisor[^.]*stop/, 'flag on a host with no advisor stops');
  assert.match(section(skill, 'Advisor'), /with no peer either, stop \(§1\)/);
});

test('the flag leaves every peer as it is', () => {
  assert.match(section(skill, 'Advisor'), /The flag changes no peer lines/);
});

test('the advisor saw the host chat, is called once the peers are out, and is labelled in the answer', () => {
  const launch = section(skill, '4. Launch and wait');
  assert.match(launch, /after every peer is launched and before you read any of this consult's peer answers/);
  assert.match(launch, /restated question is not a peer answer/, 'restating the question is allowed while peers are out');
  assert.match(launch, /`advisor`/, 'the status line lists the advisor');
  assert.match(launch, /no session file entry, no prompt file and no deadline wrapper/);
  assert.match(section(skill, 'Advisor'), /not an independent reading/i);
  const answer = section(skill, '5. Answer once');
  assert.match(answer, /labelled `advisor \(saw this chat\)`[^.]*counts as one of the readings, like a peer, but not an independent one/);
  assert.doesNotMatch(answer, /never counted as a peer/);
  assert.doesNotMatch(skill, /kept apart from the peers/, 'one answer format, not two');
});

test('a host without an advisor says so in one line and consults the peers', () => {
  assert.match(section(skill, 'Advisor'), /A host with no advisor:\*\* say so in one line and consult the peers as usual; with no peer either, stop \(§1\)\. Never assume/);
});

test('with no peer left and the advisor on, the advisor answers alone, outside git too, and PEERS agrees', () => {
  const peersStep = section(skill, '1. Peers');
  assert.match(peersStep, /the advisor answers alone/);
  assert.match(peersStep, /no session directory[^.]*outside a git repository too/);
  assert.match(peersStep, /no session-file line/);
  assert.match(section(skill, '2. The session file'), /Outside a git repository[^.]*unless the advisor answers alone/);
  const none = section(peers, 'Peers');
  assert.match(none.slice(none.indexOf('With none left')), /an `Advisor: on` line for the host's advisor, on a host that has one/, 'names the advisor as a fix, where there is one');
  assert.match(none.slice(none.indexOf('With none left')), /unless SKILL\.md §1 \*Advisor alone\* applies \(the advisor is on and the host has one\)/, 'and does not stop when it applies, host guard included');
});

test('the config docs and setup-devkit offer the advisor setting', () => {
  const setup = read('share/workflow-setup.md');
  const consult = setup.slice(setup.indexOf('### consult-peers'), setup.indexOf('### followups'));
  assert.match(consult, /`Advisor: on`/);
  assert.match(consult, /`\/consult-peers --with-advisor`/);
  assert.match(consult, /at every consult: beside the peers, or alone when no peer runs/);
  assert.match(read('README.md'), /beside the peers, or alone when no peer runs/);
  assert.match(read('README.md'), /`--with-advisor` asks the host's advisor too, or alone when no peer runs \|/, 'the command table too');
  assert.doesNotMatch(read('README.md'), /`--with-advisor` adds the host's advisor/);
  assert.match(read('skills/setup-devkit/SKILL.md'), /whether to turn on the host's advisor for every consult \(an `Advisor: on` line\)/);
});

// Follow-up to #101: the hand-editing template shows the advisor line in its consult-peers section,
// as a setting (a section body holds instructions only; advice to the author belongs in the preamble).
test('workflow.example.md shows the Advisor: on line under consult-peers', () => {
  assert.match(section(read('workflow.example.md'), 'consult-peers'), /^Advisor: on$/m);
});

// The user's decision (fix/advisor-as-peer): within a consult the advisor may count as a peer, the agent may ask it
// when warranted, and consult-peers never tells the harness how to use its advisor. Pinned in every file that
// states the advisor rules.
const advisorRuleTexts = () => {
  const setup = read('share/workflow-setup.md');
  const setupSkill = read('skills/setup-devkit/SKILL.md');
  const setupPara = setupSkill.slice(setupSkill.indexOf('Then ask the same of **`consult-peers`**'));
  const readme = read('README.md');
  const readmePara = readme.slice(readme.indexOf('`/consult-peers` reads its own machine-only section'));
  return [
    ['SKILL Advisor', section(skill, 'Advisor')],
    ['workflow-setup', setup.slice(setup.indexOf('### consult-peers'), setup.indexOf('### followups'))],
    ['setup-devkit', setupPara.slice(0, setupPara.indexOf('\n\n'))],
    ['README', readmePara.slice(0, readmePara.indexOf('\n\n'))],
  ];
};

test('the advisor may count as a peer: one of the readings, like a peer', () => {
  for (const [name, text] of advisorRuleTexts()) {
    assert.ok(text.length > 0, `${name} found`);
    assert.match(text, /counts as one of (the|its) readings, like a peer/, `${name} says the advisor counts as a reading like a peer`);
    assert.doesNotMatch(text, /never counted as a peer|doesn't ask it/, `${name} keeps no old wording`);
  }
  for (const [name, text] of advisorRuleTexts().filter(([label]) => label !== 'SKILL Advisor')) {
    assert.match(text, /never under a `none` section, which only the flag or a skill's step opens/, `${name} says the flag still opens none`);
  }
  assert.match(section(skill, 'Advisor'), /stand beside the `claude` CLI \(when a section runs the host's own CLI, PEERS\.md \*Peers\*\) as a second adversarial reading/, 'the one-CLI example, with how to get it');
});

test('the agent may ask the advisor when it judges it warranted, and the status line names it', () => {
  for (const [name, text] of advisorRuleTexts()) {
    assert.match(text, /may ask it (for this consult )?when (you|it) judges? it warranted/, `${name} says the agent may ask it when warranted`);
    assert.match(text, /never (opens a|under a) `none`/, `${name} says judgment never opens a none section`);
  }
  const adv = section(skill, 'Advisor');
  assert.match(adv, /\*\*On by your judgment:\*\*/);
  assert.match(adv, /no peer or only one peer is launched/, 'the example');
  assert.match(adv, /Judge it once, at launch, from the peers launched; the call follows §4's timing, never after you have read any of this consult's peer answers\./, 'judgment never licenses a late call');
  assert.match(adv, /the host has an advisor/);
  assert.match(adv, /The status line \(§4\) names it as usual, so the user sees it ran\./);
  assert.match(adv, /Judgment never opens a `none` body: only the flag or a skill's step does, and with neither, consulting stays off \(§1\)\./, 'judgment never overrides an explicit none');
});

test('consult-peers never tells the harness how to use its advisor', () => {
  for (const [name, text] of advisorRuleTexts()) {
    assert.match(text, /never turns the harness's advisor off/, `${name} says it never turns the harness's advisor off`);
    assert.match(text, /never changes how or when the harness uses it outside the consult/, `${name} says it never changes the harness's own use`);
  }
  assert.match(section(skill, 'Advisor'), /\*\*The harness keeps its advisor:\*\* this skill decides only whether this consult asks the advisor/);
});
