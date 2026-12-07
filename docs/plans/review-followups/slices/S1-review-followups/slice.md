# S1 review-followups

Parent PRD: [`../../prd.md`](../../prd.md)

## What to build

After a merge, `merge-pr` hands the review's deferred items to a fixer subagent, marks the follow-up issue so it can be told from PRD and slice issues, and removes the worktrees and local branches of merged work. Between the open PR and the merge, the skills keep the agent going: they end the turn only for a decision that is the user's.

Design: [`design.md`](design.md)

## Acceptance criteria

- [ ] `devkit-config followups` resolves like `tracking`, from the machine's or a project's settings (US-4).
- [ ] `merge-pr` files the issue as `[DEFERRED] Follow-ups from #<N>` with the `deferred` label, then follows the `followups` setting: by default it starts one fixer subagent, which closes or updates the issue and reports back (US-1, US-2, US-4, US-5, US-6).
- [ ] `afk-merge` no longer has its own follow-ups paragraph (US-4).
- [ ] After a merge, a clean worktree whose branch tip is a merged PR's head is removed with its local branch; a dirty, locked or unmerged one is left and named. A test runs the block against scratch repositories (US-3).
- [ ] `pr-review`, `fix-pr-review`, `implement` and the workflow section tell the agent to go on to the next step, and name the cases that still end the turn (US-7).
- [ ] `npm test` is green.

## Stories addressed

US-1, US-2, US-3, US-4, US-5, US-6, US-7

## Tier

deep · AFK

## Blocked by

None.
