---
name: "plan:implementation"
description: "Plan one slice of work down to the code: context map and read-and-ask pause, code plan, pseudocode walkthrough, grill, then a slice design doc and PRD delta. Use before a code change that fits one PR with the design mostly clear, or for slice S<n> of a /plan-feature plan; something small goes to /build:chore, something broken to /build:fix, several PRs or foggy intent to /plan-feature."
---

# Plan implementation

Plan **one slice** down to the code, so whoever builds it (the user, `implement`, an AFK agent) has a contract: the stories it delivers, the files it touches, the units in order, and the pseudocode for the risky ones. Every step writes into the plan folder; [`../../share/planner/plan-folder.md`](../../share/planner/plan-folder.md) has the layout. The plan stays current while it is built (`/implement` adds *As built* notes as slices complete) and is archived once every slice has merged (*Kept current*, *Archiving a plan* there). Those documents, and the way the conversation points into them, follow [`../discussion-doc/SKILL.md`](../discussion-doc/SKILL.md). Every document this skill writes or asks the user to read is linked in the chat as a clickable markdown link with its absolute path, outside any code block ([`../../share/planner/rounds.md`](../../share/planner/rounds.md) *Format*).

Invocations:

- `/plan-implementation <idea>` — small or medium work, one slice. Runs the whole opening, then steps 1–6. This is the direct way in: `plan-feature` is skipped, so the pause is paid once.
- `/plan-implementation <plan> S<n>` — one slice of a `plan-feature` plan. Its intent is already in `prd.md`.
- `/plan-implementation resume <slug or path>` — see [`../../share/planner/resume.md`](../../share/planner/resume.md).

**Sibling paths.** The planner's shared files live in devkit's [`share/planner/`](../../share/planner/), installed at `~/.config/devkit/share/planner/`; `plan-feature`, `write-a-prd`, `prd-to-issues`, `pseudocode`, `implement` and `merge-pr` read them too, as `../../share/planner/<file>`. Every `../` path is relative to this skill's **real** directory: resolve it with `realpath` first (an installed skill is a symlink into the devkit checkout), then read the sibling from there.

## 0. Opening

Follow [`../../share/planner/opening.md`](../../share/planner/opening.md).

- **Entered directly:** all of it. The route on the card is `plan-implementation`; if the scale answers say several slices or fog, recommend `/plan-feature` before the card. The plan has one slice, `S1-<slug>`, in the Now bucket: the intent grill also asks whether any story must not be built before a date. Then write S1's `slice.md` as [`../prd-to-issues/SKILL.md`](../prd-to-issues/SKILL.md) step 5 does (its *Tier* line is provisional until step 4) and fill its roadmap row. S1 covers every US-id except date-gated ones; each of those is a §0.4 row and goes in a Later slice S2, unless the whole slice waits. The opening's map is this slice's micro map, so the pause runs once.
- **Slice of a plan:** read README §0.1–§0.8, `prd.md`, the slice's `slice.md` and, in XL, `destination.md` §2.1–§2.3. If the slice or any of its stories is in §0.4 Frozen scope, say so on the MAP card's *Gaps* line: it can be designed now, and §0.4 still keeps `implement` from building it early. Skip to the opening's §4 and write only the micro map, then the pause. A `done` or `dropped` slice is final: new work on it becomes a follow-up slice. An `in progress` slice is replanned only on the user's explicit go (a D), and keeps its status and next unfinished unit.
- **Redesign:** a slice whose status is `needs redesign (D-n)` starts as a slice of a plan (above, with the map re-checked as [`../../share/planner/resume.md`](../../share/planner/resume.md) step 2 does), then runs steps 1–6 again, revising its existing `design.md` and `walkthrough.md` in place; a walkthrough the new design no longer walks is deleted, citing the D in the design header.
- **Switched here from `plan-feature`:** see the opening's §2 *Switching planners*.

*Ends when* in the card: `design (+ walkthrough) written → PRD delta → views updated`.

## 1. Code plan

Programming-level planning for this slice: which files are added, changed or moved, and what gets consolidated first. Check reuse before designing anything new: existing utilities in the repo, then libraries and open-source options (in Claude Code, with research subagents in parallel). Recommend reusing or adopting whenever it fits.

