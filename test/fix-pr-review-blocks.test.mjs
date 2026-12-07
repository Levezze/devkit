import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { isolatedGitEnv } from './helpers/git-env.mjs';
import { IN_PROGRESS, markInProgress, prFixture, runScript, pwned, shells, stepBlock } from './helpers/pr-fixture.mjs';

const skill = fs.readFileSync(process.env.FIX_PR_REVIEW_SKILL || new URL('../skills/fix-pr-review/SKILL.md', import.meta.url), 'utf8');
const gitCommit = fs.readFileSync(new URL('../skills/git-commit/SKILL.md', import.meta.url), 'utf8');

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

const ok = (out, target = 'questions.md') => { assert.match(out, new RegExp(`^questions file ok: ${target.replace('.', '\\.')}$`, 'm'), out); assert.doesNotMatch(out, /STOP/, out); };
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

  // A planner plan keeps its open questions in README §0.6; the review's questions go there.
  const readme = (f, dir, text) => {
    fs.mkdirSync(path.join(f.wt, dir), { recursive: true });
    fs.writeFileSync(path.join(f.wt, dir, 'README.md'), text);
  };
  const plannerReadme = '# Plan\n\n## §0.5 Decisions\n\n## §0.6 Open questions\n\n| ID | Question | Asked in | Status |\n|---|---|---|---|\n| Q-1 | Which store? | R-1 | open |\n';

  test(`${sh}: a plan README with §0.6 Open questions is the questions file`, () => {
    ok(check(sh, 'docs/plans/p', (f) => readme(f, 'docs/plans/p', plannerReadme)).out, 'README.md');
  });

  // discussion-doc's date line sits under the heading, never in it, so the exact-line match holds.
  test(`${sh}: a dated plan README with §0.6 Open questions is the questions file`, () => {
    const dated = plannerReadme.replace(/^(## .*)$/gm, '$1\n*updated 2026-12-07*');
    ok(check(sh, 'docs/plans/d', (f) => readme(f, 'docs/plans/d', dated)).out, 'README.md');
  });

  test(`${sh}: a plan README without §0.6 leaves questions.md the questions file`, () => {
    ok(check(sh, 'docs/plans/x', (f) => readme(f, 'docs/plans/x', '# Plan\n\n## §0.5 Decisions\n')).out);
  });

  test(`${sh}: a README whose §0.6 was removed leaves questions.md the questions file`, () => {
    ok(check(sh, 'docs/plans/r', (f) => readme(f, 'docs/plans/r', '# Plan\n\n## §0.6 (removed — D-4)\n')).out);
  });

  // A dangling link fails `-f` and `-e` alike; only `-L` sees it.
  test(`${sh}: a dangling symlink as questions.md or README.md is refused`, () => {
    refused(check(sh, 'docs/plans/dq', (f) => {
      fs.mkdirSync(path.join(f.wt, 'docs/plans/dq'), { recursive: true });
      fs.symlinkSync('../../../no-such-file', path.join(f.wt, 'docs/plans/dq/questions.md'));
    }).out, /STOP: .*questions\.md is not a regular file/);
    refused(check(sh, 'docs/plans/dr', (f) => {
      fs.mkdirSync(path.join(f.wt, 'docs/plans/dr'), { recursive: true });
      fs.symlinkSync(path.join(f.d, 'no-such-file'), path.join(f.wt, 'docs/plans/dr/README.md'));
    }).out, /STOP: .*README\.md is not a regular file/);
  });

  test(`${sh}: a symlinked plan README is refused`, () => {
    refused(check(sh, 'docs/plans/s', (f) => {
      fs.writeFileSync(path.join(f.d, 'outside.md'), plannerReadme);
      fs.mkdirSync(path.join(f.wt, 'docs/plans/s'), { recursive: true });
      fs.symlinkSync(path.join(f.d, 'outside.md'), path.join(f.wt, 'docs/plans/s/README.md'));
    }).out, /STOP: .*README\.md is not a regular file/);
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

  // Step 7 commits through git-commit's guarded fallback when git-master can't be dispatched, so
  // the two never drift into different staging and cleanup rules. Its only block of its own is the
  // pre-commit check, which runs before either path.
  test(`${sh}: step 7 has no commit block of its own and names git-commit's fallback`, () => {
    const step = skill.slice(skill.indexOf('### 7. Commit'), skill.indexOf('### 8. Push'));
    assert.doesNotMatch(step, /git (add|commit)\b[^\n]*pathspec/, step);
    assert.match(step, /\*Without git-master\* block/, step);
  });

  // The pre-commit check runs before git-master or the fallback, so a stray staged file or a
  // pending merge stops the step on both paths, and git-master commits only the listed paths.
  function precheck(sh, prepare = () => {}) {
    const f = fixture((f) => { fs.writeFileSync(path.join(f.wt, 'b'), 'changed\n'); prepare(f); });
    const block = stepBlock(skill, '### 7. Commit', '### 8. Push');
    return { f, out: runScript(f, sh, 'pre.sh', block, f.wt) };
  }

  test(`${sh}: before either commit path, an unrelated staged file stops the step`, () => {
    const { out } = precheck(sh, (f) => { fs.writeFileSync(path.join(f.wt, 'other'), 'x\n'); f.git(f.wt, 'add', 'other'); });
    assert.match(out, /^STOP: something else is already staged/m, out);
    assert.match(out, /^other$/m, out);
    assert.doesNotMatch(out, /^ready to commit$/m, out);
  });

  // The same half-done operations git-commit's fallback stops on, a paused multi-commit
  // cherry-pick or revert (its sequencer) among them.
  test(`${sh}: before either commit path, every operation in progress stops the step`, () => {
    for (const op of IN_PROGRESS) {
      const { out } = precheck(sh, (f) => markInProgress(f.git(f.wt, 'rev-parse', '--absolute-git-dir'), op, f.git(f.wt, 'rev-parse', 'HEAD')));
      assert.match(out, new RegExp(`^STOP: a git operation is in progress \\(${op}\\)`, 'm'), `${op}: ${out}`);
      assert.doesNotMatch(out, /^ready to commit$/m, out);
    }
  });

  test(`${sh}: before either commit path, a pending merge stops the step`, () => {
    const { out } = precheck(sh, (f) => fs.writeFileSync(path.join(f.git(f.wt, 'rev-parse', '--absolute-git-dir'), 'MERGE_HEAD'), f.git(f.wt, 'rev-parse', 'HEAD') + '\n'));
    assert.match(out, /^STOP: .*in progress.*MERGE_HEAD/m, out);
  });

  test(`${sh}: with nothing staged and no operation in progress the step may commit`, () => {
    const { out } = precheck(sh);
    assert.match(out, /^ready to commit$/m, out);
  });

  test(`${sh}: step 7 runs the check before both paths and limits git-master to the listed paths`, () => {
    const step = skill.slice(skill.indexOf('### 7. Commit'), skill.indexOf('### 8. Push'));
    assert.match(step, /before (dispatching )?`git-master` or the fallback/, step);
    assert.match(step, /only the listed paths/, step);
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
    const block = stepBlock(gitCommit, '## Without git-master', 'Additional details:');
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
