> **Archived 2026-12-09** — history, not current. Current: [`skills/pr-review/SKILL.md`](../../../../skills/pr-review/SKILL.md), [`skills/afk-merge/SKILL.md`](../../../../skills/afk-merge/SKILL.md). Still open: https://github.com/Levezze/devkit/issues/90

# Review loop fix

Stop PR reviews from looping on small fixes: round 1 fixes everything worth fixing, later rounds check only the delta for serious issues, and five rounds or a stall goes to the user.

## §0.1 Where we are

- **Step:** archived, 2026-12-09
- **Next action:** S1 merges through `/afk-merge`; then plan the `plan-review` skill (P-2) and the `afk-pr-merge` rename (P-3), each as its own plan.
- **Waiting on:** nothing
- **Slices still needing a design:** none
- **Views:** none (tracking and publish are default)

## §0.2 Card

```
PLAN  review-loop                          fix · size S (ok)
─────────────────────────────────────────────────────────────────────────────
Route      plan-implementation
Due        none
Repos      devkit                                 (from: request)
Exists     the loop itself: pr-review, adversarial-reviewer, fix-pr-review,
           afk-merge, merge-pr

Docs       docs/plans/review-loop/   (detected: docs/plans/ in this repo)
Tracking   none
Publish    plan folder only
Review     deep: none · standard: all (instruction files) · light: none
           security floor on every tier
Walk       deep units
Estimates  off

Ends when  design (+ walkthrough) written → PRD delta → views updated
```

## §0.3 Roadmap

```mermaid
flowchart TD
  subgraph now["Now · no date"]
    S1["S1 review loop fix"]
  end
```

| Slice | Bucket | Stories | Blocked by | Status | Tracker | Published |
|---|---|---|---|---|---|---|
| S1 review-loop | Now | US-1, US-2, US-3, US-4, US-5 | — | done | | |

## §0.4 Frozen scope

| ID | Not before | Why |
|---|---|---|

## §0.5 Decisions

| ID | Decision | Argued in | Date |
|---|---|---|---|
| D-1 | The card in §0.2. | §0.2 | 2026-12-05 |
| D-2 | Prose only: no counters, statuses, hashes or scripts. Mechanisms belong to the [orchestration tool]. | R-0 | 2026-12-05 |
| D-3 | Round 1 fixes everything worth fixing, small things included. | R-0, US-1 | 2026-12-05 |
| D-4 | A re-review reads only the delta since the last reviewed head, and fails only on the serious list (design §3.1.5). | R-1, design §3.1.5 | 2026-12-05 |
| D-5 | A re-review PASS means merge. afk-merge's forced cycle and fresh pass are removed. | R-1, design §3.1.7 | 2026-12-05 |
| D-6 | Deferred items go to one GitHub issue per PR (`Follow-ups from #<N>`), never to the plan folder: editing it on the PR branch moves the head and voids the review. | R-1 | 2026-12-05 |
| D-7 | Cap 3 → 5, with an escalation of options and a recommendation. Stop sooner when serious findings don't shrink. | R-0, US-5 | 2026-12-05 |
| D-8 | The previous review is found the way merge-pr finds one: the `Full review:` line, or afk-merge's `review-findings-file`. A re-review first re-checks every finding of the previous review, so a skipped fix can't pass by falling outside the delta. | design §3.1.4–5 | 2026-12-06 |
| D-9 | `merge-pr` joins the four skills from R-1 as a fifth file. It owns filing the follow-up issue after the merge, from the passing review's `Minor (deferrable):` alone, and keeps it public-safe like pr-review's question comment. | design §3.1.2, §3.1.6 | 2026-12-06 |
| D-10 | The background fixer is optional and runs after the merge, on a fresh branch off main, only where the harness supports background agents. | R-0 | 2026-12-05 |

## §0.6 Open questions

| ID | Question | Asked in | Status |
|---|---|---|---|
| Q-23 | Should a finding fix-pr-review pushed back on, with its reason, be judged on that reason by the re-review instead of from scratch? (blocker: false; options: judged on the reason, passed in previous.md / re-judged from scratch every round; built: judged on the reason) | pr-review, PR #68 | answered: "Judge on the reason (Recommended)" |
| Q-24 | What does the escalation's "merge now and defer the rest" do, given merge-pr's gate needs a PASS at the head? (blocker: false; options: the user accepts the open findings by name and the next review lists them as accepted Minor / the user's choice lets merge-pr skip its gate; built: accepted by name) | pr-review, PR #68 | answered: "(a) You accept by name (Recommended)" |
| Q-25 | How does "keep going" raise the cap? (blocker: false; options: a `round-cap` recorded under the run-state's authorizations / rerunning /afk-merge resets the count; built: recorded round-cap) | pr-review, PR #68 | answered: "Recorded raised cap (Recommended)" |
| Q-26 | When a FAIL's fix round pushes back on every failing finding and commits nothing, should the run re-review the same head with the pushback reasons before escalating? (blocker: false; options: one same-head re-review that judges the reasons / escalate straight away; built: escalate straight away) | pr-review, PR #68 | open |
| Q-27 | An accepted serious finding moves to `Minor (deferrable):`, and merge-pr files that section as a public `Follow-ups from #<N>` issue. Should an accepted security or data-loss finding be kept out of the public issue? (blocker: false; options: list it only in merge-pr's final report / file it like any other item, as built) | pr-review, PR #68 | open |

## §0.7 Deferred on purpose

| ID | Topic | Why parked | Unblocks when |
|---|---|---|---|
| P-1 | Per-skill hooks (a personal tracker ping) | unrelated to the loop | its own tiny PR |
| P-2 | `plan-review` skill | its own plan | this PR merges |
| P-3 | Rename `afk-merge` to `afk-pr-merge` and slim it: it still runs the whole pipeline unattended, while the review rules (rounds, cap, escalation) live in `pr-review` | its own plan | this PR merges |

## §0.8 Documents

- `prd.md` — §1, user stories US-n
- `slices/S1-review-loop/slice.md` — what to build · `design.md` — §3.1
- `transcript.md` — every round, verbatim
