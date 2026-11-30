import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { isolatedGitEnv } from './helpers/git-env.mjs';
import { prFixture, setGh, runScript, pwned, shells, stepBlock } from './helpers/pr-fixture.mjs';

// merge-pr step 11 reads the plan files a PR body names (its questions file, the plan README)
// from the merge commit's tree, never from the checkout: the path is the PR author's text.
const skill = fs.readFileSync(new URL('../skills/merge-pr/SKILL.md', import.meta.url), 'utf8');
const block = stepBlock(skill, '**Plan files from the PR body.**', '## Mode B');

const isolated = isolatedGitEnv('merge-plan-files-home-');
const fixtures = [];
after(() => { isolated.cleanup(); for (const f of fixtures) fs.rmSync(f.d, { recursive: true, force: true }); });

// A merge commit holding a regular questions file, a README that is a symlink, a directory
// reached through a symlink, and a plan folder whose name is shell.
function fixture() {
  const f = prFixture(isolated.env);
  fixtures.push(f);
  const { git, src } = f;
  git(src, 'checkout', '-qb', 'merged');
  fs.mkdirSync(path.join(src, 'docs/plans/s'), { recursive: true });
  fs.symlinkSync('../../../secret', path.join(src, 'docs/plans/s/README.md'));
  fs.symlinkSync('x', path.join(src, 'docs/plans/linkdir'));
  fs.mkdirSync(path.join(src, 'docs/plans/$(touch${IFS}PWNED)'));
  fs.writeFileSync(path.join(src, 'docs/plans/$(touch${IFS}PWNED)/README.md'), '| S1 | Now | done |\n');
  git(src, 'add', '-A'); git(src, 'commit', '-qm', 'merge');
  f.merge = git(src, 'rev-parse', 'HEAD');
  git(src, 'checkout', '-q', 'main');
  git(src, 'push', '-q', f.bare, `${f.merge}:refs/heads/merged`);
  setGh(f, { mergeCommit: f.merge });
  return f;
}

function read(f, sh, p) {
  fs.writeFileSync(path.join(f.d, 'qpath'), `${p}\n`);
  return runScript(f, sh, 'plan-file.sh', block.replaceAll('<N>', '7').replaceAll('<pathfile>', path.join(f.d, 'qpath')), f.g);
}

function fileOf(out) {
  const m = out.match(/^plan file: (.+)$/m);
  assert.ok(m, out);
  assert.doesNotMatch(out, /STOP/, out);
  return fs.readFileSync(m[1], 'utf8');
}

for (const sh of shells) {
  test(`${sh}: a regular file is read from the merge commit, fetched when the checkout lacks it`, () => {
    const f = fixture();
    assert.equal(fileOf(read(f, sh, 'docs/plans/x/questions.md')), '# Q\n');
  });

  test(`${sh}: a plan folder named like shell is data`, () => {
    const f = fixture();
    assert.equal(fileOf(read(f, sh, 'docs/plans/$(touch${IFS}PWNED)/README.md')), '| S1 | Now | done |\n');
    assert.ok(!pwned(f), 'the path ran as shell');
  });

  for (const [why, p, stop] of [
    ['a symlinked README', 'docs/plans/s/README.md', /STOP: not a regular file/],
    ['a .. segment', 'docs/plans/x/../x/questions.md', /STOP: not a normalized/],
    ['an absolute path', '/etc/questions.md', /STOP: not a normalized/],
    ['a file other than README.md or questions.md', 'docs/plans/x/prd.md', /STOP: not a README\.md or questions\.md/],
  ]) {
    test(`${sh}: ${why} is refused`, () => {
      const f = fixture();
      const out = read(f, sh, p);
      assert.match(out, stop, out);
      assert.doesNotMatch(out, /plan file:/, out);
    });
  }

  // The PR body names the canonical questions file even before it exists: absent means no entries,
  // and the checkout's copy or a path through a symlinked folder is never read.
  for (const [why, p, local] of [['a file only in the checkout', 'docs/plans/y/questions.md', true], ['a path through a symlinked folder', 'docs/plans/linkdir/questions.md', false]]) {
    test(`${sh}: ${why} is absent at the merge commit: no entries, nothing read`, () => {
      const f = fixture();
      if (local) {
        fs.mkdirSync(path.join(f.g, 'docs/plans/y'), { recursive: true });
        fs.writeFileSync(path.join(f.g, 'docs/plans/y/questions.md'), 'local only\n');
      }
      const out = read(f, sh, p);
      assert.match(out, /^no plan file at the merge commit$/m, out);
      assert.doesNotMatch(out, /plan file:|STOP/, out);
    });
  }

  test(`${sh}: the merge commit is fetched from the PR's repository, whatever origin points at`, () => {
    const f = fixture();
    f.git(f.g, 'remote', 'rename', 'origin', 'upstream');
    f.git(f.g, 'remote', 'add', 'origin', path.join(f.d, 'a-fork-that-lacks-it.git'));
    assert.equal(fileOf(read(f, sh, 'docs/plans/x/questions.md')), '# Q\n');
  });

  test(`${sh}: no merge commit stops`, () => {
    const f = fixture();
    fs.rmSync(path.join(f.d, 'gh.mergeCommit'));
    const out = read(f, sh, 'docs/plans/x/questions.md');
    assert.match(out, /STOP: no merge commit/, out);
  });
}
