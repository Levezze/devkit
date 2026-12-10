> **Archived 2026-12-09** — history, not current. Current: [`skills/discussion-doc/SKILL.md`](../../../../skills/discussion-doc/SKILL.md)

# Discussion documents

Updated: 2026-12-07
Up: none

One skill that owns how discussion documents are written and used in conversation: levels, indexes, links, dates, templates, and a chat that points into the document. It works alone, and the planners use it for their documents.

## §0.1 Where we are
*updated 2026-12-07*

- **Step:** archived, 2026-12-09
- **Next action:** none. S1 merged in PR #70; its deferred review items (issue #71) were fixed in PR #74.
- **Waiting on:** nothing
- **Slices still needing a design:** none
- **Views:** none (tracking and publish are default)

## §0.2 Card
*updated 2026-12-07*

```
PLAN  discussion-docs                          feature · size M (ok)
─────────────────────────────────────────────────────────────────────────────
Route      plan-implementation
Due        none (ASAP: product repos are waiting)
Repos      devkit                                 (from: request)
Exists     nothing yet; format rules spread across share/planner/*.md,
           the planner templates and each planner's SKILL.md

Docs       docs/plans/discussion-docs/   (detected: docs/plans/ in this repo) · alt: none
Tracking   none
Publish    plan folder only
Review     deep: none · standard: all (instruction files) · light: none
           security floor on every tier
Walk       deep units
Estimates  off

Ends when  design (+ walkthrough) written → PRD delta → views updated
```

## §0.3 Roadmap
*updated 2026-12-07*

```mermaid
flowchart TD
  subgraph now["Now · no date"]
    S1["S1 discussion-doc skill"]
  end
```

One slice, S1, in the Now bucket with no date.

| Slice | Bucket | Stories | Blocked by | Status | Tracker | Published |
|---|---|---|---|---|---|---|
| S1 discussion-doc | Now | US-1, US-2, US-3, US-4, US-5 | — | done | | |

## §0.4 Frozen scope
*updated 2026-12-07*

| ID | Not before | Why |
|---|---|---|

## §0.5 Decisions
*updated 2026-12-07*

| ID | Decision | Argued in | Date |
|---|---|---|---|
| D-1 | The card in §0.2. Started as `plan-feature`; switched to `plan-implementation` before the card was approved (R-2). | §0.2, R-2 | 2026-12-07 |
| D-2 | One slice, one PR, prose only. The one code change is the installer's prerequisite list. | R-2 | 2026-12-07 |
| D-3 | Index = document key, then section: `2a.3`. The key's number is the level (1 broadest, 0 for a level added above later), a letter tells apart documents at the same level. Nothing is ever renumbered. The planner keeps §0–§4 as they are: its keys are an earlier instance of the same rule, so `implement`, `merge-pr`, their tests and existing plans are untouched. | R-2 (Q-5), peer consult | 2026-12-07 |
| D-4 | The skill is named `discussion-doc`. (agent's call) | design §3.1.2 | 2026-12-07 |
| D-5 | Standalone location: where the user says; else `docs/discussions/<slug>/` in the repo the session runs in, matching an existing docs layout; outside a repo, `./<slug>/`. Committing is the user's call. (agent's call) | design §3.1.4 | 2026-12-07 |
| D-6 | Dates: an `Updated:` line in each document's header, and an italic `*updated YYYY-MM-DD*` line directly under each `##` heading, sharing the line with any *revised from* marker. Never in the heading text, so heading parsers keep working. (agent's call) | design §3.1.4 | 2026-12-07 |
| D-7 | Every mermaid diagram is followed by one plain line saying what it shows, so a viewer that doesn't render mermaid still reads. (agent's call) | design §3.1.4 | 2026-12-07 |
| D-8 | The decision log and transcript stay separate files that the readable documents link to; checkpoint and cold-read cards already cite §s and keep doing so. (agent's call) | design §3.1.4 | 2026-12-07 |
| D-9 | `docs: none` writes the documents to a local scratch file the user opens beside the chat, instead of pasting them in full. | R-2 | 2026-12-07 |
| D-10 | Context maps keep their code excerpts; they stay local and are exempt from the "link, don't paste" rule. (agent's call) | design §3.1.4 | 2026-12-07 |
| D-11 | `pseudocode`, `grilling` and `diagnosing-bugs` keep their own output by default and write into a discussion document only when one is open in the session or the user asks. (agent's call) | R-2, design §3.1.2 | 2026-12-07 |
| D-12 | `slice.md` carries no `Updated:` or date lines: its body is also the published issue's, and git dates it. Every other plan document (README, PRD, destination, design, walkthrough) does, and whoever edits a section updates its date. (agent's call) | design §3.1.4 | 2026-12-07 |
| D-13 | One template for every level, not one per level as the handoff suggested: levels differ in depth, not in shape, and a level drops the sections it doesn't need. (agent's call) | design §3.1.4 | 2026-12-07 |
| D-14 | Only one level can be added above an existing discussion, keyed `0`; a discussion that needs more above it starts a new one that links down. Keeps every cited index stable without negative keys. (agent's call) | design §3.1.4 | 2026-12-07 |
| D-15 | Readable planner material (how the parts fit, explorations, alternatives) goes in the PRD §1.6/§1.7 at plan level and in `design.md` under the § it explains at slice level, with a units diagram in §3.n.9; it moves a level down when it outgrows its section. (agent's call; advisor review) | design §3.1.4 | 2026-12-07 |
| D-16 | With `docs: none` every plan document, the PRD and slices included, goes to one local scratch folder outside every repo; nothing is pasted into the conversation. (user, Q-6) | PR #70 review | 2026-12-07 |
| D-17 | A document one level below a planner § takes that § plus a letter as its key (`3.2.4a-<name>.md`, sections `§3.2.4a.1`). (user, Q-7) | PR #70 review | 2026-12-07 |
| D-18 | `implement` and `fix-pr-review` each carry one line telling them to update a section's date line and the `Updated:` line when they edit a plan file. (user, Q-8) | PR #70 review | 2026-12-07 |

## §0.6 Open questions
*updated 2026-12-07*

| ID | Question | Asked in | Status |
|---|---|---|---|
| Q-1 | Type | R-1 | → D-1 |
| Q-2 | Repos | R-1 | → D-1 |
| Q-3 | Due | R-1 | → D-1 |
| Q-4 | Slices | R-1 | → D-2 |
| Q-5 | Index scheme | R-2 | → D-3 |
| Q-6 | `docs: none`: scratch folder in every skill, or paste? | pr-review, PR #70 | "Go ahead" on the recommendation → D-16 |
| Q-7 | Key for a document below a planner § | pr-review, PR #70 | "Go ahead" on the recommendation → D-17 |
| Q-8 | Who updates a section's date line | pr-review, PR #70 | "Go ahead" on the recommendation → D-18 |

## §0.7 Deferred on purpose
*updated 2026-12-07*

| ID | Topic | Why parked | Unblocks when |
|---|---|---|---|

## §0.8 Documents
*updated 2026-12-07*

- [`handoff.md`](handoff.md) — the request that started this plan, as received
- `prd.md` — §1, user stories US-n
- `slices/S1-discussion-doc/slice.md` — what to build · `design.md` — §3.1
- `transcript.md` — every round, verbatim
