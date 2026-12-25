// An installed skill is a link into a devkit checkout. When that checkout is at a commit of the PR
// under review, the scripts that review and merge the PR are the PR author's own.
// Run: node --test test/own-pr-scripts.test.mjs
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { isolatedGitEnv } from './helpers/git-env.mjs';
import { installDevkitConfig, prFixture, repoFile, setGh, shells } from './helpers/pr-fixture.mjs';

const isolated = isolatedGitEnv('own-scripts-home-');
installDevkitConfig(isolated.home);
const fixtures = [];
after(() => { isolated.cleanup(); for (const f of fixtures) fs.rmSync(f.d, { recursive: true, force: true }); });

// The scripts as they lie in `checkout`, run from the PR's worktree.
function runFrom(f, sh, checkout, rel, args) {
  for (const dir of ['skills/pr-review/scripts', 'skills/merge-pr/scripts', 'share/review']) fs.cpSync(repoFile(dir), path.join(checkout, dir), { recursive: true });
  const r = spawnSync(sh, [path.join(checkout, rel), ...args], { cwd: f.wt, env: { ...f.env, PATH: `${f.d}/bin:${f.env.PATH}` }, encoding: 'utf8' });
  return { status: r.status, out: `${r.stdout}${r.stderr}` };
}

for (const sh of shells) {
  for (const [what, rel, args] of [
    ['setup.sh', 'skills/pr-review/scripts/setup.sh', (f) => ['7', path.join(f.d, 'run')]],
    ['gate.sh', 'skills/merge-pr/scripts/gate.sh', (f) => ['7', path.join(f.d, 'final.md'), 'merge', 'none']],
  ]) {
    test(`${sh}: ${what} stops when it would be the PR's own copy, and runs from any other checkout`, () => {
      const f = prFixture(isolated.env);
      fixtures.push(f);
      const run = (checkout) => runFrom(f, sh, checkout, rel, args(f));
      const stops = (checkout, where) => {
        const r = run(checkout);
        assert.match(r.out, /STOP: this PR would be judged by its own scripts/, where);
        assert.notEqual(r.status, 0, where);
      };
      const clone = path.join(f.d, 'clone');
      f.git(f.d, 'clone', '-q', f.wt, clone);
      stops(f.wt, "a worktree at the PR's head");
      stops(clone, "a clone at the PR's head");
      f.git(f.wt, 'commit', '-q', '--allow-empty', '-m', 'a later commit of the PR');
      f.git(f.wt, 'push', '-q', 'origin', 'HEAD:refs/pull/7/head');
      setGh(f, { headRefOid: f.git(f.wt, 'rev-parse', 'HEAD') });
      stops(clone, 'a clone at an earlier commit, which has never seen the later one');
      f.git(clone, 'checkout', '-q', '--orphan', 'other');
      f.git(clone, 'commit', '-q', '--allow-empty', '-m', 'no commit of the PR');
      const blind = spawnSync(sh, [repoFile('share/review/own-scripts.sh'), f.wt, f.git(f.wt, 'rev-parse', 'HEAD'), '0'.repeat(40), f.wt], { env: f.env, encoding: 'utf8' });
      assert.match(blind.stdout, /STOP: cannot tell/, 'the base is not there to ask');
      assert.notEqual(blind.status, 0);
      for (const other of [f.g, clone]) assert.doesNotMatch(run(other).out, /judged by its own scripts/);
    });
  }
}
