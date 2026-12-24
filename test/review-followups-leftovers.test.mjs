// Behaviour pins for the items the review of the review-followups slice deferred: the cleanup's
// host queries name the merged PR's repository, what the session that started a fixer clears and
// what it only reports, and the wording those items asked for.
// Run: node --test test/review-followups-leftovers.test.mjs
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { shells } from './helpers/pr-fixture.mjs';
import { cleanupFixtures } from './helpers/cleanup-fixture.mjs';

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const { gitEnv, REAL_GIT, cleanupFixture, dispose } = cleanupFixtures();
after(dispose);

const merge = read('skills/merge-pr/SKILL.md');
const deferred = merge.slice(merge.indexOf('**Deferred items.**'), merge.indexOf('When the PR body has a `## Assumptions & Deviations` section'));
const fixerRules = read('skills/merge-pr/followups.md');
const part = (from, to) => {
  const a = fixerRules.indexOf(from); const b = to ? fixerRules.indexOf(to) : fixerRules.length;
  assert.ok(a >= 0, `followups.md has no "${from}"`); assert.ok(b > a, `followups.md has no "${to}" after "${from}"`);
  return fixerRules.slice(a, b);
};

test("followups.md: what the starting session clears, and what it only reports", () => {
  const y = part('**Your part.**');
  assert.match(y, /that PR's repository as `<repo>`/, 'the cleanup is told which repository merged the PR');
  assert.match(y, /second clone[^.]*none of its worktrees/, 'a second clone of the repository cannot see the worktree');
  assert.match(y, /more than one merged PR[^.]*once for each/, 'the block takes one PR, and a fixer can merge several');
  assert.match(y, /closed without merging[^.]*no merged PR/i, 'a closed PR is neither the cleanup\'s case nor the by-hand one');
  assert.match(y, /died without a report[^.]*named no worktree/, 'the starting session finds it by what it started');
  assert.match(y, /Otherwise keep the worktree and tell the user/);
  assert.match(y, /keep its worktree and branch and tell the user/, 'a closed PR ends with nothing removed');
  assert.doesNotMatch(y, /`git branch -d` refuses its commits/, 'a pushed branch that tracks its remote ref is not refused');
  assert.match(y, /with a merged PR on its branch the cleanup above applies[^.]*otherwise keep it and tell the user/, 'a dead fixer ends in the cleanup or in nothing');
  assert.doesNotMatch(y, /--force|branch -D\b/);
  assert.match(y, /commands? it held back/, 'the fixer hands post-merge commands over, so this session has to be told what to do with them');
  assert.match(y, /on the default branch[^.]*`git merge-base --is-ancestor <merge sha> HEAD`/, 'they run only from a tree that holds the merge');
  assert.match(y, /does not say which branch/, 'the command proves one of the two conditions');
  assert.match(y, /no such checkout[^.]*tell the user/i);
  assert.match(part('**The end.**', '**Your part.**'), /the root refresh still runs/);
});

// The two git commands followups.md hands over, run as written.
test('followups.md: the by-hand branch delete is refused from a root behind the base, until the root is refreshed', () => {
  const y = part('**Your part.**');
  assert.match(y, /`git branch -d`[^.]*upstream[^.]*`HEAD`/, 'what "merged" is read against');
  assert.match(y, /Before the two commands, run step 7's root refresh/, 'the refresh comes before the delete it makes possible');
  assert.match(y, /never answer a refusal with `-D`/);
  assert.match(y, /refused after the worktree is gone[^.]*tell the user/, 'the branch stays, and someone hears of it');
  assert.ok(y.indexOf('Otherwise keep the worktree and tell the user') < y.indexOf('Before the two commands'), '"Otherwise" still answers the check, not the refresh');
  const f = cleanupFixture();
  // The default branch moved on at the remote; the root checkout has not been refreshed.
  const ahead = path.join(f.d, 'ahead');
  f.git(f.root, 'worktree', 'add', '-q', '-b', 'newbase', ahead, 'main');
  fs.writeFileSync(path.join(ahead, 'b'), 'b\n');
  f.git(ahead, 'add', '-A'); f.git(ahead, 'commit', '-qm', 'B');
  const fixer = path.join(f.d, 'fixer');
  f.git(f.root, 'worktree', 'add', '-q', '--no-track', '-b', 'fix/none', fixer, 'newbase');
  f.git(f.root, 'worktree', 'remove', fixer);
  const del = () => spawnSync(REAL_GIT, ['-C', f.root, 'branch', '-d', 'fix/none'], { env: { ...gitEnv, LC_ALL: 'C' }, encoding: 'utf8' });
  const refused = del();
  assert.notEqual(refused.status, 0, 'a branch with no commit of its own is refused while the root is behind its base');
  assert.match(refused.stderr, /not fully merged/, refused.stderr);
  f.git(f.root, 'merge', '-q', '--ff-only', 'newbase');
  assert.equal(del().status, 0, 'and goes once the root is current');
});

test("followups.md: the fixer can tell whether its tree is the merged one", () => {
  const e = part('**The end.**', '**Your part.**');
  const y = part('**Your part.**');
  const check = e.match(/`(A=\$\(git rev-parse [^`]*<merge sha>\^\{tree\}[^`]*\])`/);
  assert.ok(check, 'the comparison is a command, not a description');
  assert.match(e, /Exit 0 means[^.]*same[^.]*\. Anything else/, 'a comparison that could not be made is not a match');
  assert.match(e, /never moves its own branch/, "a moved branch is one the starting session's cleanup can't match");
  const run = (argv, wt, sha) => spawnSync(argv[0], [...argv.slice(1), '-c', check[1].replace('<merge sha>', sha)], { cwd: wt, env: gitEnv, encoding: 'utf8' }).status;
  const ask = (wt, sha) => run(['sh'], wt, sha);
  const holds = y.match(/`(git merge-base --is-ancestor <merge sha> HEAD)`/);
  const held = (wt, sha) => spawnSync('sh', ['-c', holds[1].replace('<merge sha>', sha)], { cwd: wt, env: gitEnv, encoding: 'utf8' }).status;
  // A squash merge onto an unmoved default branch has the fixer's own tree.
  const same = cleanupFixture();
  const a = same.worktree('fixer', 'fix/a', { merged: false });
  same.git(same.root, 'merge', '-q', '--squash', 'fix/a'); same.git(same.root, 'commit', '-qm', 'squash');
  const merged = same.git(same.root, 'rev-parse', 'HEAD');
  assert.equal(ask(a, merged), 0);
  // A commit this checkout does not have is no match, in a shell where `^` is a glob character too.
  const unknown = '0000000000000000000000000000000000000001';
  assert.notEqual(ask(a, unknown), 0);
  if (shells.includes('zsh')) {
    assert.equal(run(['zsh', '-o', 'extendedglob'], a, merged), 0);
    assert.notEqual(run(['zsh', '-o', 'extendedglob'], a, unknown), 0, 'two failed lookups compared equal');
  }
  // The starting session's check, run as written: the root holds the merge, the fixer's worktree does not.
  assert.equal(held(same.root, merged), 0);
  assert.equal(held(a, merged), 1);
  // One onto a default branch that moved meanwhile does not.
  const moved = cleanupFixture();
  const b = moved.worktree('fixer', 'fix/b', { merged: false });
  fs.writeFileSync(path.join(moved.root, 'other'), 'other work\n');
  moved.git(moved.root, 'add', '-A'); moved.git(moved.root, 'commit', '-qm', 'other work');
  moved.git(moved.root, 'merge', '-q', '--squash', 'fix/b'); moved.git(moved.root, 'commit', '-qm', 'squash');
  assert.equal(ask(b, moved.git(moved.root, 'rev-parse', 'HEAD')), 1);
});

test('merge-pr and followups.md: a fixer started with no issue still has a PR its merge can recognise', () => {
  assert.match(part('**No issue.**', '**Its brief**'), /for which no issue was filed/, 'the PR body has words for it');
  assert.match(deferred, /for which no issue was filed/, 'and step 11 reads those words too');
  assert.match(part('**Its brief**', '**Its authority.**'), /with no issue, the wording \*No issue\* gives/, 'a brief built from the bullets carries the right words');
});

test('merge-pr: a project grant is read again after a build, and the fixer sentence says who does what', () => {
  const step5 = merge.slice(merge.indexOf('5. **Confirm with the user'), merge.indexOf('6. **Merge.**'));
  assert.match(step5, /read it once more right before step 6/, 'a grant the base dropped during the build no longer merges');
  assert.match(step5, /narrows/, 'and the text does not claim the window is closed');
  assert.match(step5, /`git fetch -q <remote> <that commit>`/, 'a base that moved during the build is not in the local store until it is fetched');
  assert.match(step5, /neither is a base that can't be fetched or read/, 'a failed read is not "no change"');
  assert.match(step5, /A file the base does not have grants nothing/, 'a project with one of the two files is not a failed read');
  const step = merge.slice(merge.indexOf('**Then remove what merged'), merge.indexOf('8. **Detect post-merge work.**'));
  assert.match(step, /skips the checkout and pull above in its own worktree/);
  assert.match(step, /nobody runs that checkout for the fixer/, 'the old sentence read as if the starting session did');
  assert.match(step, /`<repo>`[^.]*repository/, 'the block is told which repository merged the PR');
  assert.match(step, /`GH_REPO`/);
  assert.match(merge.slice(0, merge.indexOf('\n---', 4)), /description: [^\n]*worktree[^\n]*deferred/, 'the description names the cleanup and the hand-on');
});

test('the docs say when a followups change applies, and whose worktree the hour never covers', () => {
  const readme = read('README.md');
  assert.match(readme, /`\/merge-pr` reads `followups`[^.]*\.[^.]*base commit[^.]*next merge/);
  assert.match(readme, /within the hour[^,;.]*never this merge's own/);
  assert.match(readme, /With no `followups` section, they are filed as one issue/);
  const example = read('workflow.example.md');
  const preamble = example.slice(0, example.indexOf('\n## '));
  assert.match(preamble, /^- A committed `followups` section[^\n]*`review-rules`/m, 'advice to the author sits in the preamble, which no agent is handed');
  assert.doesNotMatch(example.slice(example.indexOf('## followups')), /deserves/, 'a section body is followed whole, so it holds instructions only');
});

test('afk-merge: an assumption a fix round records has a field in the run-state', () => {
  const afkText = read('skills/afk-merge/SKILL.md');
  assert.match(read('skills/afk-merge/scripts/new-run.sh'), /^#   assumed: none \| /m, 'the format has the field');
  assert.match(afkText, /its `assumed:` line, written under `state\.assumed`/);
  assert.doesNotMatch(afkText, /its `assumed:` line in the run-state\)/);
  assert.match(afkText, /from the run-state for one a fix round raised \(its `state\.assumed`\)/, 'the final report reads the same field');
});

for (const sh of shells) {
  test(`cleanup (${sh}): a GH_REPO set for other work does not point the host at another repository`, () => {
    const f = cleanupFixture();
    const local = f.worktree('local', 'feat/local', { merged: false });
    fs.writeFileSync(path.join(f.d, 'gh.merged.other'), `${f.git(local, 'rev-parse', 'HEAD')}\tfeat/local\t7\told\n`);
    const done = f.worktree('done', 'feat/done');
    const r = f.run(sh, f.root, '', [], { GH_REPO: 'other/repo' });
    assert.equal(r.status, 0, r.out);
    assert.equal(fs.existsSync(local), true, `a branch merged only in another repository was removed\n${r.out}`);
    assert.ok(f.branches().includes('refs/heads/feat/local'), r.out);
    assert.match(r.out, /^cleanup: kept .*\/local \(feat\/local\): no merged PR/m);
    assert.equal(fs.existsSync(done), false, `the merged PR's own repository was not asked\n${r.out}`);
  });

  test(`cleanup (${sh}): a branch PRs merge into in the merged PR's repository is kept whatever GH_REPO says`, () => {
    const f = cleanupFixture();
    const release = f.worktree('release', 'release');
    f.takesPrs('release');
    const r = f.run(sh, f.root, '', [], { GH_REPO: 'other/repo' });
    assert.equal(r.status, 0, r.out);
    assert.equal(fs.existsSync(release), true, r.out);
    assert.match(r.out, /^cleanup: kept .*\/release \(release\): PRs merge into this branch/m);
  });

  test(`cleanup (${sh}): a repository named with its host is asked as that repository`, () => {
    const f = cleanupFixture();
    const done = f.worktree('done', 'feat/done');
    const takes = f.worktree('takes', 'release');
    f.takesPrs('release');
    const r = f.run(sh, f.root, '', [], { GH_REPO: 'other/repo' }, 'ghe.example.com/o/r');
    assert.equal(r.status, 0, r.out);
    assert.equal(fs.existsSync(done), false, r.out);
    assert.equal(fs.existsSync(takes), true, r.out);
    const asked = fs.readFileSync(path.join(f.d, 'gh.asked'), 'utf8').trim().split('\n');
    assert.ok(asked.length >= 2, 'both host queries ran');
    assert.deepEqual([...new Set(asked)], ['ghe.example.com/o/r'], 'every query named the repository with its host');
  });

  test(`cleanup (${sh}): with no repository filled in, nothing is removed`, () => {
    for (const repo of [null, '', 'no-slash', 'o/r; x', '-R/x', '/o/r', 'o/r/', 'o//r', 'a/b/c/d', 'ghe.example.com:8443/o/r']) {
      const f = cleanupFixture();
      const done = f.worktree('done', 'feat/done');
      f.git(f.root, 'branch', 'feat/unheld', 'main');
      f.mergedPr(f.git(f.root, 'rev-parse', 'main'), 'feat/unheld');
      const r = f.run(sh, f.root, '', [], {}, repo);
      assert.equal(r.status, 0, r.out);
      assert.equal(fs.existsSync(done), true, `${JSON.stringify(repo)}: ${r.out}`);
      assert.ok(f.branches().includes('refs/heads/feat/unheld'), `${JSON.stringify(repo)}: ${r.out}`);
      assert.match(r.out, /^cleanup: skipped: the merged PR's repository was not given as \[HOST\/\]OWNER\/NAME$/m, JSON.stringify(repo));
    }
  });

  test(`cleanup (${sh}): a removal git refuses is named, and the worktree and its branch stay`, () => {
    const f = cleanupFixture();
    const wt = f.worktree('stuck', 'feat/stuck');
    fs.writeFileSync(path.join(f.d, 'refuse'), '');
    const r = f.run(sh);
    assert.equal(r.status, 0, r.out);
    assert.equal(fs.existsSync(wt), true, r.out);
    assert.equal(f.registered(wt), true, r.out);
    assert.ok(f.branches().includes('refs/heads/feat/stuck'), r.out);
    assert.match(r.out, /^cleanup: kept .*\/stuck \(feat\/stuck\): git refused to remove it$/m);
  });

  test(`cleanup (${sh}): a worktree whose status can't be read is kept, and the others are still judged`, () => {
    const f = cleanupFixture();
    const blind = f.worktree('blind', 'feat/blind');
    const done = f.worktree('done', 'feat/done');
    fs.writeFileSync(path.join(f.d, 'nostatus'), blind);
    const r = f.run(sh);
    assert.equal(r.status, 0, r.out);
    assert.equal(fs.existsSync(blind), true, r.out);
    assert.ok(f.branches().includes('refs/heads/feat/blind'), r.out);
    assert.match(r.out, /^cleanup: kept .*\/blind \(feat\/blind\): cannot read its status$/m);
    assert.equal(fs.existsSync(done), false, r.out);
  });

  test(`cleanup (${sh}): pipefail in the shell changes nothing`, () => {
    const f = cleanupFixture();
    f.git(f.root, 'branch', 'feat/a-unheld', 'main');
    f.mergedPr(f.git(f.root, 'rev-parse', 'main'), 'feat/a-unheld');
    const locked = f.worktree('z-locked', 'feat/z-locked');
    f.git(f.root, 'worktree', 'lock', locked);
    const second = path.join(f.d, 'z-second');
    const done = f.worktree('z-done', 'feat/z-done');
    f.git(f.root, 'worktree', 'add', '-q', '--force', second, 'feat/z-done');
    fs.writeFileSync(path.join(second, 'untracked'), 'x\n');
    const takes = f.worktree('z-takes', 'release');
    f.takesPrs('release');
    const r = f.run(sh, f.root, '', ['-o', 'pipefail']);
    assert.equal(r.status, 0, r.out);
    assert.equal(fs.existsSync(done), false, r.out);
    assert.equal(fs.existsSync(locked), true, r.out);
    assert.equal(fs.existsSync(takes), true, r.out);
    assert.match(r.out, /^cleanup: removed .*\/z-done; kept its branch feat\/z-done: another worktree holds it$/m, 'the check for a second holder reads a pipeline-free list');
    assert.deepEqual(f.branches(), ['refs/heads/feat/z-done', 'refs/heads/feat/z-locked', 'refs/heads/main', 'refs/heads/release'], r.out);
  });
}
