import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// delegate-build's recovery is git-native: every coder works in its own worktree on a named branch
// cut from a committed start, and only a reviewed tree reaches the manager's branch. The git
// blocks themselves are exercised in delegate-build-git.test.mjs; these pin the contract around
// them, in the skill and in the agent it spawns, so the two cannot drift apart.
const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const skill = read('skills/delegate-build/SKILL.md');
const agent = read('claude/agents/low-effort-coder.md');
const template = read('skills/delegate-build/spec-template.md');
const frontmatter = agent.slice(0, agent.indexOf('\n---', 4));
const section = (doc, from, to) => doc.slice(doc.indexOf(from), doc.indexOf(to));

test('every coder runs in its own worktree, by parameter and by its definition', () => {
  assert.match(skill, /isolation: "worktree"/);
  assert.match(frontmatter, /^isolation: worktree$/m);
});

test('the handoff names the checkout, the attempt start and the branch, and the coder uses them in order', () => {
  for (const field of ['Manager checkout:', 'Start: `<from SHA>`', 'Branch: `delegate/<slug>/c<N>-r<k>`']) {
    assert.ok(skill.includes(field), `handoff names ${field}`);
  }
  const setup = section(agent, '## Your worktree', '## `--tdd` mode');
  const guard = setup.indexOf('--show-toplevel');
  const sw = setup.indexOf('git switch -c <branch> <start SHA>');
  assert.ok(guard >= 0 && sw > guard, 'the toplevel guard runs before the switch');
  assert.match(setup, /If either step fails, stop and report without editing or committing anything/);
  assert.match(setup, /Once you\s+are on `<branch>` in your own worktree, commit all your work there/);
  assert.match(setup, /git -c core\.hooksPath=\/dev\/null commit --no-verify --no-gpg-sign/);
});

test('the coder commits only on its own branch and never pushes or moves another', () => {
  const bounds = section(agent, '## Boundaries', '## Report format');
  assert.match(bounds, /Commit only on your own branch/);
  assert.match(bounds, /\*\*Never\*\* push/);
  assert.match(agent, /\*\*Branch:\*\* your toplevel, branch and tip SHA/);
});

test('the chunk base is fixed per chunk, and what the chunk needs is committed before it is taken', () => {
  const wt = section(skill, '### Each coder gets its own worktree', '## Step 4');
  assert.match(wt, /commit every file you wrote that the chunk needs/);
  assert.match(wt, /tests in either mode/);
  assert.match(wt, /never changes for the chunk/);
  assert.match(wt, /still reviewed against the chunk base/);
});

test('every commit that advances a coder branch is transport, and refreshes the tip', () => {
  const review = section(skill, '## Step 4', '### Integrate');
  assert.match(review, /core\.hooksPath=\/dev\/null\s+commit --no-verify --no-gpg-sign`: the coder's branch is transport/);
  assert.match(review, /Every commit that advances the branch[\s\S]*run the review block again and use the\s+`tip` it prints/);
});

test('retries are fresh attempts on new branches, never a resumed coder', () => {
  assert.match(skill, /attempt `r<k\+1>`/);
  assert.match(skill, /fresh attempt, not a resumed coder/);
});

test('a chunk is cleaned up before any later gate, and the run sweeps what is left', () => {
  const integ = section(skill, '### Integrate', '## Step 5');
  assert.match(integ, /Clean up the chunk\*\* as soon as it is integrated, before any later gate runs/);
  const finish = section(skill, '## Step 5', '## Anti-patterns');
  assert.ok(finish.includes('refs/heads/delegate/<slug>/*'));
  assert.match(finish, /allowed only for an extension you made on purpose/);
  assert.doesNotMatch(finish, /Claude\s+Code sweeps/, 'the sweep is unverified, so the skill says "may"');
});

test('the in-place restore machinery and hardcoded worktree paths are gone', () => {
  assert.doesNotMatch(skill, /\.frozen|hash-object|git diff HEAD\b|can't attribute|merge --squash|:!\.claude\/worktrees/);
  assert.match(template, /<run>\/spec\.md/);
  assert.match(template, /relative to the repository root/);
});
