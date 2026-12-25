// An installed skill is a link into a devkit checkout. When that checkout is at a commit of the PR
// under review, the scripts that review and merge the PR are the PR author's own.
// Run: node --test test/own-pr-scripts.test.mjs
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { isolatedGitEnv } from './helpers/git-env.mjs';
import { installDevkitConfig, prFixture, repoFile, shells } from './helpers/pr-fixture.mjs';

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
      const own = runFrom(f, sh, f.wt, rel, args(f));
      assert.match(own.out, /STOP: this PR would be judged by its own scripts/);
      assert.notEqual(own.status, 0);
      assert.doesNotMatch(runFrom(f, sh, f.g, rel, args(f)).out, /judged by its own scripts/);
      const older = path.join(f.d, 'older');
      const git = (...a) => { const r = spawnSync('git', ['-C', f.wt, ...a], { env: f.env, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return r.stdout.trim(); };
      git('commit', '-q', '--allow-empty', '-m', 'a later commit of the PR');
      git('worktree', 'add', '-q', '--detach', older, 'HEAD~1');
      const check = (head, base) => spawnSync(sh, [repoFile('share/review/own-scripts.sh'), older, head, base], { env: f.env, encoding: 'utf8' });
      const [head, base] = [git('rev-parse', 'HEAD'), git('merge-base', 'HEAD', 'main')];
      assert.match(check(head, base).stdout, /STOP: this PR would be judged by its own scripts/, 'an earlier commit of the PR');
      assert.deepEqual([check(head, head).status, check(base, base).status, check('0'.repeat(40), base).status], [0, 0, 0], 'the base has it, or the PR does not, or the head is unknown there');
    });
  }
}
