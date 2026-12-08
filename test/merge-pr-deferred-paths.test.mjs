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
// git quotes this name in a listing that isn't NUL-separated, and a quoted name matches no path.
const QUOTED = 'caf\u00e9 "notes".md';

// A merge commit with an ordinary file, an executable one, one whose name starts with a dash, one a
// glob would match, one git would quote in a listing, a symlink, and a file under a directory named
// like shell.
function fixture() {
  const f = prFixture(isolated.env);
  fixtures.push(f);
  const { git, src } = f;
  git(src, 'checkout', '-qb', 'merged');
  for (const name of ['a.js', '-x.js', 'ga.js', QUOTED]) fs.writeFileSync(path.join(src, name), `${name}\n`);
  fs.writeFileSync(path.join(src, 'run.sh'), '#!/bin/sh\n', { mode: 0o755 });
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

function tracked(f, sh, text) {
  fs.writeFileSync(path.join(f.d, 'paths'), text);
  return runScript(f, sh, 'deferred-paths.sh', block.replaceAll('<N>', '7').replaceAll('<pathsfile>', path.join(f.d, 'paths')), f.g);
}

// The path check sits between the filing paragraph and the hand-on, so the skip a fixer's merge
// takes has to name all three: "the next" alone would stop at the path check and let a fixer start a fixer.
test('a fixer\'s merge skips the path check and the hand-on along with the filing', () => {
  const from = skill.indexOf('**Deferred items.**');
  const paths = skill.indexOf('The paths are the reviewers\' text.', from);
  const handOn = skill.indexOf('Then hand the items on', from);
  assert.ok(from < paths && paths < handOn && handOn < skill.indexOf('**Plan files from the PR body.**'), 'filing, then the path check, then the hand-on');
  assert.match(skill.slice(from, paths), /skip this paragraph and the next two, the path check and the hand-on:/);
});

for (const sh of shells) {
  test(`${sh}: only the paths in the merge commit come back, fetched when the checkout lacks it`, () => {
    const f = fixture();
    const asked = ['a.js', 'nope.js', '', '-x.js', 'run.sh', QUOTED, 'docs/plans/s/README.md', HOSTILE_PLAN, 'docs/plans/x/questions.md'];
    const out = tracked(f, sh, asked.join('\n'));
    assert.doesNotMatch(out, /STOP/, out);
    assert.deepEqual(out.trim().split('\n'), ['tracked: a.js', 'tracked: -x.js', 'tracked: run.sh', `tracked: ${QUOTED}`, 'tracked: docs/plans/s/README.md', `tracked: ${HOSTILE_PLAN}`, 'tracked: docs/plans/x/questions.md']);
    assert.ok(!pwned(f), 'a path ran as shell');
  });

  test(`${sh}: a directory, a pattern and a path outside the repository are not files of the merge commit`, () => {
    const f = fixture();
    // Each of these names something real to a looser lookup: a tree, two files through a glob or
    // pathspec magic, the repository root, and a file reached by leaving the repository.
    const out = tracked(f, sh, ['docs/plans', 'docs/plans/', 'g*.js', '?.js', ':(glob)*.js', ':/a.js', '.', './a.js', 'docs/../a.js', '../src/a.js', path.join(f.src, 'a.js')].join('\n') + '\n');
    assert.equal(out, '', out);
    fs.writeFileSync(path.join(f.g, 'local-only.js'), 'never committed\n');
    assert.equal(tracked(f, sh, 'local-only.js\n'), '', 'the checkout is not the merge commit');
  });

  test(`${sh}: a remote that lacks the merge commit doesn't end the search`, () => {
    const f = fixture();
    // git lists remotes by name, so the empty one is asked first.
    const empty = path.join(f.d, 'empty.git');
    f.git(f.d, 'init', '-q', '--bare', empty);
    f.git(f.g, 'remote', 'add', 'aaa', empty);
    assert.equal(f.git(f.g, 'remote').split('\n')[0], 'aaa');
    assert.equal(tracked(f, sh, 'a.js\nrun.sh\n'), 'tracked: a.js\ntracked: run.sh\n');
  });

  test(`${sh}: with no merge commit, or one no remote has, no path counts as tracked`, () => {
    const f = fixture();
    setGh(f, { mergeCommit: 'c'.repeat(40) });
    assert.equal(tracked(f, sh, 'a.js\n'), 'STOP: cannot fetch the merge commit from a remote of this checkout\n');
    setGh(f, { mergeCommit: '' });
    assert.equal(tracked(f, sh, 'a.js\n'), 'STOP: no merge commit for the PR\n');
  });
}
