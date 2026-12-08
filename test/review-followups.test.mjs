// Behaviour pins for the review-followups slice (docs/plans/review-followups): the `followups`
// settings section, what merge-pr does with a review's deferred items, the cleanup of merged
// worktrees, and the rule that the review, fix and merge skills keep the agent going.
// Run: node --test test/review-followups.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { shells, gitIn, stepBlock, HOSTILE, HOSTILE_DIR } from './helpers/pr-fixture.mjs';
import { devkitConfigFixtures, write, body, source } from './helpers/devkit-config-fixtures.mjs';

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const { sandbox, repo, run } = devkitConfigFixtures();

// --- U1.1: the followups setting ---

test('followups is a settings section: default when nothing is configured', () => {
  const { root, home } = sandbox();
  const dir = repo(path.join(root, 'proj'));
  const r = run(dir, home, 'followups');
  assert.equal(r.code, 0, r.err);
  assert.equal(source(r.out), 'default');
  assert.equal(body(r.out), '');
});

test('followups resolves from the machine and from a committed project file, and none switches it off', () => {
  const { root, home } = sandbox();
  const dir = repo(path.join(root, 'proj'));
  write(path.join(home, 'workflow.md'), '## followups\nFile the issue and stop.\n');
  const user = run(dir, home, 'followups');
  assert.equal(body(user.out), 'File the issue and stop.');
  assert.match(source(user.out), /\(user\)/);
  write(path.join(dir, '.devkit', 'workflow.md'), '## followups\nnone\n');
  const project = run(dir, home, 'followups');
  assert.equal(body(project.out), 'none');
  assert.match(source(project.out), /\(project\)/);
  assert.doesNotMatch(run(dir, home, '--doctor').out + run(dir, home, '--doctor').err, /unknown section "## followups"/);
});