Draft `slices/S<n>-<name>/design.md` from [`templates/design.md`](templates/design.md); a `design.md` already there from a run that stopped before step 5 is revised in place, not redrafted. Ask in rounds ([`../../share/planner/rounds.md`](../../share/planner/rounds.md)) only what blocks the draft; every other open choice becomes a Q for step 3. Each unit `U<n>.<u>` in §3.n.9 gets:

- **Goal** — one line.
- **Stories** — the US-ids it moves.
- **Depends on** — other units.
- **Tier** — per [`../../share/planner/review-tiers.md`](../../share/planner/review-tiers.md).
- **HITL or AFK** — whether a human must decide or act during the build.

Each D marked `ADR: yes` in README §0.5 that this slice builds gets an ADR unit: a unit that writes its ADR to `docs/adr/` in the format of [`../domain-modeling/ADR-FORMAT.md`](../domain-modeling/ADR-FORMAT.md), from the D as it stands, and puts the ADR's path in that D's `ADR` cell in place of `yes`. A D that replaces a struck through D whose `ADR` cell holds a path gets that unit too, whether or not it is marked, and the unit writes no new ADR: it moves that path into this D's `ADR` cell in place of any `yes` and updates that ADR to this D. When this D's cell already holds a path of its own, it keeps it, and the unit gives the struck D's ADR the Status line `- Status: Superseded by ADR-NNNN` naming that one instead. A decision several slices build gets its ADR from the slice that finishes it.

A unit is small enough to review in one sitting. Units outside the card's *Walk* scope get no walkthrough, so record their open design choices as Qs here.

**Done when** every file the slice touches is in §3.n.2, every unit has all five fields, every US-id in `slice.md` is carried by at least one unit, and every unit outside the walk has its open choices recorded as Qs.

## 2. Walkthrough

Read and follow [`../pseudocode/SKILL.md`](../pseudocode/SKILL.md) in **plan mode** for every unit in the card's *Walk* scope, writing `slices/S<n>-<name>/walkthrough.md`. With no unit in that scope, skip this step and write `walkthrough: none (no unit in Walk scope)` in the design doc's header instead of the link. In plan mode it records its questions as Qs in README §0.6 and does not ask them; step 3 asks them together with step 1's. When the walk shows a unit is wrong or unneeded, revise the design doc in place ([`../../share/planner/rounds.md`](../../share/planner/rounds.md) *Going back*).

## 3. Grill

The second grill, now that the user has read the map and the code plan and walkthrough are drafted. Collect every open Q about this slice in README §0.6 (from steps 1–2, the pause, and earlier sessions) and ask them as rounds until the frontier is empty. Append each round to the transcript. Each answer that becomes a D gets the ADR bar ([`../../share/planner/rounds.md`](../../share/planner/rounds.md) *ADRs*): one that meets it is marked `ADR: yes`, which adds its ADR unit to §3.n.9. Apply every answer to `design.md` and `walkthrough.md` (*Going back*).

**Done when** no Q about this slice is open: each is a D, a P, or N/A with a reason.

## 4. PRD and slice delta

The slice design almost always teaches the plan something: a story split, an outcome sharpened, a scope line moved. Before anything is published, bring every contract in line with the design:

1. **PRD.** Edit `prd.md` in place with the *revised from* marker, and list each edit in design §3.n.10. A new story takes the next free US-id and names a real user, as [`prd-template.md`](../write-a-prd/prd-template.md) *User stories* says; a dropped one is struck through, never renumbered.
2. **Slices.** Edit this slice's `slice.md` (what to build, acceptance criteria, stories addressed, the *Tier* line: the deepest unit tier, HITL if any unit is, and a `Design:` link to `design.md` under *What to build*) to match, and its roadmap row's *Stories*. A story that moved to or from another slice is edited in that slice's `slice.md` and row too; if that slice is already `designed`, set its status to `needs redesign (D-n)`, so nobody builds its old units and resume sends it back here. Never move a story into or out of a `done` or `dropped` slice: the changed requirement goes in a new follow-up slice. A story moving into or out of an `in progress` slice needs the user's go-ahead (a D) and that slice's build plan revised. A moved story can change what blocks what: recheck *Blocked by* for both slices and every slice that depends on either, and record each change as a D, reconciled in that slice's `slice.md`, its roadmap row and the §0.3 diagram's arrows; a slice now blocked by one in a later bucket is a Q, asked before step 5. Check the revised graph for a cycle: one is a Q too, never an accepted change. List every slice file touched in §3.n.10.
3. **Owners.** Recheck that every in-scope US-id still has a slice (a frozen story too, in a Later slice if no other fits), is out of scope, or (XL) sits in `destination.md` §2.3 Not yet specified. A story left without one becomes a Q, asked before step 5. Every US-id now in this slice's `slice.md` is carried by a unit in §3.n.9, walked if that unit is in the *Walk* scope.

