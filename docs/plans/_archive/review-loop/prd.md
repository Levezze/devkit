> **Archived 2026-12-09** — history, not current. Current: [`skills/pr-review/SKILL.md`](../../../../skills/pr-review/SKILL.md), [`skills/afk-merge/SKILL.md`](../../../../skills/afk-merge/SKILL.md). Still open: https://github.com/Levezze/devkit/issues/90

# Review loop fix — PRD

## §1.1 Problem and why now

PR reviews get stuck in a loop of fixes that takes longer than writing the PR: one `/afk-merge` run went 15 cycles. Every review round re-reads the whole diff with the instruction to be hostile, any Smell fails the review, and afk-merge forces extra cycles even after a pass. Fresh reviewers told to be hostile find new small things every round.

## §1.2 Who

- **The developer** runs `/pr-review`, `/fix-pr-review` and `/merge-pr` by hand, or `/implement --afk` and `/afk-merge` unattended. They decide scope and "done".
- **The implementing agent** runs those skills and has to decide when a PR is ready.

## §1.3 User stories

- **US-1** — As the implementing agent, when the first review of a PR comes back, I fix everything worth fixing, small things included, so that a PR usually ships after one review.
- **US-2** — As a reviewer on a later round, when I re-review a PR, I read only what changed since the last review and what it touches, and I fail the PR only on serious issues, so that I stop mining unchanged code for new nits.
- **US-3** — As the implementing agent, when a later-round review passes, I merge. Before that, I fix the minor items that are cheap and worth fixing, and defer the rest. The more rounds have run, the more I defer.
- **US-4** — As the developer, when items are deferred, I find them in one follow-up GitHub issue per PR, linked from the PR, so nothing is lost and the plan folder on the PR branch is never edited after a review.
- **US-5** — As the developer, when a PR reaches five rounds, or serious findings stop shrinking sooner, I get one message: what keeps coming back, the options (redesign, merge and defer, keep going) and a recommendation.

## §1.4 Outcome

- A second-round review of a PR fails only for a serious issue: broken intent or a broken story, a real bug, security or data loss, red CI, or a broken exported contract (US-2).
- `/afk-merge` merges on a second-round PASS, with no forced extra cycle and no "fresh pass" (US-3).
- Its cycle cap is 5, and reaching it, or stalling sooner, ends in the escalation of US-5.
- Deferred items land in one issue titled `Follow-ups from #<N>` (US-4).
- The test suite pins each of these rules where the skills state them.

## §1.5 Scope

In: `adversarial-reviewer`, `pr-review`, `fix-pr-review`, `afk-merge` and `merge-pr`, prose only, plus one test file.

Out:
- per-skill hooks (their own tiny PR later);
- the `plan-review` skill (its own plan);
- a background fixer protocol (optional, after the merge, harness permitting);
- any counter, status, policy hash or script.
