// merge-pr step 7 brings the root checkout's default branch up to date from wherever the session
// works. What it can't do it says in one line, and the merge's later steps go on.
// Run: node --test test/merge-pr-root-refresh.test.mjs
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { isolatedGitEnv } from './helpers/git-env.mjs';
import { gitIn, repoFile, shells } from './helpers/pr-fixture.mjs';

const { env, cleanup } = isolatedGitEnv('root-refresh-');
const git = gitIn(env);
const scratch = [];
after(() => { cleanup(); for (const d of scratch) fs.rmSync(d, { recursive: true, force: true }); });

// origin, a root checkout one commit behind it in a folder whose name has a space, and a linked
// worktree on a branch, where the session works.
function fixture() {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'root refresh-')));
  scratch.push(d);
  const [src, origin, root, linked] = ['src', 'origin.git', 'the root', 'linked'].map((n) => path.join(d, n));
  const commit = (cwd, file, text) => { fs.writeFileSync(path.join(cwd, file), text); git(cwd, 'add', '-A'); git(cwd, 'commit', '-qm', text); return git(cwd, 'rev-parse', 'HEAD'); };
  git(d, 'init', '-q', '-b', 'main', src);
  commit(src, 'a', 'one');
  git(d, 'clone', '-q', '--bare', src, origin);
  git(d, 'clone', '-q', origin, root);
  git(root, 'worktree', 'add', '-q', '-b', 'feat/x', linked);
  const tip = commit(src, 'a', 'two');
  git(src, 'push', '-q', origin, 'main');
  return { d, src, origin, root, linked, tip, commit };
}
function refresh(sh, cwd) {
  const r = spawnSync(sh, [repoFile('skills/merge-pr/scripts/root-refresh.sh')], { cwd, env, encoding: 'utf8' });
  assert.equal(r.status, 0, `${r.stdout}${r.stderr}`);
  assert.match(r.stdout, /^root-refresh: [^\n]+\n$/, 'exactly one line');
  return r.stdout;
}

for (const sh of shells) {
  test(`${sh}: from a worktree it fast-forwards the root, a path with a space included`, () => {
    const f = fixture();
    assert.match(refresh(sh, f.linked), /fast-forwarded 1 commit/);
    assert.equal(git(f.root, 'rev-parse', 'main'), f.tip);
    assert.equal(fs.readFileSync(path.join(f.root, 'a'), 'utf8'), 'two');
    assert.match(refresh(sh, f.linked), /already current/);
  });

  test(`${sh}: a default branch another worktree holds is blocked, and the holder is named`, () => {
    const f = fixture();
    git(f.root, 'checkout', '-q', '-b', 'elsewhere');
    git(f.linked, 'checkout', '-q', 'main');
    assert.match(refresh(sh, f.root), /BLOCKED .*held by .*\/linked/);
  });

  test(`${sh}: a root branch with commits of its own is blocked and left alone`, () => {
    const f = fixture();
    const own = f.commit(f.root, 'b', 'own');
    assert.match(refresh(sh, f.linked), /BLOCKED .*diverged/);
    assert.equal(git(f.root, 'rev-parse', 'main'), own);
  });

  test(`${sh}: a local edit git won't overwrite is blocked and kept`, () => {
    const f = fixture();
    fs.writeFileSync(path.join(f.root, 'a'), 'mine');
    assert.match(refresh(sh, f.linked), /BLOCKED .*1 behind.*refused/);
    assert.equal(fs.readFileSync(path.join(f.root, 'a'), 'utf8'), 'mine');
  });

  test(`${sh}: an origin that doesn't answer is never "already current"`, () => {
    const f = fixture();
    fs.renameSync(f.origin, `${f.origin}.gone`);
    assert.match(refresh(sh, f.linked), /BLOCKED .*fetch/);
  });
}
