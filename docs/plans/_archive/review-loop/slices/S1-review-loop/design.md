> **Archived 2026-12-09** — history, not current. Current: [`skills/pr-review/SKILL.md`](../../../../../../skills/pr-review/SKILL.md), [`skills/afk-merge/SKILL.md`](../../../../../../skills/afk-merge/SKILL.md). Still open: https://github.com/Levezze/devkit/issues/90

# S1 Review loop fix — Design

Slice: [`slice.md`](slice.md) · walkthrough: none (no unit in Walk scope) · PRD: [`../../prd.md`](../../prd.md)

Tier: standard

<!-- written by implement --afk -->
Questions: do not block merge

## §3.1.1 Goal and stories

- The first review stays as it is: thorough, and everything worth fixing gets fixed (US-1).
- Every later review is short: it re-checks what the previous review found, reads only the delta, and fails only on serious issues (US-2).
- A later pass means merge. Cheap minor items are fixed or deferred by judgment (US-3).
- Deferred items go into one follow-up issue (US-4).
- Five rounds, or a stall, goes to the user (US-5).

All of it is prose guidance, a few sentences per skill.

## §3.1.2 Files

- `skills/adversarial-reviewer/SKILL.md`: changed. A new `## Re-review` section, and the verdict paragraph points to it.
- `skills/pr-review/SKILL.md`: changed.
  - Find the previous review, and prepend the re-review paragraph to `<run>/rubric.md`.
  - Step 8 drops "guilty until proven innocent" on a re-review.
  - Synthesis treats Minor items as non-failing.
  - The Output gains `Round:` and `Minor (deferrable):`.
  - A line about round 5.
- `skills/fix-pr-review/SKILL.md`: changed.
  - A first review fixes everything worth fixing, as today.
  - On a re-review, minor items may be deferred. It names them in its report and records them nowhere else, because the next review re-checks them (§3.1.5).
- `skills/afk-merge/SKILL.md`: changed.
  - The loop: a re-review PASS goes to merge, the fresh pass is removed, `CYCLE_CAP = 5`, a stall check, and an escalation message.
  - An optional post-merge fixer.
  - The rules list and anti-patterns are updated.
- `skills/merge-pr/SKILL.md`: changed. Step 11 files the passing review's `Minor (deferrable):` items as one public-safe `Follow-ups from #<N>` issue, or lists them in its report.
- `test/review-loop.test.mjs`: added. Pins each rule's wording, like `test/question-policy.test.mjs`. The baseline before this change is 1215 tests, all passing.
- `docs/plans/review-loop/`: this plan.

## §3.1.3 Types

These are the contracts between skills, all text:

- **`Round: <n> — first review | re-review since <sha>`**: a new line in pr-review's Output.
- **`Minor (deferrable):`**: a new Output section.
  - Only a re-review fills it, and it never fails the verdict.
  - On the passing review it is the complete leftover list, because each re-review re-checks what the previous review found.
- **`Follow-ups from #<N>`**: the follow-up issue's title. merge-pr creates it, or appends to it when it already exists.
- `Verdict: PASS` stays exactly as `merge-pr` matches it. `Re-review:` stays, because `test/merge-pr-gate.test.mjs` writes it.

## §3.1.4 How a review knows it is a re-review

The previous review is found the way `merge-pr` already finds one: the latest `Full review: <run>/final.md` line for this PR in this conversation, or `review-findings-file` in this PR's afk-merge run-state file.

- **None found:** this is a first review. A new session starts fresh, and that costs one thorough review.
- **Its `Reviewed head` is an ancestor of the current head and differs from it:** this is a re-review. The round is that review's `Round` + 1, and the delta is `<that sha>..<head>`.
- **That review was `FAIL (peer shortfall)`:** skip it, since it judged nothing.
- **The head is unchanged:** it's the same round run again, not a new one.
- **It isn't an ancestor (a force-push):** this is a first review.

pr-review copies the previous `final.md` into the run directory and prepends one paragraph to its `<run>/rubric.md` copy, which every peer and the sub-agent already read:

> Re-review, round <n>. The previous review is `<run>/previous.md`. Review `git diff <sha>..<head>` and the code it touches, instead of the full PR range your launch line names, and apply the rubric's **Re-review** section.

## §3.1.5 The re-review rule (adversarial-reviewer `## Re-review`)

**Re-check the previous findings first.**
- Before reading the delta, check every finding of the previous review against the current head.
- A finding still unfixed is carried into this review: a serious one still fails, and anything else goes to `Minor (deferrable):`.
- So a fix round that skipped a Critical can't pass just because the Critical falls outside the delta.