test('followups is listed wherever the sections are named', () => {
  for (const f of ['README.md', 'share/workflow-setup.md', 'claude/devkit-workflow.md', 'skills/setup-project/SKILL.md']) {
    assert.match(read(f), /`?followups`?/, f);
  }
  assert.match(read('share/workflow-setup.md'), /Only eight names exist/);
  assert.match(read('share/workflow-setup.md'), /^### followups: /m);
});

// --- U1.2: the issue's mark and the fixer ---

const merge = read('skills/merge-pr/SKILL.md');
const deferred = merge.slice(merge.indexOf('**Deferred items.**'), merge.indexOf('When the PR body has a `## Assumptions & Deviations` section'));

test('merge-pr marks the follow-up issue by title and label', () => {
  assert.match(deferred, /`\[DEFERRED\] Follow-ups from #<N>`/);
  assert.match(deferred, /label `deferred`/);
  assert.match(deferred, /gh label create deferred/);
  assert.match(deferred, /title alone/, 'a tracker or a permission without labels still marks it');
  assert.match(deferred, /`Follow-ups from #<N>`[^.]*before/, 'an issue filed under the old title is still appended to');
});

test('merge-pr reads the followups setting and points at the fixer rules', () => {
  assert.match(deferred, /devkit-config followups/);
  assert.match(deferred, /\[`followups\.md`\]\(followups\.md\)/);
  assert.match(deferred, /`none`/);
});

test('followups.md: the fixer is a subagent of the merging session, one at a time', () => {
  const f = read('skills/merge-pr/followups.md');
  assert.match(f, /subagent/);
  assert.match(f, /session that merged/);
  assert.match(f, /own worktree/);
  assert.match(f, /updated default branch/);
  assert.match(f, /still running[^.]*send it/i, 'a second merge feeds the running fixer');
  assert.match(f, /no (subagent|background agent)[^.]*waiting/i, 'a harness without one says the issue waits');
});

test('followups.md: what the fixer is given and how far it goes', () => {
  const f = read('skills/merge-pr/followups.md');
  assert.match(f, /`Minor \(deferrable\):`/);
  assert.match(f, /never (from )?the issue body/i);
  assert.match(f, /\/pr-review/);
  assert.match(f, /\/fix-pr-review/);
  assert.match(f, /\/merge-pr/);
  assert.match(f, /no more authority/i);
  assert.match(f, /already fixed or removed/i, 'a stale item is dropped, and said so');
});

test('followups.md: questions go up to the session, and the fixer ends by updating the issue', () => {
  const f = read('skills/merge-pr/followups.md');
  assert.match(f, /what the user meant/i);
  assert.match(f, /assumed:/);
  assert.match(f, /Closes #/);
  assert.match(f, /comment/i, 'items left over are recorded on the issue');
  assert.match(f, /report/i);
  assert.match(f, /session that started/i);
  assert.match(f, /tells? the user/i);
});

test('afk-merge no longer carries its own follow-ups rule', () => {
  const afk = read('skills/afk-merge/SKILL.md');
  assert.doesNotMatch(afk, /Follow-ups \(optional\)/);
  assert.doesNotMatch(afk, /you may start one/);
  assert.match(afk, /^Follow-ups: /m, 'the final report still names the issue');
});

// --- U1.3: merged worktrees and branches are removed ---

const gitEnv = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.invalid' };
const cleanup = () => stepBlock(merge, '**Then remove what merged', '8. **Detect post-merge work.**');

// A root checkout on main with one commit, and a stub gh that answers `gh pr list --state merged`
// from the file gh.merged (head commit, head branch, base branch per line), or fails when gh.fail
// exists. Any other gh call fails.
function cleanupFixture() {
  const git = gitIn(gitEnv);
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'cleanup-')));
  const root = path.join(d, 'root');
  git(d, 'init', '-q', '-b', 'main', root);
  fs.writeFileSync(path.join(root, 'a'), 'a\n');
  git(root, 'add', '-A'); git(root, 'commit', '-qm', 'A');
  fs.mkdirSync(path.join(d, 'bin'));
  fs.writeFileSync(path.join(d, 'bin/gh'), `#!/bin/sh\n[ -f "${d}/gh.fail" ] && exit 1\ncase "$*" in "pr list --state merged "*) cat "${d}/gh.merged"; exit 0 ;; esac\nexit 1\n`, { mode: 0o755 });
  fs.writeFileSync(path.join(d, 'gh.merged'), '');
  const f = { d, root, git, merged: [] };
  // A worktree on a new branch with one commit of its own. `merged` records a merged PR whose
  // head is that commit, into `base`.
  f.worktree = (name, branch, { merged = true, base = 'main' } = {}) => {
    const wt = path.join(d, name);
    git(root, 'worktree', 'add', '-q', '-b', branch, wt, 'main');
    fs.writeFileSync(path.join(wt, 'work'), `${name}\n`);
    git(wt, 'add', '-A'); git(wt, 'commit', '-qm', name);
    if (merged) f.mergedPr(git(wt, 'rev-parse', 'HEAD'), branch, base);
    return wt;
  };
  f.mergedPr = (oid, branch, base = 'main') => {
    f.merged.push(`${oid}\t${branch}\t${base}`);
    fs.writeFileSync(path.join(d, 'gh.merged'), `${f.merged.join('\n')}\n`);
  };
  f.run = (sh, cwd = root) => {
    const file = path.join(d, 'cleanup.sh');
    fs.writeFileSync(file, cleanup());
    const r = spawnSync(sh, [file], { cwd, env: { ...gitEnv, PATH: `${d}/bin:${gitEnv.PATH}` }, encoding: 'utf8' });
    return { out: `${r.stdout}${r.stderr}`, status: r.status };
  };
  f.branches = () => git(root, 'for-each-ref', '--format=%(refname)', 'refs/heads').split('\n');
  f.registered = (wt) => git(root, 'worktree', 'list', '--porcelain').split('\n').includes(`worktree ${wt}`);
  f.pwned = () => [d, root].some((p) => fs.existsSync(path.join(p, 'PWNED')));
  return f;
}

