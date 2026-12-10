> **Archived 2026-12-09** — history, not current. Current: [`skills/pr-review/SKILL.md`](../../../../../../skills/pr-review/SKILL.md), [`skills/afk-merge/SKILL.md`](../../../../../../skills/afk-merge/SKILL.md). Still open: https://github.com/Levezze/devkit/issues/90

# S1 Review loop fix

Parent PRD: [`../../prd.md`](../../prd.md)

## What to build

Prose changes to five review skills so that round 1 fixes everything worth fixing, later rounds review only the delta and fail only on serious issues, a later-round pass merges, leftovers go to one follow-up issue, and the loop escalates to the user at five rounds or when it stalls.

Design: [`design.md`](design.md)

## Acceptance criteria

- [x] `adversarial-reviewer` defines a re-review: re-check the previous findings, delta scope, the serious list, and minor findings listed without failing (US-2).
- [x] `pr-review` detects an earlier review of the same PR, marks the run as a re-review for every reviewer, and drops "guilty until proven innocent" from re-reviews (US-2).
- [x] `fix-pr-review` may defer minor items on a re-review (US-3).
- [x] `afk-merge` merges on a re-review PASS, drops the fresh pass, caps at 5 and escalates with options and a recommendation (US-3, US-5).
- [x] `merge-pr` files the passing review's Minor items as one public-safe `Follow-ups from #<N>` issue after the merge, or lists them in its report (US-4).
- [x] `test/review-loop.test.mjs` pins each rule; `npm test` is green.

## Stories addressed

US-1, US-2, US-3, US-4, US-5

## Tier

standard (instruction files) · AFK

## Blocked by

None.
