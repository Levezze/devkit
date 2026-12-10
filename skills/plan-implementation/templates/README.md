# <Plan title>

Updated: <YYYY-MM-DD>
Up: <the broader plan or project document this belongs to, as a relative path or repo:path | none>

## §0.1 Where we are
*updated <YYYY-MM-DD>*

- **Step:** <opening | full grill | PRD | slices | roadmap | S<n> design | S<n> walkthrough | build in progress | complete | archived>, updated <YYYY-MM-DD>
- **Next action:** <exact next step>. Resume with `/plan-feature resume <slug>` or `/plan-implementation resume <slug>`.
- **Waiting on:** <the user: Q-ids / approvals | other work: what, whose | nothing>
- **Slices still needing a design:** <S-ids | none | not drafted yet>
- **Views:** <none | tracking: … · publish: … | pending: what and why>. Per-slice links are in the §0.3 table; the keys `PRD` and `plan tracker` go here.

## §0.2 Card
*updated <YYYY-MM-DD>*

<the approved start card, verbatim except for `share/planner/plan-folder.md` *Never in a plan file*; later edits are D-ids, applied here>

## §0.3 Roadmap
*updated <YYYY-MM-DD>*

<the Now / Next / Later mermaid, slices as nodes, blocking as arrows. A single-slice plan has one node:>

```mermaid
flowchart TD
  subgraph now["Now · due <YYYY-MM-DD | no date>"]
    S1["S1 <name>"]
  end
```

<one plain line saying what the diagram shows, for viewers that don't render mermaid>

| Slice | Bucket | Stories | Blocked by | Status | Tracker | Published |
|---|---|---|---|---|---|---|
| S1 <name> | Now | US-1, US-2 | — | planned | | |

Status is one of: `planned` · `designed` · `needs redesign (D-n)` · `in progress` · `done` · `dropped (D-n)`. `done` and `dropped` are final. *Tracker* holds the library key `S<n> tracker` and *Published* the key `S<n>`, never a tool's own id such as `ACME-123`, and the link itself only when it is cleared for sharing; keys resolve in `links.local.md` (`share/planner/plan-folder.md` *Link library*); empty means not created yet or not configured. Who writes each cell: `plan-feature/roadmap.md` *Table*.

## §0.4 Frozen scope
*updated <YYYY-MM-DD>*

In scope, but not to be built before its date. Each row is frozen while today is before its *Not before* date, and buildable from that date on; `implement` does not build a frozen row. Designing a frozen slice is allowed. A row is added or removed only by a D.

| ID | Not before | Why |
|---|---|---|

## §0.5 Decisions
*updated <YYYY-MM-DD>*

| ID | Decision | Argued in | Date | ADR |
|---|---|---|---|---|
| D-1 | <card value> | §0.2 | | |

<!-- superseded: ~~D-15 …~~ superseded by D-19 -->

## §0.6 Open questions
*updated <YYYY-MM-DD>*

| ID | Question | Asked in | Status |
|---|---|---|---|

## §0.7 Deferred on purpose
*updated <YYYY-MM-DD>*

| ID | Topic | Why parked | Unblocks when |
|---|---|---|---|

## §0.8 Documents
*updated <YYYY-MM-DD>*

- `prd.md` — §1, user stories US-n
- `destination.md` — §2 (XL only)
- `slices/S<n>-<name>/slice.md` — what to build · `design.md` — §3.n · `walkthrough.md` — §4.n
- `transcript.md` — every round, verbatim
- `links.local.md` — view links by key, never committed (`share/planner/plan-folder.md` *Link library*)
- `*.map.md` — context maps of committed code, never committed; regenerated on resume through the opening's §4. Hosted plan: their local folder is `<local path>`