for (const sh of shells) {
  test(`cleanup (${sh}): a clean worktree whose branch tip is a merged PR's head goes, with its branch`, () => {
    const f = cleanupFixture();
    const wt = f.worktree('done', 'feat/done');
    const r = f.run(sh);
    assert.equal(r.status, 0, r.out);
    assert.equal(fs.existsSync(wt), false, r.out);
    assert.equal(f.registered(wt), false, r.out);
    assert.equal(f.branches().includes('refs/heads/feat/done'), false, r.out);
    assert.match(r.out, /^cleanup: removed .*\/done \(feat\/done\)$/m);
    assert.deepEqual(f.branches(), ['refs/heads/main'], 'main is never touched');
  });

  test(`cleanup (${sh}): live work is kept and named`, () => {
    const f = cleanupFixture();
    const dirty = f.worktree('dirty', 'feat/dirty');
    fs.writeFileSync(path.join(dirty, 'untracked'), 'x\n');
    const edited = f.worktree('edited', 'feat/edited');
    fs.writeFileSync(path.join(edited, 'work'), 'changed\n');
    const locked = f.worktree('locked', 'feat/locked');
    f.git(f.root, 'worktree', 'lock', locked);
    const unmerged = f.worktree('unmerged', 'feat/unmerged', { merged: false });
    const moved = f.worktree('moved', 'feat/moved');
    fs.writeFileSync(path.join(moved, 'more'), 'more\n');
    f.git(moved, 'add', '-A'); f.git(moved, 'commit', '-qm', 'after the merge');
    const detached = path.join(f.d, 'detached');
    f.git(f.root, 'worktree', 'add', '-q', '--detach', detached, 'main');
    const r = f.run(sh);
    assert.equal(r.status, 0, r.out);
    for (const wt of [dirty, edited, locked, unmerged, moved, detached]) {
      assert.equal(fs.existsSync(wt), true, `${wt} was removed\n${r.out}`);
      assert.equal(f.registered(wt), true, `${wt} was unregistered\n${r.out}`);
    }
    for (const b of ['dirty', 'edited', 'locked', 'unmerged', 'moved']) assert.ok(f.branches().includes(`refs/heads/feat/${b}`), `feat/${b} was deleted\n${r.out}`);
    assert.match(r.out, /^cleanup: kept .*\/dirty \(feat\/dirty\): .*(uncommitted|untracked)/m);
    assert.match(r.out, /^cleanup: kept .*\/edited \(feat\/edited\): .*(uncommitted|untracked)/m);
    assert.match(r.out, /^cleanup: kept .*\/locked.*: locked/m);
    assert.match(r.out, /^cleanup: kept .*\/unmerged \(feat\/unmerged\): no merged PR/m);
    assert.match(r.out, /^cleanup: kept .*\/moved \(feat\/moved\): no merged PR/m);
    assert.match(r.out, /^cleanup: kept .*\/detached.*: detached/m);
    assert.doesNotMatch(r.out, /cleanup: removed/);
  });

  test(`cleanup (${sh}): the worktree the block runs from is kept, and one that takes PRs is never removed`, () => {
    const f = cleanupFixture();
    const own = f.worktree('own', 'feat/own');
    const other = f.worktree('other', 'feat/other');
    // A long-lived branch: its tip is the head of a merged PR into main, and PRs merge into it.
    const staging = f.worktree('staging', 'staging');
    f.mergedPr(f.git(f.root, 'rev-parse', 'main'), 'feat/older', 'staging');
    const r = f.run(sh, own);
    assert.equal(r.status, 0, r.out);
    assert.equal(fs.existsSync(own), true, r.out);
    assert.match(r.out, /^cleanup: kept .*\/own \(feat\/own\): .*session/m);
    assert.equal(fs.existsSync(other), false, 'a sibling is still swept from inside a worktree');
    assert.equal(fs.existsSync(staging), true, r.out);
    assert.ok(f.branches().includes('refs/heads/staging'), r.out);
    assert.match(r.out, /^cleanup: kept .*\/staging \(staging\): .*PRs merge into/m);
  });

  test(`cleanup (${sh}): a merged branch with no worktree goes too, and the default branch never does`, () => {
    const f = cleanupFixture();
    const wt = f.worktree('gone', 'feat/gone');
    f.git(f.root, 'worktree', 'remove', wt);
    f.git(f.root, 'branch', 'feat/open', 'main');
    // main's own tip as the head of a merged PR (a main -> production promotion by PR).
    f.mergedPr(f.git(f.root, 'rev-parse', 'main'), 'main', 'production');
    f.mergedPr(f.git(f.root, 'rev-parse', 'main'), 'feat/open-other-name', 'main');
    const r = f.run(sh);
    assert.equal(r.status, 0, r.out);
    assert.deepEqual(f.branches(), ['refs/heads/feat/open', 'refs/heads/main'], r.out);
    assert.match(r.out, /^cleanup: removed branch feat\/gone/m);
  });

  test(`cleanup (${sh}): with no answer from the host, nothing is removed`, () => {
    const f = cleanupFixture();
    const wt = f.worktree('done', 'feat/done');
    fs.writeFileSync(path.join(f.d, 'gh.fail'), '');
    const r = f.run(sh);
    assert.equal(r.status, 0, r.out);
    assert.equal(fs.existsSync(wt), true, r.out);
    assert.ok(f.branches().includes('refs/heads/feat/done'), r.out);
    assert.match(r.out, /^cleanup: skipped: .*host/m);
  });

  test(`cleanup (${sh}): a hostile branch name and directory are data`, () => {
    const f = cleanupFixture();
    const wt = f.worktree(HOSTILE_DIR, HOSTILE);
    const kept = f.worktree(`${HOSTILE_DIR}-kept`, `${HOSTILE}-kept`, { merged: false });
    const r = f.run(sh);
    assert.equal(r.status, 0, r.out);
    assert.equal(f.pwned(), false, r.out);
    assert.equal(fs.existsSync(wt), false, r.out);
    assert.equal(fs.existsSync(kept), true, r.out);
    assert.deepEqual(f.branches(), [`refs/heads/${HOSTILE}-kept`, 'refs/heads/main'], r.out);
    assert.ok(r.out.includes(`cleanup: removed ${wt} (${HOSTILE})`), r.out);
  });
}

