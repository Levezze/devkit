> **Archived 2026-12-11** — history, not current. Current: [`skills/discussion-doc/SKILL.md`](../../../../skills/discussion-doc/SKILL.md). Still open: [#112](https://github.com/Levezze/devkit/issues/112)

# Live discussion doc

Updated: 2026-12-11
Up: none

Planning conversations and consults open a live, indexed discussion document at the first substantive message, without being asked. Questions in chat cite it, its first section shows what waits on the user, a planner's pre-card material is folded into the plan, and in a worktree session the document lives in the worktree and is moved out before the worktree goes. Started from a handoff by a planning session in another repository and the discussion doc `docs/discussions/live-discussion-doc/1-overview.md` (local, main checkout).

## §0.1 Where we are
*updated 2026-12-11*

- **Step:** archived, updated 2026-12-11
- **Next action:** merge S1's PR. Its merge completes the plan, so `/merge-pr` starts the close-out (`/documentation-pass --close`), which archives this plan.
- **Waiting on:** nothing
- **Slices still needing a design:** none
- **Views:** none (tracking and publish are default)

## §0.2 Card
*updated 2026-12-11*

```
PLAN  live-discussion-doc                      feature · size M (ok)
─────────────────────────────────────────────────────────────────────────────
Route      plan-implementation
Due        none
Repos      devkit                                 (from: request)
Exists     discussion-doc skill (opt-in trigger, main-checkout rule, .1 Summary);
           planners create the plan folder only after the card; consult-peers
           §5 answers in chat only

Docs       docs/plans/live-discussion-doc/   (detected: docs/plans/ in this repo)
Tracking   none
Publish    plan folder only
Review     deep: none · standard: all (instruction files) · light: none
           security floor on every tier
Walk       deep units
Estimates  off

Ends when  design (+ walkthrough) written → PRD delta → views updated
```

## §0.3 Roadmap
*updated 2026-12-11*

```mermaid
flowchart TD
  subgraph now["Now · no date"]
    S1["S1 live-discussion-doc"]
  end
```

One slice, S1, in the Now bucket with no date.

| Slice | Bucket | Stories | Blocked by | Status | Tracker | Published |
|---|---|---|---|---|---|---|
| S1 live-discussion-doc | Now | US-1, US-2, US-3, US-4, US-5, US-6 | — | done | | |

## §0.4 Frozen scope
*updated 2026-12-11*

| ID | Not before | Why |
|---|---|---|

## §0.5 Decisions
*updated 2026-12-11*

| ID | Decision | Argued in | Date | ADR |
|---|---|---|---|---|
| D-1 | The card in §0.2. | §0.2, R-1 | 2026-12-11 | |
| D-2 | One slice, one PR: skill prose and its tests, with every decision settled. | R-1 | 2026-12-11 | |
| D-3 | A step, not a principle: `discussion-doc` gets a *When to open one* rule, and its description says it too. A planning conversation, a consult, or an answer longer than about a screen or holding questions for the user opens a document at the first substantive message, without being asked. A short answer with no questions stays in chat. | 1-overview.md 1.3 (1), R-1 | 2026-12-11 | |
| D-4 | The planners write a standalone discussion doc from the opening's first step: survey, scale round, card, and what is discussed while the card waits, with the pre-card rounds kept verbatim in a `transcript.md` beside it. On card approval the existing *Folded into a plan* rule moves it into the plan folder: the card to README §0.2, the transcript into the plan's `transcript.md`, open Q-ids into §0.6 unchanged. The plan folder is not created earlier, because the card decides where it goes. | 1-overview.md 1.3 (2), R-1 | 2026-12-11 | |
| D-5 | `consult-peers` §5: with a discussion doc open, the answer is written into it as a new section, once every reading is back, and the chat carries the gist, the index and the questions citing it. With none open, a short answer with no questions for the user stays in chat; a long one, or one with *Questions for you*, opens a doc. Not tied to a planner running. | 1-overview.md 1.3 (3), R-1 | 2026-12-11 | |
| D-6 | The template's `.1 Summary` becomes `.1 Start here`: status, next step, a table of every pending question linked to its section, and corrections to earlier chat messages. | 1-overview.md 1.3 (4), R-1 | 2026-12-11 | |
| D-7 | A question cites one or more indexes; a section links to the other sections of its own document that it depends on. | 1-overview.md 1.3 (5), R-1 | 2026-12-11 | |
| D-8 | Claim tags `[decided]`, `[recommended]`, `[unverified]` are optional. | 1-overview.md 1.3 (6), R-1 | 2026-12-11 | |
| D-9 | In a linked-worktree session the worktree is the doc's home (`docs/discussions/<slug>/`, kept out of git), and the agent says so in one line. Before the worktree goes it is moved to the same path in the main checkout: `merge-pr`, when its cleanup keeps a merged worktree for discussion docs, moves them there (never over an existing file) and runs the cleanup again; when it can't write there, it tells the user. Replaces "main checkout, never a worktree". (Q-1, option A) | 1-overview.md 1.4, R-1 | 2026-12-11 | |
| D-10 | Tests pin the trigger lines, the `Start here` template, the worktree rule, the planner's pre-card doc and the consult answer's doc rule. | 1-overview.md 1.3 (7), R-1 | 2026-12-11 | |

## §0.6 Open questions
*updated 2026-12-11*

| ID | Question | Asked in | Status |
|---|---|---|---|
| Q-1 | Where a doc lives in a worktree session | 1-overview.md 1.4 | → D-9 |
| Q-2 | The rules in 1-overview.md 1.3 | 1-overview.md 1.3 | → D-3 to D-8, D-10 |
| Q-3 | A discussion file whose name is taken in the main checkout when a doc moves out of a worktree: move it under a free name, or keep it and widen the cleanup block's check to every ignored file under `discussions/`? (blocker: false; options: rename on collision / widen the check / both; the fix for the round-2 finding built rename) | pr-review, PR #108 | open → #112 |

## §0.7 Deferred on purpose
*updated 2026-12-11*

| ID | Topic | Why parked | Unblocks when |
|---|---|---|---|

## §0.8 Documents
*updated 2026-12-11*

- [`prd.md`](prd.md) — §1, user stories US-n
- [`slices/S1-live-discussion-doc/slice.md`](slices/S1-live-discussion-doc/slice.md) — what to build · [`design.md`](slices/S1-live-discussion-doc/design.md) — §3.1
- [`transcript.md`](transcript.md) — every round, verbatim
