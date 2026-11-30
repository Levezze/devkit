import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { isolatedGitEnv } from './helpers/git-env.mjs';
import { gitIn, shells, HOSTILE, HOSTILE_DIR } from './helpers/pr-fixture.mjs';

// The resumable-procedures guard in the global instructions. A state file's `worktree:` value is a
// directory name and `branch:` a name someone picked, so the guard must read them as data.
const doc = fs.readFileSync(new URL('../claude/CLAUDE.md', import.meta.url), 'utf8');
const afk = fs.readFileSync(new URL('../skills/afk-merge/SKILL.md', import.meta.url), 'utf8');

const isolated = isolatedGitEnv('resume-guard-home-');
after(() => isolated.cleanup());
const git = gitIn(isolated.env);

function guardBlock() {
  const section = doc.slice(doc.indexOf('## Resumable procedures'), doc.indexOf('## CBC in plan mode'));
  const m = section.match(/```bash\n([\s\S]*?)```/);
  assert.ok(m, 'the guard is a runnable bash block');
  assert.doesNotMatch(m[1], /<[\w-]+>/, 'the guard takes no placeholders');
  return m[1];
}

// afk-merge's own resume check, for its state files only.
function afkBlock() {
  const section = afk.slice(afk.indexOf('## Resuming?'), afk.indexOf('## Preconditions'));
  const m = section.match(/```bash\n([\s\S]*?)```/);
  assert.ok(m, 'afk-merge has a runnable resume block');
  assert.doesNotMatch(m[1], /<[\w-]+>/, 'the afk-merge guard takes no placeholders');
  return m[1];
}

// The per-file check between `do` and `done`, which both guards must share.
const loopBody = (block) => block.slice(block.indexOf('; do\n') + 5, block.indexOf('\ndone'));

// A project directory with a hostile-named worktree on a hostile branch, and a private /tmp.
function world() {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(isolated.home, 'guard-')));
  const repo = path.join(d, 'repo');
  git(d, 'init', '-q', '-b', 'main', repo);
  fs.writeFileSync(path.join(repo, 'a'), 'a\n');
  git(repo, 'add', '-A'); git(repo, 'commit', '-qm', 'A');
  const wt = path.join(d, HOSTILE_DIR);
  git(repo, 'worktree', 'add', '-q', '-b', HOSTILE, wt);
  const tmp = path.join(d, 'tmp');
  fs.mkdirSync(tmp); fs.mkdirSync(path.join(repo, '.cbc'));
  const run = (sh, source = guardBlock()) => {
    const block = source.replaceAll('/tmp/afk-merge-', `${tmp}/afk-merge-`);
    const r = spawnSync(sh, ['-c', block], { cwd: repo, env: isolated.env, encoding: 'utf8' });
    return `${r.stdout}${r.stderr}`;
  };
  const pwned = () => [d, repo, wt].some((p) => fs.existsSync(path.join(p, 'PWNED')));
  return { d, repo, wt, tmp, run, pwned };
}

for (const sh of shells) {
  test(`${sh}: the guard compares a hostile worktree's branch as data`, () => {
    const w = world();
    fs.writeFileSync(path.join(w.tmp, 'afk-merge-7.md'), `status: ACTIVE\npr: 7\nbranch: ${HOSTILE}\nworktree: ${w.wt}\n`);
    fs.writeFileSync(path.join(w.repo, '.cbc/worker-x.md'), `status: ACTIVE\nbranch: other\nworktree: ${w.wt}\n`);
    fs.writeFileSync(path.join(w.repo, '.cbc/orchestration-y.md'), `status: DONE\nbranch: ${HOSTILE}\n`);
    const out = w.run(sh);
    assert.match(out, /afk-merge-7\.md: branch matches$/m, out);
    assert.match(out, /worker-x\.md: branch mismatch$/m, out);
    assert.doesNotMatch(out, /orchestration-y/, out);
    assert.ok(!w.pwned(), 'a state-file value ran as shell');
  });

  test(`${sh}: with no worktree field the guard checks the current checkout`, () => {
    const w = world();
    fs.writeFileSync(path.join(w.repo, '.cbc/worker-x.md'), 'status: ACTIVE\nbranch: main\n');
    assert.match(w.run(sh), /worker-x\.md: branch matches$/m);
  });

  // A state file saved with CRLF endings must still match: a stray \r on the branch would read as
  // a mismatch, and the rule then marks a live run DONE.
  test(`${sh}: the guard reads a CRLF state file`, () => {
    const w = world();
    fs.writeFileSync(path.join(w.tmp, 'afk-merge-8.md'), `status: ACTIVE\r\npr: 8\r\nbranch: ${HOSTILE}\r\nworktree: ${w.wt}\r\n`);
    assert.match(w.run(sh), /afk-merge-8\.md: branch matches$/m);
  });

  test(`${sh}: afk-merge's resume block reads a hostile worktree and branch as data`, () => {
    const w = world();
    fs.writeFileSync(path.join(w.tmp, 'afk-merge-7.md'), `status: ACTIVE\npr: 7\nbranch: ${HOSTILE}\nworktree: ${w.wt}\n`);
    fs.writeFileSync(path.join(w.tmp, 'afk-merge-9.md'), `status: ACTIVE\r\npr: 9\r\nbranch: other\r\nworktree: ${w.wt}\r\n`);
    fs.writeFileSync(path.join(w.repo, '.cbc/worker-x.md'), `status: ACTIVE\nbranch: ${HOSTILE}\nworktree: ${w.wt}\n`);
    const out = w.run(sh, afkBlock());
    assert.match(out, /afk-merge-7\.md: branch matches$/m, out);
    assert.match(out, /afk-merge-9\.md: branch mismatch$/m, out);
    assert.doesNotMatch(out, /worker-x/, out);
    assert.ok(!w.pwned(), 'a state-file value ran as shell');
  });

  test(`${sh}: with no state files the guard prints nothing and fails nothing`, () => {
    assert.equal(world().run(sh), '');
  });
}

test('afk-merge and the global guard check each state file the same way', () => {
  assert.equal(loopBody(afkBlock()), loopBody(guardBlock()));
});
