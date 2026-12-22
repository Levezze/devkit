// Behaviour pins for skills/consult-peers: the rules a consult must keep, and its launch lines
// run against stub CLIs, so the documented commands and these tests can't drift apart.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';

const read = (rel) => fs.readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const skill = read('skills/consult-peers/SKILL.md');
const peers = read('skills/consult-peers/PEERS.md');

function section(doc, heading) {
  const start = doc.indexOf(`\n## ${heading}\n`);
  assert.ok(start >= 0, `has a ## ${heading} section`);
  const end = doc.indexOf('\n## ', start + 1);
  return doc.slice(start, end < 0 ? undefined : end);
}

function blocks(doc) {
  return [...doc.matchAll(/```bash\n([\s\S]*?)```/g)].map((m) => m[1]);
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
  for (const block of blocks(peers)) assert.doesNotMatch(block, /<question>|<quotes>/);
});

test('a missing prompt file launches nothing, and the setup fails closed outside git', () => {
  const [setup] = blocks(section(peers, 'Session directory'));
  const d = fs.mkdtempSync(path.join(tmp, 'nogit-'));
  const r = spawnSync('sh', ['-c', `${setup.replaceAll('<host>', 'claude-x')} echo RAN`], { cwd: d, encoding: 'utf8', env: { ...process.env, GIT_CEILING_DIRECTORIES: d } });
  assert.doesNotMatch(r.stdout, /RAN/);
  assert.match(blocks(section(peers, 'agy'))[0], /^\{ \[ -s "\$D\/<run>\.md" \] && agy /);
});

// Each host session gets its own peers: two chats on one plan never share a peer's session.
test('peers belong to the host session, not to a topic another chat can share', () => {
  const [setup] = blocks(section(peers, 'Session directory'));
  assert.match(setup, /consult-peers\/<host>"/);
  assert.doesNotMatch(setup, /<topic>/);
  assert.match(skill, /`<host>`/);
  assert.match(skill, /CLAUDE_CODE_SESSION_ID/);
  assert.match(skill, /its own peers/i);
});

test('sessions live under the git common dir, never /tmp', () => {
  assert.match(skill, /--git-common-dir/);
  assert.match(skill, /sessions\.json/);
  assert.doesNotMatch(skill, /\/tmp\//);
});

test('every peer is named [peer]-<topic> and runs read-only', () => {
  assert.match(skill, /\[peer\]-<topic>/);
  const claude = section(peers, 'claude');
  assert.match(claude, /--permission-mode dontAsk/);
  assert.match(claude, /--setting-sources ""/);
  assert.match(claude, /--strict-mcp-config/);
  assert.match(section(peers, 'codex'), /-s read-only/);
  assert.match(section(peers, 'codex'), /sandbox_mode='"read-only"'/);
  assert.match(section(peers, 'agy'), /--mode plan --sandbox/);
});

test('a user can override codex\'s model and effort for one consultation, its retry included', () => {
  const model = section(peers, 'codex').split('\n').find((l) => l.startsWith('- **Model:**'));
  assert.ok(model, 'codex states its model');
  assert.match(model, /`-m`/, 'names the model flag to change');
  assert.match(model, /`model_reasoning_effort`/, 'names the effort setting to change');
  assert.match(model, /retry/, 'a dead resume\'s retry keeps the override');
  assert.match(model, /next consultation/, 'and the next consultation goes back to the default');
  assert.match(model, /whatever model and effort Codex's own config names, as in `pr-review`/, 'the default is the user\'s own Codex default');
  assert.doesNotMatch(section(peers, 'codex'), /gpt-/, 'no codex model is pinned');
});

// Measured: a resumed codex or claude session stays on the model it last ran on, so every resume line states the default itself.
test('an override lasts one consultation for every peer', () => {
  const rule = (cli) => section(peers, cli).split('\n').find((l) => l.startsWith('- **Model:**')) ?? '';
  for (const cli of ['claude', 'codex', 'agy']) {
    assert.match(rule(cli), /on every \w+ launch of that consultation, a dead resume's retry included/, `${cli}: every launch, the retry too`);
    assert.match(rule(cli), /next consultation/, `${cli}: what the next consultation does`);
  }
  assert.match(rule('claude'), /account's default/);
  assert.match(rule('claude'), /`--model default`/, 'claude\'s resume line undoes an override itself');
  assert.match(rule('codex'), /a resumed session keeps the model and effort it last ran on/);
  assert.match(rule('codex'), /the resume line always passes what the config names now/, 'whatever the session last ran on, config edits included');
  assert.match(rule('codex'), /config names no model or no effort[^.]*leave that flag out/, 'an unnamed setting has nothing to pass');
  assert.match(rule('codex'), /override of that setting[^.]*clear `session` and `started`[^.]*next consultation starts codex fresh/, 'so there an override must not outlive its consultation');
  for (const doc of [peers, skill]) assert.doesNotMatch(doc, /"override"|`override`/, 'no override state to keep or lose');
});

test('a codex session cleared after an override is never brought back from its output', () => {
  const rule = section(peers, 'codex').split('\n').find((l) => l.startsWith('- **Model:**')) ?? '';
  assert.match(rule, /Write the cleared id as `cleared` on the entry/, 'the file says which id was dropped');
  assert.match(rule, /or names one refused above, leave that flag out; after an override of that setting, clear/, 'a refused value can\'t undo an override either');
  assert.match(skill, /An entry may also carry `cleared`/, 'the file\'s format names the field');
  assert.match(skill, /never the id the entry names as `cleared`/, 'the recovery rule itself has the exception');
  assert.match(skill, /A newer run's id is recovered as usual/, 'only that id is barred, not every later one');
});

test('a codex session no flag can move back is accepted, not hidden', () => {
  const rule = section(peers, 'codex').split('\n').find((l) => l.startsWith('- **Model:**')) ?? '';
  assert.match(rule, /dropped from the config[^.]*stays on it/, 'an unnamed setting leaves the resumed session where it was');
  assert.match(rule, /That is accepted/);
});

// Measured on codex-cli 0.179.0: a first turn takes a trusted project's .codex/config.toml over the user's, so a
// resume that read only the user's file moved the session to another effort.
test('codex\'s model and effort come from the config a first turn would use', () => {
  const p = peers.split('\n').find((l) => l.startsWith('Placeholders, each filled')) ?? '';
  const at = ['`.codex/config.toml`', '`${CODEX_HOME:-$HOME/.codex}/config.toml`', '`/etc/codex/config.toml`'].map((f) => p.indexOf(f));
  assert.ok(at.every((i) => i >= 0), 'names the project, user and system files');
  assert.deepEqual(at, [...at].sort((x, y) => x - y), 'in the order Codex ranks them');
  assert.match(p, /each from the first of these files that names it/, 'the first file wins');
  assert.match(p, /only when Codex trusts the project/, 'an untrusted project\'s file is ignored, as Codex ignores it');
  assert.match(p, /this checkout's own entry decides, and only a checkout with none takes the repository's main one's/, 'a linked worktree inherits the main checkout\'s trust, but its own untrusted entry wins');
  assert.match(p, /when that first value is anything else, leave its flag out, and don't read the next file/, 'a refused value never falls through to a file the first turn did not use');
  assert.match(p, /applies no profile without `--profile`/, 'profiles are ruled out, not forgotten');
  assert.match(p, /Use a `<model>` or `<effort>` only when it is letters, digits and `\. _ - \/ :`/, 'a repository\'s file never puts shell syntax in the line');
});

test('the built-in peer set is every installed CLI minus the host\'s own', () => {
  const rule = section(peers, 'Peers');
  for (const cli of ['claude', 'codex', 'agy']) assert.match(rule, new RegExp(`\`${cli}\``));
  assert.match(rule, /host/i);
});

// The launch lines run with stub CLIs. The repository's path is hostile shell syntax, and the
// prompt holds $(...) and backticks: neither may run, and each stub must get the prompt intact.
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'consult-')));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const shells = ['bash', 'zsh'].filter((sh) => spawnSync(sh, ['-c', 'true']).status === 0);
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
  const run = (block, values) => {
    let s = block;
    for (const [k, v] of Object.entries(values)) s = s.replaceAll(k, v);
    return spawnSync(sh, ['-c', s], { cwd: repo, env: { ...env, PATH: `${d}/bin:${env.PATH}` }, encoding: 'utf8', input: '' });
  };
  const pwned = () => ['PWNED', 'PWNED2'].some((f) => fs.existsSync(path.join(d, f)) || fs.existsSync(path.join(repo, f)));
  return { d, repo, run, pwned };
}

const VALUES = { '<host>': 'claude-b8db694d-41f1-4135-ae2a-c36cef9d19dd', '<topic>': 'consult-peers', '<n>': '1', '<uuid>': '11111111-2222-4333-8444-555555555555', '<id>': '0199aaaa-bbbb-7ccc-8ddd-eeeeffff0000', '<model>': 'config-model', '<effort>': 'config-effort' };

for (const sh of shells) {
  for (const cli of ['codex', 'claude', 'agy']) {
    test(`${sh}: ${cli}'s first turn and resume take the prompt from its file, as data`, () => {
      const w = world(sh);
      const [setup] = blocks(section(peers, 'Session directory'));
      assert.match(setup, /&&\s*$/, 'the setup stops the line when the lookup fails');
      assert.equal(w.run(`${setup} true`, VALUES).status, 0);
      const dir = path.join(w.repo, '.git', 'devkit', 'consult-peers', 'claude-b8db694d-41f1-4135-ae2a-c36cef9d19dd');
      assert.ok(fs.statSync(dir).isDirectory(), 'the setup makes the session directory');
      fs.writeFileSync(path.join(dir, `1-${cli}.md`), PROMPT);
      const [first, resume] = blocks(section(peers, cli));
      for (const line of [first, resume]) {
        const r = w.run(setup + line, { ...VALUES, '<run>': `1-${cli}` });
        assert.equal(r.status, 0, r.stderr);
        const args = fs.readFileSync(path.join(w.d, `${cli}.args`), 'utf8');
        const stdin = fs.readFileSync(path.join(w.d, `${cli}.stdin`), 'utf8');
        if (cli === 'agy') {
          // agy -p reads no stdin, so it gets the prompt file's path; the user's words stay out of argv, where ps shows them.
          assert.ok(!args.includes(PROMPT.trim()), 'agy\'s argv holds none of the prompt');
          assert.ok(args.includes(path.join(dir, '1-agy.md')), 'agy\'s argv names its prompt file');
          const argv = args.split('\n');
          assert.ok(argv[argv.indexOf('-p') + 1].startsWith('[peer]-consult-peers '), 'agy\'s prompt starts with its name');
        } else assert.ok(stdin.includes(PROMPT.trim()), `${cli} got the prompt intact on stdin`);
        assert.ok(fs.readFileSync(path.join(dir, `1-${cli}.out`), 'utf8').includes('answer'));
        assert.equal(fs.readFileSync(path.join(dir, `1-${cli}.exit`), 'utf8').trim(), '0');
      }
      assert.match(fs.readFileSync(path.join(w.d, `${cli}.args`), 'utf8'), cli === 'agy' ? /--conversation/ : /resume/);
      assert.ok(!w.pwned(), 'the prompt or the repository path ran as shell');
      assert.equal(fs.statSync(dir).mode & 0o777, 0o700, 'the session directory is owner-only: it holds the user\'s words');
    });

    test(`${sh}: ${cli}'s lines launch nothing and write nothing when the setup fails`, () => {
      const w = world(sh);
      const [setup] = blocks(section(peers, 'Session directory'));
      const nogit = fs.mkdtempSync(path.join(w.d, 'nogit-'));
      for (const line of blocks(section(peers, cli))) {
        let s = setup + line;
        for (const [k, v] of Object.entries({ ...VALUES, '<run>': `1-${cli}` })) s = s.replaceAll(k, v);
        const r = spawnSync(sh, ['-c', s], { cwd: nogit, encoding: 'utf8', input: '', env: { ...process.env, PATH: `${w.d}/bin:${process.env.PATH}`, GIT_CEILING_DIRECTORIES: w.d } });
        assert.notEqual(r.status, 0, 'the failed lookup is the line\'s status');
        assert.doesNotMatch(r.stderr, /\.exit/, 'nothing tried to write an .exit file');
        assert.ok(!fs.existsSync(path.join(w.d, `${cli}.args`)), `${cli} never ran`);
      }
    });
  }
}

for (const sh of shells) {
  test(`${sh}: agy never runs on a missing or empty prompt file, first turn or resume`, () => {
    const w = world(sh);
    const [setup] = blocks(section(peers, 'Session directory'));
    w.run(`${setup} true`, VALUES);
    const dir = path.join(w.repo, '.git', 'devkit', 'consult-peers', VALUES['<host>']);
    for (const [i, line] of blocks(section(peers, 'agy')).entries()) {
      for (const empty of [true, false]) {
        const run = `${i}-${empty}-agy`;
        if (empty) fs.writeFileSync(path.join(dir, `${run}.md`), '');
        w.run(setup + line, { ...VALUES, '<run>': run });
        assert.ok(!fs.existsSync(path.join(w.d, 'agy.args')), `agy ran on a ${empty ? 'empty' : 'missing'} prompt file`);
        assert.notEqual(fs.readFileSync(path.join(dir, `${run}.exit`), 'utf8').trim(), '0', 'the run is dead, not live');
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
  for (const tool of ['sh', 'bash', 'zsh', 'git', 'mkdir', 'chmod', 'date', 'sleep', 'cat', 'pgrep']) {
    const r = spawnSync('sh', ['-c', `command -v ${tool}`], { encoding: 'utf8' });
    if (r.status === 0) fs.symlinkSync(r.stdout.trim(), path.join(bin, tool));
  }
  for (const f of fs.readdirSync(path.join(w.d, 'bin'))) fs.symlinkSync(path.join(w.d, 'bin', f), path.join(bin, f));
  return bin;
}

for (const sh of shells) {
  for (const mode of ['process group', 'listing']) {
    for (const [kind, stub] of Object.entries(STUBS)) {
      test(`${sh}, ${mode}: the deadline ends a run that outlives it (${kind}) and records the timeout`, () => {
        const w = world(sh);
        fs.writeFileSync(path.join(w.d, 'bin', 'claude'), stub(w.d), { mode: 0o755 });
        const [setup] = blocks(section(peers, 'Session directory'));
        const [deadline] = blocks(section(peers, 'Deadline'));
        assert.match(deadline, /<line>/);
        assert.match(deadline, /\b900\b/, 'the deadline is 15 minutes');
        w.run(`${setup} true`, VALUES);
        const dir = path.join(w.repo, '.git', 'devkit', 'consult-peers', VALUES['<host>']);
        fs.writeFileSync(path.join(dir, '1-claude.md'), PROMPT);
        const [first] = blocks(section(peers, 'claude'));
        let s = setup + deadline.replaceAll('<line>', first.trim()).replaceAll('900', '3');
        for (const [k, v] of Object.entries({ ...VALUES, '<run>': '1-claude' })) s = s.replaceAll(k, v);
        const PATH = mode === 'listing' ? listingOnlyPath(w) : `${w.d}/bin:${process.env.PATH}`;
        const t0 = Date.now();
        spawnSync(sh, ['-c', s], { cwd: w.repo, env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', PATH }, encoding: 'utf8', input: '' });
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
    test(`${sh}, ${mode}: a wrapper that is stopped ends its line too, and records it`, { timeout: 60000 }, async () => {
      const w = world(sh);
      fs.writeFileSync(path.join(w.d, 'bin', 'claude'), STUBS['a CLI and child that ignore TERM'](w.d), { mode: 0o755 });
      const [setup] = blocks(section(peers, 'Session directory'));
      const [deadline] = blocks(section(peers, 'Deadline'));
      w.run(`${setup} true`, VALUES);
      const dir = path.join(w.repo, '.git', 'devkit', 'consult-peers', VALUES['<host>']);
      fs.writeFileSync(path.join(dir, '1-claude.md'), PROMPT);
      const [first] = blocks(section(peers, 'claude'));
      let s = setup + deadline.replaceAll('<line>', first.trim());
      for (const [k, v] of Object.entries({ ...VALUES, '<run>': '1-claude' })) s = s.replaceAll(k, v);
      const PATH = mode === 'listing' ? listingOnlyPath(w) : `${w.d}/bin:${process.env.PATH}`;
      const child = spawn(sh, ['-c', s], { cwd: w.repo, env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', PATH }, detached: true, stdio: 'ignore' });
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

  test(`${sh}: a run inside its deadline records no timeout, and a failed setup still launches nothing`, () => {
    const w = world(sh);
    const [setup] = blocks(section(peers, 'Session directory'));
    const [deadline] = blocks(section(peers, 'Deadline'));
    w.run(`${setup} true`, VALUES);
    const dir = path.join(w.repo, '.git', 'devkit', 'consult-peers', VALUES['<host>']);
    fs.writeFileSync(path.join(dir, '1-codex.md'), PROMPT);
    const [first] = blocks(section(peers, 'codex'));
    const r = w.run(setup + deadline.replaceAll('<line>', first.trim()), { ...VALUES, '<run>': '1-codex' });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(fs.readFileSync(path.join(dir, '1-codex.exit'), 'utf8').trim(), '0');
    assert.ok(!fs.existsSync(path.join(dir, '1-codex.timeout')));
    assert.ok(!w.pwned(), 'the prompt or the repository path ran as shell');

    const nogit = fs.mkdtempSync(path.join(w.d, 'nogit-'));
    let s = setup + deadline.replaceAll('<line>', first.trim());
    for (const [k, v] of Object.entries({ ...VALUES, '<run>': '2-codex' })) s = s.replaceAll(k, v);
    fs.rmSync(path.join(w.d, 'codex.args'));
    const f = spawnSync(sh, ['-c', s], { cwd: nogit, encoding: 'utf8', input: '', env: { ...process.env, PATH: `${w.d}/bin:${process.env.PATH}`, GIT_CEILING_DIRECTORIES: w.d } });
    assert.notEqual(f.status, 0, 'the failed lookup is the call\'s status');
    assert.doesNotMatch(f.stderr, /\.exit|\.timeout/, 'nothing tried to write a record');
    assert.ok(!fs.existsSync(path.join(w.d, 'codex.args')), 'codex never ran');
  });
}

// --- the wrapper's stops, signals, branches and odd lines ---

const ENV = (PATH) => ({ ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', PATH });
// The session directory with <run>'s prompt in it, and the wrapper around `line` for that run.
function consult(w, run) {
  const [setup] = blocks(section(peers, 'Session directory'));
  w.run(`${setup} true`, VALUES);
  const dir = path.join(w.repo, '.git', 'devkit', 'consult-peers', VALUES['<host>']);
  fs.writeFileSync(path.join(dir, `${run}.md`), PROMPT);
  const wrap = (line, edit = (b) => b) => {
    let s = setup + edit(blocks(section(peers, 'Deadline'))[0]).replaceAll('<line>', line.trim());
    for (const [k, v] of Object.entries({ ...VALUES, '<run>': run })) s = s.replaceAll(k, v);
    return s;
  };
  return { dir, wrap, file: (ext) => path.join(dir, `${run}.${ext}`) };
}
// The wrapper started on its own, as a harness starts a tool call: a session of its own, so a
// signal can go to it alone or to its group.
function launch(w, sh, script, PATH) {
  const child = spawn(sh, ['-c', script], { cwd: w.repo, env: ENV(PATH), detached: true, stdio: 'ignore' });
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
  // A configured peer's line is any shell text. Read inside a command substitution, a `case` in it
  // (an unmatched parenthesis) stopped old shells (bash 3.2, macOS's own) parsing the wrapper.
  test(`${sh}: the wrapper takes a line that holds a case, a quote and a backtick`, () => {
    const w = world(sh);
    const c = consult(w, '1-claude');
    const r = spawnSync(sh, ['-c', c.wrap('{ case "it\'s" in *s) : \'`\' ;; esac; echo 0 > "$D/<run>.exit"; }')], { cwd: w.repo, env: ENV(`${w.d}/bin:${process.env.PATH}`), encoding: 'utf8', input: '' });
    assert.equal(r.status, 0, r.stderr);
    assert.doesNotMatch(r.stderr, /syntax error|unexpected/);
    assert.equal(fs.readFileSync(c.file('exit'), 'utf8').trim(), '0');
    assert.ok(!fs.existsSync(c.file('timeout')));
  });

  // The wrapper is pasted into the host's own shell, aliases included.
  test(`${sh}: the wrapper reads its line with the real cat in a shell that aliases cat`, () => {
    const w = world(sh);
    const c = consult(w, '1-codex');
    const [first] = blocks(section(peers, 'codex'));
    // Sourced, so each shell parses the wrapper with the alias already defined (zsh parses a -c string before it runs any of it).
    fs.writeFileSync(path.join(w.d, 'wrapped.sh'), `cat > '${w.d}/canary' < /dev/null\n${c.wrap(first)}\n`);
    const aliased = `shopt -s expand_aliases 2> /dev/null\nalias cat='echo ALIASED'\n. '${w.d}/wrapped.sh'`;
    const r = spawnSync(sh, ['-c', aliased], { cwd: w.repo, env: ENV(`${w.d}/bin:${process.env.PATH}`), encoding: 'utf8', input: '' });
    assert.equal(fs.readFileSync(path.join(w.d, 'canary'), 'utf8').trim(), 'ALIASED', 'the alias is in force in the shell the wrapper runs in');
    assert.equal(r.status, 0, r.stderr);
    assert.equal(fs.readFileSync(c.file('exit'), 'utf8').trim(), '0');
    assert.ok(fs.readFileSync(path.join(w.d, 'codex.stdin'), 'utf8').includes(PROMPT.trim()), 'codex got the prompt: the line ran as written');
  });

  // Every CLI's lines, first turn and resume, inside the wrapper, from the hostile repository path.
  for (const cli of ['codex', 'claude', 'agy']) {
    test(`${sh}: ${cli}'s lines run inside the wrapper as they do bare, the path and prompt as data`, () => {
      const w = world(sh);
      const c = consult(w, `1-${cli}`);
      const lines = blocks(section(peers, cli)).slice(0, 2);
      for (const line of lines) {
        for (const f of [c.file('exit'), c.file('out'), path.join(w.d, `${cli}.args`), path.join(w.d, `${cli}.stdin`)]) fs.rmSync(f, { force: true });
        const r = spawnSync(sh, ['-c', c.wrap(line)], { cwd: w.repo, env: ENV(`${w.d}/bin:${process.env.PATH}`), encoding: 'utf8', input: '' });
        assert.equal(r.status, 0, r.stderr);
        assert.equal(fs.readFileSync(c.file('exit'), 'utf8').trim(), '0');
        assert.ok(fs.readFileSync(c.file('out'), 'utf8').includes('answer'));
        assert.ok(!fs.existsSync(c.file('timeout')));
        const args = fs.readFileSync(path.join(w.d, `${cli}.args`), 'utf8');
        if (cli === 'agy') {
          assert.ok(!args.includes(PROMPT.trim()), 'agy\'s argv holds none of the prompt');
          assert.ok(args.includes(c.file('md')), 'agy\'s argv names its prompt file');
        } else assert.ok(fs.readFileSync(path.join(w.d, `${cli}.stdin`), 'utf8').includes(PROMPT.trim()), `${cli} got the prompt intact on stdin`);
        if (line === lines[1]) assert.match(args, cli === 'agy' ? /--conversation/ : /resume/, 'the second line is the resume, flags intact');
        if (cli === 'codex' && line === lines[1]) assert.ok(args.split('\n').includes('sandbox_mode="read-only"'), 'codex\'s quoted sandbox setting reached it as one argument');
        if (cli === 'codex') {
          // The same default as pr-review's codex line: the user's own Codex config picks the model and effort.
          const a = args.split('\n');
          if (line === lines[1]) {
            assert.equal(a[a.indexOf('-m') + 1], 'config-model', 'a resumed codex returns to the config\'s model');
            assert.ok(a.includes('model_reasoning_effort="config-effort"'), 'and to its effort');
          } else {
            assert.ok(!a.includes('-m') && !a.includes('--model'), 'a fresh codex session gets no model flag');
            assert.ok(!args.includes('model_reasoning_effort'), 'and no effort setting');
          }
        }
        if (cli === 'claude') {
          const a = args.split('\n');
          if (line === lines[1]) assert.equal(a[a.indexOf('--model') + 1], 'default', 'a resumed claude returns to the account\'s default model');
          else assert.ok(!a.includes('--model'), 'a fresh claude session is on it already');
        }
        if (cli === 'agy') {
          // agy is the one peer pinned, to the model and effort pr-review pins.
          const a = args.split('\n');
          assert.equal(a[a.indexOf('--model') + 1], 'gemini-4-neon-high', 'agy runs on Gemini 4 Neon, first turn and resume');
          assert.equal(a[a.indexOf('--effort') + 1], 'high', 'at high effort');
        }
      }
      assert.ok(!w.pwned(), 'the prompt or the repository path ran as shell');
    });
  }

  // A signal to the wrapper alone must not wait for the loop's sleep: a host that follows TERM
  // with KILL inside a second would end the wrapper before it ended its line. The sleep is made
  // long here so that waiting it out is seen.
  test(`${sh}: a wrapper stopped by a signal to itself alone ends its line at once`, { timeout: 60000 }, async () => {
    const w = world(sh);
    fs.writeFileSync(path.join(w.d, 'bin', 'claude'), TERM_DEAF(w.d), { mode: 0o755 });
    const c = consult(w, '1-claude');
    const l = launch(w, sh, c.wrap(blocks(section(peers, 'claude'))[0], (b) => b.replaceAll('sleep 1', 'sleep 8')), `${w.d}/bin:${process.env.PATH}`);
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
  test(`${sh}, listing: a wrapper stopped through its group still ends a CLI that ignores TERM`, { timeout: 60000 }, async () => {
    const w = world(sh);
    fs.writeFileSync(path.join(w.d, 'bin', 'claude'), TERM_DEAF(w.d), { mode: 0o755 });
    const c = consult(w, '1-claude');
    const pg = loggingPgrep(w);
    const l = launch(w, sh, c.wrap(blocks(section(peers, 'claude'))[0]), pg.bin);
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
  test(`${sh}, listing: a group signal that lands during a listing does not lose the one before it`, { timeout: 60000 }, async () => {
    const w = world(sh);
    fs.writeFileSync(path.join(w.d, 'bin', 'claude'), TERM_DEAF(w.d), { mode: 0o755 });
    const c = consult(w, '1-claude');
    const pg = loggingPgrep(w);
    const l = launch(w, sh, c.wrap(blocks(section(peers, 'claude'))[0]), pg.bin);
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
      const c = consult(w, '1-claude');
      const l = launch(w, sh, c.wrap(blocks(section(peers, 'claude'))[0]), `${w.d}/bin:${process.env.PATH}`);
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
    const c = consult(w, '1-claude');
    const l = launch(w, sh, c.wrap(blocks(section(peers, 'claude'))[0], (b) => b.replaceAll('sleep 1', 'sleep 8')), mode === 'listing' ? listingOnlyPath(w) : `${w.d}/bin:${process.env.PATH}`);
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
    const c = consult(w, '1-claude');
    spawnSync(sh, ['-c', c.wrap(blocks(section(peers, 'claude'))[0], (b) => b.replaceAll('900', '3'))], { cwd: w.repo, env: ENV(PATH), encoding: 'utf8', input: '' });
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

  // The setsid branch's named limit, with a stub that forks as the real setsid does when its caller
  // leads a process group: the wrapper holds a process that has already exited.
  test(`${sh}, setsid: a setsid that forks leaves the wrapper with neither record while the line runs on`, { timeout: 30000 }, async () => {
    const w = world(sh);
    fs.writeFileSync(path.join(w.d, 'bin', 'claude'), `#!/bin/sh\ncat > /dev/null\nsleep 3\nprintf answer\n`, { mode: 0o755 });
    const bin = listingOnlyPath(w);
    fs.writeFileSync(path.join(bin, 'setsid'), '#!/bin/sh\n"$@" &\n', { mode: 0o755 });
    const c = consult(w, '1-claude');
    const r = spawnSync(sh, ['-c', c.wrap(blocks(section(peers, 'claude'))[0])], { cwd: w.repo, env: ENV(bin), stdio: 'ignore', timeout: 20000 });
    assert.equal(r.status, 0, 'the wrapper returned');
    assert.ok(!fs.existsSync(c.file('exit')) && !fs.existsSync(c.file('timeout')), 'the wrapper returned with neither record');
    for (let i = 0; i < 100 && !fs.existsSync(c.file('exit')); i += 1) await sleep(100);
    assert.ok(fs.existsSync(c.file('exit')), 'the line ran on, past a wrapper that no longer watches it');
    assert.ok(!fs.existsSync(c.file('timeout')));
  });

  // With no pgrep either, only the line's own shell is in reach: the wrapper still returns at the
  // deadline and records it, and the line's shell is ended, so no late .exit. What the CLI started
  // escapes, as the skill says.
  test(`${sh}, listing without pgrep: the deadline still returns, records the timeout and ends the line's shell`, () => {
    const w = world(sh);
    fs.writeFileSync(path.join(w.d, 'bin', 'claude'), STUBS['a child that writes late'](w.d), { mode: 0o755 });
    const bin = listingOnlyPath(w);
    fs.rmSync(path.join(bin, 'pgrep'), { force: true });
    const c = consult(w, '1-claude');
    const t0 = Date.now();
    spawnSync(sh, ['-c', c.wrap(blocks(section(peers, 'claude'))[0], (b) => b.replaceAll('900', '3'))], { cwd: w.repo, env: ENV(bin), encoding: 'utf8', input: '' });
    try {
      assert.ok(Date.now() - t0 < 15000, 'the wrapper returned at its deadline');
      assert.ok(fs.existsSync(c.file('timeout')), 'the timeout is recorded');
      assert.ok(!fs.existsSync(c.file('exit')), 'the line\'s own shell was ended');
    } finally {
      for (const pid of pidsIn(path.join(w.d, 'pids'))) { try { process.kill(pid, 'SIGKILL'); } catch { /* already gone */ } }
    }
  });
}

test('the skill says who writes the timeout record, and names what the wrapper cannot reach', () => {
  const dir = section(peers, 'Session directory');
  assert.match(dir, /`<run>\.timeout` is what the \*Deadline\* wrapper writes when the line outlives it or the wrapper is stopped/);
  assert.match(dir, /you, with your file tool, when the wrapper was killed outright/);
  assert.doesNotMatch(dir, /when the wrapper itself was stopped/);
  const deadline = section(peers, 'Deadline');
  assert.match(deadline, /keeps the loop's last two listings/, 'the listing fallback when the wrapper is stopped through its group');
  assert.match(deadline, /lists the tree \(`pgrep -P`\) each second/, 'the fallback no longer lists once');
  assert.doesNotMatch(deadline, /lists the tree \(`pgrep -P`\) once/);
  assert.match(deadline, /Apart from that `setsid` limit, only a wrapper killed outright/);
  assert.match(skill, /its wrapper was killed outright, or `setsid` forked under job control/, 'SKILL.md names every cause of a task that ends with neither file');
  assert.match(deadline, /job control[^.]*`setsid` forks/, 'the setsid branch\'s limit is named');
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
  assert.match(peers, /counted dead/);
  assert.doesNotMatch(peers, /is stopped and counted dead/);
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
  for (const doc of [peers, read('skills/pr-review/PEERS.md')]) assert.doesNotMatch(doc, /Bash\(git status:\*\)/);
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
  assert.match(s2, /before (you write|writing) (anything|the first file)[^\n]*setup line/i);
});

// The standalone setup prints the directory it made private, so the file tool writes into that
// same absolute path rather than one the host works out on its own. From a linked worktree that
// path is under the shared git common dir, not the worktree's own .git file.
for (const sh of shells) {
  test(`${sh}: the standalone setup line prints the owner-only directory it made, from a linked worktree too`, () => {
    const s2 = skill.slice(skill.indexOf('## 2.'), skill.indexOf('## 3.'));
    const tail = `printf '%s\\n' "$D"`;
    assert.ok(s2.includes(tail), 'SKILL §2 names the printing tail');
    assert.ok(section(peers, 'Session directory').includes(`&& ${tail}`), 'PEERS names the printing tail');
    const [setup] = blocks(section(peers, 'Session directory'));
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
        const r = spawnSync(sh, ['-c', `${setup.replaceAll('<host>', 'claude-x')} ${tail}`], { cwd, env, encoding: 'utf8' });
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
  assert.match(section(peers, 'Session directory'), /agy[^\n]*path[^\n]*prompt text|prompt text[^\n]*agy/i);
});

test('the session directory\'s file set names the timeout record, and the host\'s own fallback waits past the wrapper', () => {
  const dir = section(peers, 'Session directory');
  assert.match(dir, /`(<run>)?\.timeout`/);
  const live = section(peers, 'Live when');
  assert.match(live, /17 minutes/);
  assert.match(section(peers, 'Deadline'), /date \+%s/, 'the wrapper measures wall time, not loop turns');
});

// The wrapper is pasted into the host's own shell, which carries the user's aliases (devkit's
// zshrc aliases cat to bat), so it reads its line with the real cat and names its helpers so that
// no common command or alias shadows them.
test('the deadline wrapper is safe from the host shell\'s aliases', () => {
  const [deadline] = blocks(section(peers, 'Deadline'));
  assert.match(deadline, /L=\$\(command cat\)/);
  assert.match(deadline, /<<'LINE'\n<line>\nLINE\n/, 'the line sits in a quoted here-document');
  assert.doesNotMatch(deadline, /(^|[^_\w])tree\(\)/);
});

// D-22: naming the host's own CLI is not enough; the section must also say to run it anyway.
test('every site that tells a Claude-only machine how to get a peer says to run the host\'s CLI anyway', () => {
  const rule = section(peers, 'Peers');
  assert.match(rule.slice(rule.indexOf('With none left')), /run it anyway/);
  const setup = read('share/workflow-setup.md');
  const consult = setup.slice(setup.indexOf('### consult-peers'), setup.indexOf('### review-rules'));
  assert.match(consult.slice(consult.indexOf('Claude-only')), /run it anyway/);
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