test('merge-pr says where the cleanup runs and what it reports', () => {
  const step = merge.slice(merge.indexOf('**Then remove what merged'), merge.indexOf('8. **Detect post-merge work.**'));
  assert.match(step, /root checkout/);
  assert.match(step, /never .*remote branch/i);
  assert.doesNotMatch(cleanup(), /--force|push|worktree prune/, 'no forced removal, no remote change, no prune');
  assert.match(merge.slice(merge.indexOf('11. **Final state.**')), /cleanup/, 'the report carries the cleanup lines');
});

// --- U1.4: the skills keep the agent going ---

const review = read('skills/pr-review/SKILL.md');
const fix = read('skills/fix-pr-review/SKILL.md');
const implement = read('skills/implement/SKILL.md');
const afk = read('skills/afk-merge/SKILL.md');
const workflow = read('claude/devkit-workflow.md');

test('pr-review: the enclosing request decides what follows the findings', () => {
  assert.doesNotMatch(review, /stop and wait/i);
  assert.match(review, /enclosing request decides/);
  assert.match(review, /asked only for a review[^.]*\bend/i, 'a bare /pr-review still ends at the findings');
  assert.match(review, /FAIL[^.]*`\/fix-pr-review`[^.]*PASS[^.]*`\/merge-pr`/);
  assert.match(review, /don't end the turn/i);
});

test('pr-review itself stays read-only', () => {
  assert.match(review, /^## Read-only — NEVER apply fixes$/m);
  assert.match(review, /Do NOT edit code, tests, configs, or documentation in response to findings\./);
  assert.match(review, /Do NOT delegate fixes to subagents\./);
  assert.match(review, /fixes are `\/fix-pr-review`'s/i, 'going on means handing over, not fixing from here');
});

test('pr-review names the outcomes that still end the turn', () => {
  const keep = review.slice(review.indexOf('enclosing request decides'), review.indexOf('## Run directory'));
  assert.match(keep, /blocker question/);
  assert.match(keep, /peer shortfall/);
  assert.match(keep, /round[- ]5/i);
});

test('fix-pr-review: a pushback is recorded and the round goes on', () => {
  assert.doesNotMatch(fix, /STOP and wait for user decision/);
  assert.doesNotMatch(fix, /halts execution even under auto mode/);
  const step4 = fix.slice(fix.indexOf('### 4. '), fix.indexOf('### 5. '));
  assert.match(step4, /doesn't wait for the user/i);
  assert.match(step4, /`Pushed back:`/);
  assert.match(step4, /next (`\/pr-review`|review) weighs/i);
  assert.match(step4, /what the user meant[^.]*blocker question/i, 'a pushback on intent is a question for the user');
});

test('fix-pr-review: a failing review with every finding pushed back goes to the user', () => {
  const step7 = fix.slice(fix.indexOf('### 7. '), fix.indexOf('### 8. '));
  assert.match(step7, /nothing to commit/);
  assert.match(step7, /head (didn't|did not|doesn't) move/i);
  assert.match(step7, /FAIL[^.]*(put|goes?)[^.]*to the user/i, 'another review of the same head would only repeat this one');
  assert.match(step7, /PASS[^.]*`\/merge-pr`/, 'a passing review with nothing left to fix goes on to the merge');
  assert.match(step7, /accept/i, 'the user can accept a finding by name');
});

test('fix-pr-review: after the push it goes back to the review', () => {
  const step8 = fix.slice(fix.indexOf('### 8. '), fix.indexOf('## Anti-patterns'));
  assert.match(step8, /`\/pr-review`/);
  assert.match(step8, /enclosing request/);
  assert.match(step8, /don't end the turn/i);
});

test('implement: an interactive run goes on from the open PR, and still never merges', () => {
  assert.doesNotMatch(implement, /stop at the open PR/i);
  assert.match(implement, /\*\*This skill never merges\*\*/);
  const six = implement.slice(implement.indexOf('## 6. '));
  assert.match(six, /\*\*Interactive\.\*\*[^\n]*go on to `\/pr-review`/);
  assert.match(six, /\*\*AFK\.\*\*[^\n]*`\/afk-merge <PR URL>/);
  assert.doesNotMatch(implement, /then wait for the go/, 'a unit checkpoint shows the result and goes on');
});

test('merge-pr step 5 says what merge authority is, and asks only without it', () => {
  const five = merge.slice(merge.indexOf('5. **Confirm'), merge.indexOf('6. **Merge.**'));
  assert.match(five, /merge authority/i);
  assert.match(five, /in this conversation/);
  assert.match(five, /project's instructions/);
  assert.match(five, /unattended run/);
  assert.match(five, /Without (it|merge authority)[^.]*ask/i);
  assert.match(five, /--production/, 'production and destructive steps keep their own gates');
});

test('the workflow section: after the PR opens the loop runs without ending the turn', () => {
  const line = workflow.split('\n').find((l) => l.startsWith('**After the PR opens:**'));
  assert.ok(line, 'the After the PR opens line');
  assert.match(line, /without ending the turn/);
  assert.match(line, /decision that is the user's/);
  assert.match(line, /blocker question/);
  assert.match(line, /merge authority/);
  assert.match(line, /gates? (each|the) skills? names?/, 'the list is not closed: each skill keeps its own gates');
  assert.match(line, /asked only for a review/i);
});

test('afk-merge is permissions: it quotes no stop the sub-skills no longer have', () => {
  assert.doesNotMatch(afk, /After presenting findings, stop and wait/);
  assert.doesNotMatch(afk, /STOP and wait for user decision on the pushback rows/);
  assert.doesNotMatch(afk, /pushback gate/);
  assert.doesNotMatch(afk, /"just go/);
  const override = afk.slice(afk.indexOf('## Authorization override'), afk.indexOf('## Run-state file'));
  assert.match(override, /merge authority/);
  assert.match(override, /risk gate/);
  assert.match(override, /Destructive migration/, 'the gates that can not be pre-authorized stay');
  assert.match(afk, /if the fix round committed nothing \(the head didn't move\)/, 'its own handling of an all-pushback round stays');
});
