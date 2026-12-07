// Behaviour pins for the review-followups slice (docs/plans/review-followups): the `followups`
// settings section, what merge-pr does with a review's deferred items, the cleanup of merged
// worktrees, and the rule that the review, fix and merge skills keep the agent going.
// Run: node --test test/review-followups.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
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