Then cold-read the slice folder and show the checkpoint card ([`../../share/planner/rounds.md`](../../share/planner/rounds.md)).

## 5. Views

First set the slice's roadmap status to `designed` (an `in progress` slice keeps its status), so every view reads the new status. Then update what lives outside the folder, in this order ([`../../share/planner/views.md`](../../share/planner/views.md)):

1. **Tracking:** run `~/.config/devkit/bin/devkit-config tracking` and follow the checkpoint row of [`../../share/planner/views.md`](../../share/planner/views.md) for this slice, linking `design.md`, and for any slice step 4 set to `needs redesign`.
2. **PRD:** run `~/.config/devkit/bin/devkit-config publish`. A destination is configured and `prd.md` has no `Published:` line (always so on direct entry) → read and follow [`../write-a-prd/SKILL.md`](../write-a-prd/SKILL.md) in from-plan mode to publish it. It already has one and step 4 changed it → the same, to update it.
3. **Slices:** only slices in the **Now** bucket are published, never a `dropped` row; a dropped slice that already has an issue gets a cancellation update instead. For this slice, if it is Now, and each other Now slice whose `slice.md` has no `Published:` line or was changed by step 4, read and follow [`../prd-to-issues/SKILL.md`](../prd-to-issues/SKILL.md) in from-plan mode, which updates its published issue or publishes it if it never was. A Next or Later slice designed early stays local; it is published when it is promoted ([`../../share/planner/resume.md`](../../share/planner/resume.md)).

A lookup printing `none` or the default → nothing to do for it; say so on the close. Exit 2 or any other failure → stop and show the error.

With `docs: none` there is no plan folder for the from-plan modes in items 2–3 to check (the local copies are not one). When `publish` names a destination, pick from what it publishes before saving anything: the PRD only if it publishes a PRD, and, only if it publishes slices, every Now slice step 4 changed. Ask the user where to save only those, as approved in the conversation, per [`../write-a-prd/publishing.md`](../write-a-prd/publishing.md) *Where to*, then run item 2 for a saved PRD and item 3 only for saved `slice.md` files; if the user declines, publish nothing. A saved slice's `Design:` link → ask whether to save `design.md` too, otherwise replace the link with `design: conversation-only`, so no body cites a missing path (a local scratch copy is not a durable link, so it counts as conversation-only). A saved `design.md` has header links of its own, to `slice.md`, `walkthrough.md` and `../../prd.md`, and `/implement` reads the walkthrough through its link. Settle each link the header has, so it names a real place (a `walkthrough: none` line is not one: leave it). A document already saved → point the link at where it was saved. One not saved → ask whether to save it, and where, then point the link there; on a no, replace the link with `walkthrough: conversation-only`, or for the PRD with the approved durable link under `PRD`, else `PRD: conversation-only`. Saved slices without a saved `prd.md` → their *Parent PRD* is an approved durable link under `PRD`, otherwise `Parent PRD: conversation-only`.

## 6. Close

1. Update README §0.1 so a cold reader can continue: the next action (build `U<n>.1` for a newly designed Now slice whose blockers are done and whose not-before date has passed, otherwise the specific wait or the next eligible slice; the existing next unfinished unit for an `in progress` one, or the next slice to design), and who or what it waits on.
2. Report the Ds made this session, every file written, and every ignore line the run added (maps, `links.local.md`, `workflow.local.md`).
