import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// Handing a unit to a cheaper coder (skills/implement/delegate.md) recovers through git: every coder
// works in its own worktree on a named branch cut from a committed start, and only a reviewed tree
// reaches the manager's branch. delegate-build-git.test.mjs runs the scripts; these pin the contract
// around them, in the manager's file and in the agent it starts, so the two cannot drift apart.
const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const skill = read('skills/implement/delegate.md');
const agent = read('claude/agents/low-effort-coder.md');
const frontmatter = agent.slice(0, agent.indexOf('\n---', 4));
const section = (doc, from, to) => doc.slice(doc.indexOf(from), doc.indexOf(to));

test('every coder runs in its own worktree, by parameter and by its definition', () => {
  assert.match(skill, /isolation: "worktree"/);
  assert.match(frontmatter, /^isolation: worktree$/m);
});

test('the handoff names the checkout, the attempt start and the branch, and the coder uses them in order', () => {
  for (const field of ['Manager checkout:', 'Start: `<start SHA>`', 'Branch: `delegate/<slug>/c<N>-r<k>`']) {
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
  const spec = section(skill, '## 2. Write the spec', '## 3. Send the coder');
  assert.match(spec, /Commit everything of yours the chunk needs/);
  assert.match(spec, /a hook that refuses red tests → ask the user, never skip it/);
  assert.match(spec, /it stays the base for every attempt at this chunk/);
});

test('every commit that advances a coder branch is transport, and refreshes the tip', () => {
  const review = section(skill, '## 4. Review it', '## 5. Land it');
  assert.match(review, /core\.hooksPath=\/dev\/null commit --no-verify --no-gpg-sign`: that branch is only transport/);
  assert.match(review, /Every commit there moves the tip, so run `review\.sh` again/);
});

test('retries are fresh attempts on new branches, never a resumed coder', () => {
  assert.match(skill, /a new attempt, with a fresh coder/);
});

test('a chunk is cleaned up before any later gate, and the run sweeps what is left', () => {
  const land = section(skill, '## 5. Land it', '## 6. Finish');
  assert.match(land, /`cleanup\.sh <run> "refs\/heads\/delegate\/<slug>\/c<N>-\*"` at once, before any wider check/);
  const finish = skill.slice(skill.indexOf('## 6. Finish'));
  assert.ok(finish.includes('refs/heads/delegate/<slug>/*'));
  assert.match(finish, /may differ only by an extension you made on purpose/);
});

test('the spec is a file the coder can read, with paths that work in its own worktree', () => {
  const spec = section(skill, '## 2. Write the spec', '## 3. Send the coder');
  assert.match(spec, /<run>\/spec\.md/);
  assert.match(spec, /relative to the repository root/);
});
