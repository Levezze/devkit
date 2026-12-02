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
    assert.match(out, /afk-merge-7\.md: branch matches, pr 7$/m, out);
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
    assert.match(w.run(sh), /afk-merge-8\.md: branch matches, pr 8$/m);
  });

  test(`${sh}: afk-merge's resume block reads a hostile worktree and branch as data`, () => {
    const w = world();
    fs.writeFileSync(path.join(w.tmp, 'afk-merge-7.md'), `status: ACTIVE\npr: 7\nbranch: ${HOSTILE}\nworktree: ${w.wt}\n`);
    fs.writeFileSync(path.join(w.tmp, 'afk-merge-9.md'), `status: ACTIVE\r\npr: 9\r\nbranch: other\r\nworktree: ${w.wt}\r\n`);
    fs.writeFileSync(path.join(w.repo, '.cbc/worker-x.md'), `status: ACTIVE\nbranch: ${HOSTILE}\nworktree: ${w.wt}\n`);
    const out = w.run(sh, afkBlock());
    assert.match(out, /afk-merge-7\.md: branch matches, pr 7$/m, out);
    assert.match(out, /afk-merge-9\.md: branch mismatch, pr 9$/m, out);
    assert.doesNotMatch(out, /worker-x/, out);
    assert.ok(!w.pwned(), 'a state-file value ran as shell');
  });

  // The PR an afk-merge file names: its saved pr-url when that is a pull-request URL (CR dropped).
  // A pr-url that is there but isn't one is corrupt state: unknown, which fails the guard. Only a
  // file with no pr-url (written before it existed) falls back to its pr number. Anything else in
  // the field is never printed, so nothing the next step passes to gh came from the file unchecked.
  test(`${sh}: the guard names the PR by its pr-url, falling back to the number`, () => {
    const w = world();
    const url = 'https://example.invalid/acme/web/pull/7';
    const files = {
      'afk-merge-a.md': [`pr: 7\npr-url: ${url}\n`, url],
      'afk-merge-b.md': [`pr: 7\r\npr-url: ${url}\r\n`, url],
      'afk-merge-c.md': ['pr: 7\npr-url: pending\n', 'unknown'],
      'afk-merge-d.md': ['pr: 7\n', '7'],
      'afk-merge-e.md': ['pr: 7\npr-url: \n', 'unknown'],
      'afk-merge-f.md': [`pr: 7\npr-url: ${url}; touch PWNED\n`, 'unknown'],
      'afk-merge-g.md': ['pr: 7\npr-url: $(touch PWNED)\n', 'unknown'],
      'afk-merge-h.md': ['pr: <N>\npr-url: pending\n', 'unknown'],
      'afk-merge-i.md': [`pr: $(touch PWNED)\npr-url: ${url}/files\n`, 'unknown'],
      'afk-merge-j.md': ['pr: 7\npr-url: -https://example.invalid/acme/web/pull/7\n', 'unknown'],
      'afk-merge-k.md': ['pr: 7\npr-url:\n', 'unknown'],
    };
    for (const [name, [body]] of Object.entries(files)) fs.writeFileSync(path.join(w.tmp, name), `status: ACTIVE\n${body}branch: main\n`);
    for (const source of [guardBlock(), afkBlock()]) {
      const out = w.run(sh, source);
      for (const [name, [, pr]] of Object.entries(files)) {
        assert.equal((out.match(new RegExp(`${name.replace('.', '\\.')}: branch matches, pr (.*)$`, 'm')) || [])[1], pr, `${name}: ${out}`);
      }
      assert.ok(!w.pwned(), 'a state-file value ran as shell');
    }
  });

  test(`${sh}: a CBC file's line names no PR`, () => {
    const w = world();
    fs.writeFileSync(path.join(w.repo, '.cbc/worker-x.md'), 'status: ACTIVE\npr: 7\nbranch: main\n');
    assert.match(w.run(sh), /worker-x\.md: branch matches$/m);
  });

  test(`${sh}: with no state files the guard prints nothing and fails nothing`, () => {
    assert.equal(world().run(sh), '');
  });
}

// Step 2 of both guards asks gh about the PR the block printed, never a value read from the file.
test('both liveness guards read the PR the block names', () => {
  const step2 = (text) => text.slice(text.indexOf('liveness guard'), text.indexOf('**If both pass:**'));
  for (const text of [doc.slice(doc.indexOf('## Resumable procedures')), afk.slice(afk.indexOf('## Resuming?'))]) {
    const s = step2(text);
    assert.match(s, /gh pr view "<PR>" --json state -q \.state/, s);
    assert.match(s, /`pr unknown`/, s);
    assert.doesNotMatch(s, /gh pr view <N>|sed -n/, s);
  }
});

// /afk-merge <URL> is about one PR: an active run for another PR is someone else's, and stays as is.
test('afk-merge with a URL resumes only the run for that PR', () => {
  const section = afk.slice(afk.indexOf('## Resuming?'), afk.indexOf('## Preconditions'));
  assert.match(section, /\*\*Invoked with a `<PR URL>`\*\*/, section);
  assert.match(section, /leave every other file untouched/i, section);
});

// The global rule runs at the start of every session, /afk-merge <URL> included: there it must not
// resume, or mark DONE, a run for another PR.
test('the global rule, under /afk-merge <URL>, considers only that URL\'s file', () => {
  const rule = doc.slice(doc.indexOf('## Resumable procedures'), doc.indexOf('## CBC in plan mode'));
  assert.match(rule, /`\/afk-merge <URL>`/, rule);
  assert.match(rule, /every other afk-merge file untouched: neither resume it nor mark it `DONE`/, rule);
});

test('afk-merge and the global guard check each state file the same way', () => {
  assert.equal(loopBody(afkBlock()), loopBody(guardBlock()));
});
