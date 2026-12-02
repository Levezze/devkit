import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// delegate-build's recovery is git-native: every coder works in its own worktree on a named branch
// cut from a committed base, and only a reviewed tip reaches the manager's branch. These pin that
// contract in the skill and in the agent it spawns, so the two cannot drift apart.
const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const skill = read('skills/delegate-build/SKILL.md');
const agent = read('claude/agents/low-effort-coder.md');
const template = read('skills/delegate-build/spec-template.md');
const frontmatter = agent.slice(0, agent.indexOf('\n---', 4));
const BRANCH = 'delegate/<slug>/c<N>-r<k>';

test('every coder runs in its own worktree, by parameter and by its definition', () => {
  assert.match(skill, /isolation: "worktree"/);
  assert.match(frontmatter, /^isolation: worktree$/m);
});

test('the coder checks it is isolated, then cuts the named branch from the base, before any edit', () => {
  const setup = agent.slice(agent.indexOf('## Your worktree'), agent.indexOf('## `--tdd` mode'));
  const guard = setup.indexOf('--show-toplevel');
  const sw = setup.indexOf('git switch -c <branch> <base SHA>');
  assert.ok(guard >= 0 && sw > guard, 'the toplevel guard runs before the switch');
  assert.match(setup, /commit all your work on your branch/);
  assert.ok(skill.includes(BRANCH));
  for (const field of ['Manager checkout:', 'Base:', 'Branch:']) assert.ok(skill.includes(field), `handoff names ${field}`);
});

test('the coder commits only on its own branch and never pushes or moves another', () => {
  const bounds = agent.slice(agent.indexOf('## Boundaries'), agent.indexOf('## Report format'));
  assert.match(bounds, /Commit only on your own branch/);
  assert.match(bounds, /\*\*Never\*\* push/);
  assert.doesNotMatch(bounds, /Never\*\* stage/);
  assert.match(agent, /\*\*Branch:\*\* your toplevel, branch and tip SHA/);
});

test('review diffs the base against the tip, and frozen tests are checked the same way', () => {
  const review = skill.slice(skill.indexOf('## Step 4'), skill.indexOf('### Integrate'));
  assert.match(review, /git merge-base --is-ancestor <base> <tip>/);
  assert.match(review, /git diff --name-status <base> <tip>/);
  assert.match(review, /git diff --quiet <base> <tip> -- <test paths>/);
  assert.match(review, /status --porcelain -uall/, 'uncommitted leftovers are found');
  assert.match(review, /restore --source=<base>/, 'out-of-list paths are reverted on the branch');
});

// git-commit stops on anything already staged, so integration leaves the chunk unstaged for it and
// proves afterwards that the commit is the reviewed tree.
test('integration commits exactly the reviewed tree and resolves conflicts outside the checkout', () => {
  const integ = skill.slice(skill.indexOf('### Integrate'), skill.indexOf('## Step 5'));
  assert.match(integ, /git diff --binary HEAD <tip> \| git apply/);
  assert.match(integ, /git diff --quiet <tip> HEAD/);
  assert.doesNotMatch(integ, /merge --squash|git add/);
  assert.match(integ, /never in\s+your checkout/);
});

test('retries are fresh attempts on new branches, never a resumed coder', () => {
  assert.match(skill, /attempt `r<k\+1>`/);
  assert.match(skill, /fresh attempt, not a resumed coder/);
});

test('cleanup touches only this run\'s branches and unlocks before removing', () => {
  const finish = skill.slice(skill.indexOf('## Step 5'), skill.indexOf('## Anti-patterns'));
  assert.ok(finish.includes("git branch --list 'delegate/<slug>/*'"));
  assert.ok(finish.indexOf('git worktree unlock') < finish.indexOf('git worktree remove'));
  assert.match(finish, /git branch -D <branch>/);
});

test('clean-tree checks exclude the coders\' worktrees', () => {
  assert.ok(skill.includes(":!.claude/worktrees"));
});

test('the in-place restore machinery is gone', () => {
  assert.doesNotMatch(skill, /\.frozen|hash-object|git diff HEAD|can't attribute/);
  assert.match(template, /## Run ledger/);
  assert.match(template, /relative to the repository root/);
});
