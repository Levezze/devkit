// Behaviour pins for skills/consult-peers: the rules a consult must keep, and its launch lines
// run against stub CLIs, so the documented commands and these tests can't drift apart.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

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

const VALUES = { '<host>': 'claude-b8db694d-41f1-4135-ae2a-c36cef9d19dd', '<topic>': 'consult-peers', '<n>': '1', '<uuid>': '11111111-2222-4333-8444-555555555555', '<id>': '0199aaaa-bbbb-7ccc-8ddd-eeeeffff0000' };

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
// ends at the deadline too. The stub leaves a child behind that would write late: the wrapper
// must end the whole tree, and record the timeout durably so a late .exit can't count.
for (const sh of shells) {
  test(`${sh}: the deadline ends a run that outlives it, child processes included, and records the timeout`, () => {
    const w = world(sh);
    fs.writeFileSync(path.join(w.d, 'bin', 'claude'), `#!/bin/sh\ncat > /dev/null\n( sleep 3; echo late > "${w.d}/late" ) &\nsleep 30\n`, { mode: 0o755 });
    const [setup] = blocks(section(peers, 'Session directory'));
    const [deadline] = blocks(section(peers, 'Deadline'));
    assert.match(deadline, /<line>/);
    assert.match(deadline, /\b900\b/, 'the deadline is 15 minutes');
    w.run(`${setup} true`, VALUES);
    const dir = path.join(w.repo, '.git', 'devkit', 'consult-peers', VALUES['<host>']);
    fs.writeFileSync(path.join(dir, '1-claude.md'), PROMPT);
    const [first] = blocks(section(peers, 'claude'));
    const t0 = Date.now();
    w.run(setup + deadline.replaceAll('<line>', first.trim()).replaceAll('900', '1'), { ...VALUES, '<run>': '1-claude' });
    assert.ok(Date.now() - t0 < 10000, 'the wrapper returned at its deadline, not when the CLI would have');
    assert.ok(fs.existsSync(path.join(dir, '1-claude.timeout')), 'the timeout is recorded');
    spawnSync('sleep', ['4']);
    assert.ok(!fs.existsSync(path.join(w.d, 'late')), 'a child of the timed-out CLI lived on and wrote');
    assert.ok(!w.pwned(), 'the prompt or the repository path ran as shell');
  });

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

test('a timed-out run stays dead: its record outranks a later .exit or .out, in every adoption path', () => {
  const live = section(peers, 'Live when');
  assert.match(live, /`<run>\.timeout`/);
  assert.match(live, /\.timeout[^\n]*dead[^\n]*whatever|whatever[^\n]*\.timeout/i);
  const s2 = skill.slice(skill.indexOf('## 2.'), skill.indexOf('## 3.'));
  assert.match(s2, /`\.out`[^\n]*(never|no)[^\n]*`\.timeout`|`\.timeout`[^\n]*never[^\n]*`\.out`/i);
  const s4 = skill.slice(skill.indexOf('## 4.'), skill.indexOf('## 5.'));
  assert.match(s4, /Deadline/);
  assert.match(s4, /foreground/);
  assert.match(s4, /`\.timeout`/);
});

test('a background task that ended without an .exit file is a dead launch, never waited on', () => {
  assert.match(skill, /ended without (an |a )?`\.exit`[^\n]*dead launch/i);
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
// same absolute path rather than one the host works out on its own.
for (const sh of ['bash', 'zsh'].filter((s) => spawnSync(s, ['-c', 'true']).status === 0)) {
  test(`${sh}: the standalone setup line prints the owner-only directory it made`, () => {
    const s2 = skill.slice(skill.indexOf('## 2.'), skill.indexOf('## 3.'));
    const tail = `printf '%s\\n' "$D"`;
    assert.ok(s2.includes(tail), 'SKILL §2 names the printing tail');
    assert.ok(section(peers, 'Session directory').includes(`&& ${tail}`), 'PEERS names the printing tail');
    const [setup] = blocks(section(peers, 'Session directory'));
    const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'consult-setup-')));
    try {
      const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
      spawnSync('git', ['init', '-q', d], { env });
      const r = spawnSync(sh, ['-c', `${setup.replaceAll('<host>', 'claude-x')} ${tail}`], { cwd: d, env, encoding: 'utf8' });
      assert.equal(r.status, 0, r.stderr);
      const want = path.join(d, '.git', 'devkit', 'consult-peers', 'claude-x');
      assert.equal(r.stdout, `${want}\n`);
      assert.equal(fs.statSync(want).mode & 0o777, 0o700);
    } finally {
      fs.rmSync(d, { recursive: true, force: true });
    }
  });
}

test('agy is the one CLI that gets the prompt file\'s path as text, and the docs say so', () => {
  assert.doesNotMatch(skill, /each line in PEERS\.md reads the file/);
  assert.match(section(peers, 'Session directory'), /agy[^\n]*path[^\n]*prompt text|prompt text[^\n]*agy/i);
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
