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

function fixture(prepare = () => {}) {
  const f = prFixture(isolated.env);
  fixtures.push(f);
  prepare(f);
  return f;
}

// The plan-folder check, run in the author's checkout with <pfile> naming a file that holds the
// plan folder; the folder never reaches the shell as text, and questions.md is derived from it.
function check(sh, dir, prepare) {
  const f = fixture(prepare);
  const pfile = path.join(f.d, 'pfile');
  fs.writeFileSync(pfile, dir);
  const block = stepBlock(skill, '## Open questions are not findings', '## Process');
  return { f, out: runScript(f, sh, 'q.sh', block.replaceAll('<pfile>', pfile), f.wt) };
}

const ok = (out) => { assert.match(out, /^questions file ok$/m, out); assert.doesNotMatch(out, /STOP/, out); };
const refused = (out, why = /STOP: /) => { assert.match(out, why, out); assert.doesNotMatch(out, /questions file ok/, out); };

for (const sh of shells) {
  test(`${sh}: a plan folder holding a regular questions.md passes`, () => {
    const { f, out } = check(sh, 'docs/plans/x\n');
    ok(out);
    assert.ok(!pwned(f));
  });

  test(`${sh}: a plan folder with no questions.md yet passes`, () => {
    ok(check(sh, 'docs/plans/y', (f) => fs.mkdirSync(path.join(f.wt, 'docs/plans/y'))).out);
  });

  test(`${sh}: a symlinked questions.md is refused`, () => {
    refused(check(sh, 'docs/plans/z', (f) => {
      fs.mkdirSync(path.join(f.wt, 'docs/plans/z'));
      fs.symlinkSync('../../../secret', path.join(f.wt, 'docs/plans/z/questions.md'));
    }).out, /STOP: .*not a regular file/);
  });

  test(`${sh}: a trailing slash, a leading dash or a newline in the folder is refused`, () => {
    refused(check(sh, 'docs/plans/x/').out);
    refused(check(sh, '-x', (f) => fs.mkdirSync(path.join(f.wt, '-x'))).out);
    refused(check(sh, 'docs/plans/x\ndocs/plans/x').out);
  });

  test(`${sh}: a folder that leaves the checkout, or isn't normalized, is refused`, () => {
    refused(check(sh, '..').out);
    refused(check(sh, '/etc').out);
    refused(check(sh, 'docs/plans/x/../x').out);
    refused(check(sh, 'docs//plans/x').out);
    refused(check(sh, '').out);
  });

  test(`${sh}: a plan folder reached through a symlinked directory is refused`, () => {
    refused(check(sh, 'docs/link', (f) => fs.symlinkSync(f.d, path.join(f.wt, 'docs/link'))).out);
    refused(check(sh, 'docs/inner', (f) => fs.symlinkSync('plans/x', path.join(f.wt, 'docs/inner'))).out);
  });

  test(`${sh}: shell metacharacters in the folder are refused, and never run`, () => {
    const { f, out } = check(sh, 'docs/plans/$(touch${IFS}PWNED)', (f) => fs.mkdirSync(path.join(f.wt, 'docs/plans/$(touch${IFS}PWNED)')));
    refused(out);
    assert.ok(!pwned(f));
  });

  // The commit takes the changed files from a list file; a name starting with `"` is a C-quoted
  // pathspec to git unless the list is NUL-delimited.
  function commit(sh, names, prepare = () => {}) {
    const f = fixture((f) => {
      fs.writeFileSync(path.join(f.wt, '"q.txt'), 'q\n');
      fs.writeFileSync(path.join(f.wt, 'b'), 'changed\n');
      fs.writeFileSync(path.join(f.wt, 'other'), 'not mine\n');
      prepare(f);
    });
    const list = path.join(f.d, 'list');
    const msg = path.join(f.d, 'msg');
    fs.writeFileSync(list, names.map((n) => `${n}\n`).join(''));
    fs.writeFileSync(msg, 'fix: review round\n');
    const block = stepBlock(skill, '### 7. Commit', '### 8. Push');
    const before = f.git(f.wt, 'rev-parse', 'HEAD');
    const out = runScript(f, sh, 'commit.sh', block.replaceAll('<list>', list).replaceAll('<msg>', msg), f.wt);
    return { f, out, before };
  }

  test(`${sh}: the commit takes exactly the listed files, names starting with a quote included`, () => {
    const { f, out, before } = commit(sh, ['"q.txt', 'b']);
    assert.doesNotMatch(out, /STOP|fatal/, out);
    assert.notEqual(f.git(f.wt, 'rev-parse', 'HEAD'), before, out);
    assert.deepEqual(f.git(f.wt, 'show', '--name-only', '-z', '--format=', 'HEAD').split('\0').filter(Boolean).sort(), ['"q.txt', 'b']);
    assert.match(f.git(f.wt, 'status', '--porcelain', '--', 'other'), /\?\? other/);
    assert.ok(!pwned(f));
  });

  test(`${sh}: the commit stops when something else is already staged`, () => {
    const { f, out, before } = commit(sh, ['b'], (f) => f.git(f.wt, 'add', 'other'));
    assert.match(out, /STOP: /, out);
    assert.equal(f.git(f.wt, 'rev-parse', 'HEAD'), before);
  });
}
