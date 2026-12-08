import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { isolatedGitEnv } from './helpers/git-env.mjs';
import { prFixture, setGh, runScript, pwned, shells, stepBlock } from './helpers/pr-fixture.mjs';

// merge-pr step 11 files a review's deferred items in an issue anyone may read. An item keeps its
// file:line only when that path is in the merge commit, and the paths are the reviewers' text.
const skill = fs.readFileSync(new URL('../skills/merge-pr/SKILL.md', import.meta.url), 'utf8');
const block = stepBlock(skill, '**Deferred items.**', '**Plan files from the PR body.**');

const isolated = isolatedGitEnv('merge-deferred-home-');
const fixtures = [];
after(() => { isolated.cleanup(); for (const f of fixtures) fs.rmSync(f.d, { recursive: true, force: true }); });

const HOSTILE_PLAN = 'docs/plans/$(touch${IFS}PWNED)/README.md';

// A merge commit with an ordinary file, one whose name starts with a dash, one a glob would match,
// a symlink, and a file under a directory named like shell.
function fixture() {
  const f = prFixture(isolated.env);
  fixtures.push(f);
  const { git, src } = f;
  git(src, 'checkout', '-qb', 'merged');
  for (const name of ['a.js', '-x.js', 'ga.js']) fs.writeFileSync(path.join(src, name), `${name}\n`);
  fs.mkdirSync(path.join(src, 'docs/plans/s'), { recursive: true });
  fs.symlinkSync('../../../secret', path.join(src, 'docs/plans/s/README.md'));
  fs.mkdirSync(path.join(src, path.dirname(HOSTILE_PLAN)));
  fs.writeFileSync(path.join(src, HOSTILE_PLAN), 'plan\n');
  git(src, 'add', '-A'); git(src, 'commit', '-qm', 'merge');
  f.merge = git(src, 'rev-parse', 'HEAD');
  git(src, 'checkout', '-q', 'main');
  git(src, 'push', '-q', f.bare, `${f.merge}:refs/heads/merged`);
  setGh(f, { mergeCommit: f.merge });
  return f;
}

// Step 7 has fetched the default branch by the time step 11 runs.
function fetched(f) {
  f.git(f.g, 'fetch', '-q', 'origin', 'merged');
  return f;
}

function tracked(f, sh, text) {
  fs.writeFileSync(path.join(f.d, 'paths'), text);
  return runScript(f, sh, 'deferred-paths.sh', block.replaceAll('<N>', '7').replaceAll('<pathsfile>', path.join(f.d, 'paths')), f.g);
}

for (const sh of shells) {
  test(`${sh}: only the paths in the merge commit come back`, () => {
    const f = fetched(fixture());
    const asked = ['a.js', 'nope.js', '', '-x.js', 'docs/plans/s/README.md', HOSTILE_PLAN, 'docs/plans/x/questions.md'];
    const out = tracked(f, sh, asked.join('\n'));
    assert.doesNotMatch(out, /STOP/, out);
    assert.deepEqual(out.trim().split('\n'), ['tracked: a.js', 'tracked: -x.js', 'tracked: docs/plans/s/README.md', `tracked: ${HOSTILE_PLAN}`, 'tracked: docs/plans/x/questions.md']);
    assert.ok(!pwned(f), 'a path ran as shell');
  });

  test(`${sh}: a directory, a pattern and a path outside the repository are not files of the merge commit`, () => {
    const f = fetched(fixture());
    // Each of these names something real to a looser lookup: a tree, two files through a glob or
    // pathspec magic, the repository root, and a file reached by leaving the repository.
    const out = tracked(f, sh, ['docs/plans', 'docs/plans/', 'g*.js', '?.js', ':(glob)*.js', ':/a.js', '.', './a.js', 'docs/../a.js', '../src/a.js', path.join(f.src, 'a.js')].join('\n') + '\n');
    assert.equal(out, '', out);
    fs.writeFileSync(path.join(f.g, 'local-only.js'), 'never committed\n');
    assert.equal(tracked(f, sh, 'local-only.js\n'), '', 'the checkout is not the merge commit');
  });

  test(`${sh}: with no merge commit, or one not fetched yet, no path counts as tracked`, () => {
    const f = fixture();
    assert.equal(tracked(f, sh, 'a.js\n'), 'STOP: the merge commit is not in this repository yet: step 7 fetches it\n');
    assert.equal(tracked(fetched(f), sh, 'a.js\n'), 'tracked: a.js\n');
    setGh(f, { mergeCommit: '' });
    assert.equal(tracked(f, sh, 'a.js\n'), 'STOP: no merge commit for the PR\n');
  });
}
