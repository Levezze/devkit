# Numbering

Every section heading carries a § number, and every decision, question, story and piece of work carries an ID. Humans and agents cite exact places without line numbers.

Plan documents are discussion documents: [`discussion-doc`](../../skills/discussion-doc/SKILL.md) sets their dates, links, diagrams and how the conversation cites them. The planner keeps its own document keys, the § prefixes below, so existing plans and the tools that read README §0.3 and §0.4 keep working.

## § numbers

| Document | § pattern | Example |
|---|---|---|
| `README.md` | §0.n | §0.3 Roadmap |
| `prd.md` | §1.n(.m) | §1.3 User stories |
| `destination.md` (XL) | §2.n | §2.3 Not yet specified |
| `slices/S<n>-<name>/design.md` | §3.n.m — n = the slice number | §3.2.9 Units (slice 2) |
| `slices/S<n>-<name>/walkthrough.md` | §4.n.u — u = the unit's number | §4.2.3 walks U2.3 |

Headings look like `## §3.2.5 Refactors first`. Fixed sub-headings inside a walkthrough unit (`### Pseudocode`, …) carry no § of their own; cite them as `§4.2.3 Pseudocode`.

- **Dated.** Each section's last-updated date goes on the line under its heading, as `discussion-doc` *Dates* says, never in the heading. Whoever edits a section, a planner, `implement` or `fix-pr-review`, updates that date line and the document's `Updated:` line in the same edit. `slice.md`, `transcript.md` and context maps carry no date lines ([`plan-folder.md`](plan-folder.md) *Layout*).
- **Lower levels.** A document one level below a § takes that § plus a letter as its key (`§3.2.4a`), as [`plan-folder.md`](plan-folder.md) says.
- **Assigned once, never reused, never renumbered.** A new section takes the next free number, even if it sits earlier on the page. Walkthrough §s are keyed to their unit, so gaps are expected where units are out of scope.
- A removed section keeps its heading, as `## §3.2.4 (removed — D-12)`, so old citations still resolve. Renaming changes the text only, never the §.
- Across documents, cite file and §: `slices/S2-upload/design.md §3.2.3`.

## IDs

| ID | What | Home |
|---|---|---|
| `US-n` | user story | `prd.md` §1.3 |
| `S<n>` | slice | a row in README §0.3; its own folder |
| `U<n>.<u>` | unit of work in slice n | `design.md` §3.n.9 |
| `D-n` | decision | one-line entry in README §0.5, pointing at the § where it is argued, with an `ADR` cell |
| `Q-n` | question | README §0.6 while open; asked in a round; answered → `→ D-n` |
| `P-n` | parked on purpose | README §0.7 |
| `R-n` | grill round | a heading in `transcript.md` |
| `REQ-n` | something the user asked for during the build | a row in the work's local request log ([`request-log.md`](request-log.md)); counted per log, and never cited in a commit or PR, since nobody else has the log |

A D row's `ADR` cell is `yes` when the grill judged the decision worth an ADR ([`rounds.md`](rounds.md) *ADRs*), else empty. The PR that writes the ADR replaces `yes` with the ADR's path: the plan points at its ADRs, and an ADR never points back. A D that replaces a struck through D whose cell holds a path takes over that path, which moves to its own cell (`plan-implementation` step 1, `implement`, `documentation-pass --close`). When the replacing D's cell already holds a path of its own, it keeps it, and the struck D's ADR gets `- Status: Superseded by ADR-NNNN` instead. A §0.5 table without the column reads as no ADR for any row, so older plans need no edit.

Each prefix keeps its own counter across the whole plan, and IDs are never reused. A dropped story stays in §1.3 struck through, with the D that dropped it. D-1 onward are the approved start card's values. Commits, issues and PRs cite IDs (`U2.3`, `US-4`, `D-7`) so the work traces back to the plan.