**Then the delta.** Only these fail the verdict:

- a broken or not-addressed user story, or a change that misses the user's intent;
- a real bug on a reachable path;
- security, data loss or a destructive migration;
- red CI;
- a broken exported contract (signature, schema, wire format, documented invariant), even where nothing calls it yet.

Everything else (smells, coverage gaps, naming, narrow edge cases in uncalled code) goes under `Minor (deferrable):`. Blocker questions keep their existing rule.

## §3.1.6 Judgment wording (fix-pr-review and afk-merge)

The guidance, close to the user's words:

- **First review:** fix everything worth fixing, small things included. It's cheap, and a fixed PR after one review beats deferring.
- **After that, it's case by case.**
  - If the PR is merge-ready and what's left is minor, merge and defer the rest.
  - If the review exposes many small, cheap issues worth fixing before work continues, fix them in this round.
  - The more rounds have run, the less the main path should block on minor items.
- **Escalation:** at round 5, or sooner if serious findings aren't shrinking or fixes keep adding new ones, stop and go to the user with:
  - what keeps coming back;
  - the options: redesign, merge and defer, or keep going;
  - a recommendation.

In afk-merge, a re-review PASS with Minor items runs one more fix round only when those items are cheap and clearly worth it. Otherwise it merges, and the items reach the issue through merge-pr.

**The follow-up issue is public-safe.** Its body follows pr-review's `comment.md` rule:
- Each item is `file:line` plus a neutral one-line summary that names no person, workspace or source and has no URL.
- An item that can't be summarized without private context is listed by `file:line` alone.
- With no GitHub repo, or when the issue can't be created, the items go in merge-pr's final report instead.

## §3.1.7 Where the old loop mechanics go

| Today | After |
|---|---|
| `Re-review: REDUNDANT \| RECOMMENDED` drives afk-merge | stays as an advisory line on a first review; afk-merge ignores it |
| PASS + RECOMMENDED + findings → forced cycle | first review: fix them (US-1); re-review: judgment (§3.1.6) |
| PASS + RECOMMENDED + none → fresh pass | removed: merge |
| `CYCLE_CAP = 3`, terse stop | 5, the US-5 escalation, an early stop on a stall |
| fix-pr-review: no pushback on Smells or Coverage | unchanged on a first review; on a re-review, defer is allowed |

## §3.1.8 Tests

`test/review-loop.test.mjs` reads the skill files, as `test/question-policy.test.mjs` does, and asserts:

- the rubric's Re-review section re-checks the previous findings before reading the delta, lists the five serious items, and says Minor doesn't fail (US-2);
- pr-review:
  - finds the previous review from the `Full review:` line or `review-findings-file`;
  - skips a peer-shortfall review;
  - its re-review paragraph overrides the launch line's range;
  - its re-review text has no "guilty until proven innocent";
  - the Output has `Round:` and `Minor (deferrable):` (US-2);
- fix-pr-review allows deferral only on a re-review (US-3);
- afk-merge has `CYCLE_CAP = 5`, no fresh pass, and an escalation that names redesign and a recommendation (US-3, US-5);
- merge-pr names `Follow-ups from #`, files `Minor (deferrable):`, keeps the issue body public-safe, and falls back to its report (US-4).

## §3.1.9 Units

| Unit | Goal | Stories | Depends on | Tier | HITL/AFK |
|---|---|---|---|---|---|
| U1.1 | Failing tests in `test/review-loop.test.mjs` | all | — | standard | AFK |
| U1.2 | adversarial-reviewer `## Re-review` + verdict pointer | US-2 | U1.1 | standard | AFK |
| U1.3 | pr-review: previous review, rubric paragraph, hostile line, Output, synthesis, round-5 line | US-2, US-5 | U1.2 | standard | AFK |
| U1.4 | fix-pr-review: first-review rule, re-review deferral | US-1, US-3 | U1.3 | standard | AFK |
| U1.5 | afk-merge: loop, cap, escalation, optional post-merge fixer, rules list | US-3, US-5 | U1.3, U1.4 | standard | AFK |
| U1.6 | merge-pr step 11: public-safe follow-up issue | US-4 | U1.3 | standard | AFK |

Built: U1.1, U1.2, U1.3, U1.4, U1.5, U1.6

## §3.1.10 PRD and slice delta

None. The PRD and slice were written from this design.
