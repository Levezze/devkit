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
