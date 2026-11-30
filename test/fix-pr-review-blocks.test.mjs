import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { isolatedGitEnv } from './helpers/git-env.mjs';
import { prFixture, runScript, pwned, shells, stepBlock } from './helpers/pr-fixture.mjs';

const skill = fs.readFileSync(process.env.FIX_PR_REVIEW_SKILL || new URL('../skills/fix-pr-review/SKILL.md', import.meta.url), 'utf8');

const isolated = isolatedGitEnv('fix-review-home-');
const fixtures = [];
after(() => { isolated.cleanup(); for (const f of fixtures) fs.rmSync(f.d, { recursive: true, force: true }); });

// The questions-file check, run in the author's checkout with <qfile> naming a file that holds
// the path; the path itself never reaches the shell as text.
function check(sh, rel, prepare = () => {}) {
  const f = prFixture(isolated.env);
  fixtures.push(f);
  prepare(f);
  const qfile = path.join(f.d, 'qfile');
  fs.writeFileSync(qfile, `${rel}\n`);
  const block = stepBlock(skill, '## Open questions are not findings', '## Process');
  return { f, out: runScript(f, sh, 'q.sh', block.replaceAll('<qfile>', qfile), f.wt) };
}

for (const sh of shells) {
  test(`${sh}: a regular questions.md inside the plan folder passes`, () => {
    const { f, out } = check(sh, 'docs/plans/x/questions.md');
    assert.doesNotMatch(out, /STOP/, out);
    assert.ok(!pwned(f));
  });

  test(`${sh}: an absent questions.md in an existing plan folder passes`, () => {
    const { out } = check(sh, 'docs/plans/x/new.md');
    assert.doesNotMatch(out, /STOP/, out);
  });

  test(`${sh}: a symlinked questions.md is refused`, () => {
    const { out } = check(sh, 'docs/plans/x/design.md');
    assert.match(out, /STOP: .*not a regular file/, out);
  });

  test(`${sh}: a path that leaves the checkout is refused`, () => {
    assert.match(check(sh, '../questions.md').out, /STOP: /);
    assert.match(check(sh, '/etc/questions.md').out, /STOP: /);
  });

  test(`${sh}: a plan folder reached through a symlinked directory is refused`, () => {
    const { out } = check(sh, 'docs/link/questions.md', (f) => fs.symlinkSync(f.d, path.join(f.wt, 'docs/link')));
    assert.match(out, /STOP: .*outside the checkout/, out);
  });

  test(`${sh}: shell metacharacters in the path are refused, and never run`, () => {
    const { f, out } = check(sh, 'docs/plans/x/$(touch${IFS}PWNED).md');
    assert.match(out, /STOP: /, out);
    assert.ok(!pwned(f));
  });
}
