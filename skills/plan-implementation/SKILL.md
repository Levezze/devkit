---
name: plan-implementation
description: "Plan one slice of work down to the code: context map and read-and-ask pause, code plan, pseudocode walkthrough, grill, then a slice design doc and PRD delta."
disable-model-invocation: true
---

# Plan implementation

Plan **one slice** down to the code, so whoever builds it (the user, `implement`, an AFK agent) has a contract: the stories it delivers, the files it touches, the units in order, and the pseudocode for the risky ones. Every step writes into the plan folder; [`shared/plan-folder.md`](shared/plan-folder.md) has the layout.

Invocations:

- `/plan-implementation <idea>` — small or medium work, one slice. Runs the whole opening, then steps 1–6. This is the direct way in: `plan-feature` is skipped, so the pause is paid once.
- `/plan-implementation <plan> S<n>` — one slice of a `plan-feature` plan. Its intent is already in `prd.md`.
- `/plan-implementation resume <slug or path>` — see [`shared/resume.md`](shared/resume.md).

The shared files in [`shared/`](shared/) are read by `plan-feature` too, as `../plan-implementation/shared/<file>`. Keep both skills installed side by side.

## 0. Opening

Follow [`shared/opening.md`](shared/opening.md).

- **Entered directly:** all of it. The route on the card is `plan-implementation`; if the scale answers say several slices or fog, recommend `/plan-feature` before the card instead. The plan has one slice, `S1-<slug>`: write its `slice.md` as [`../prd-to-issues/SKILL.md`](../prd-to-issues/SKILL.md) step 5 does, covering every US-id.
- **Slice of a plan:** read README §0.1–§0.6, `prd.md` and the slice's `slice.md`. If the slice is in §0.4 Frozen scope, say so on the map card: it can be designed now, and §0.4 still keeps `implement` from building it early. Skip to the opening's §4 and write only the micro map, then the pause.

*Ends when* in the card: `design + walkthrough written → PRD delta → views updated`.

## 1. Code plan

Programming-level planning for this slice: which files are added, changed or moved, and what gets consolidated first. Check reuse before designing anything new: existing utilities in the repo, then libraries and open-source options (in Claude Code, with research subagents in parallel). Recommend reusing or adopting whenever it fits.

Draft `slices/S<n>-<name>/design.md` from [`templates/design.md`](templates/design.md). Ask in rounds ([`shared/rounds.md`](shared/rounds.md)) only what blocks the draft; every other open choice becomes a Q for step 3. Each unit `U<n>.<u>` in §3.n.9 gets:

- **Goal** — one line.
- **Stories** — the US-ids it moves.
- **Depends on** — other units.
- **Tier** — per [`shared/review-tiers.md`](shared/review-tiers.md).
- **HITL or AFK** — whether a human must decide or act during the build.

A unit is small enough to review in one sitting. Standard units outside the card's *Walk* scope get no walkthrough, so record their open design choices as Qs here.

**Done when** every file the slice touches is in §3.n.2, every unit has all five fields, every US-id in `slice.md` is carried by at least one unit, and every standard unit outside the walk has its open choices recorded as Qs.

## 2. Walkthrough

Read and follow [`../pseudocode/SKILL.md`](../pseudocode/SKILL.md) for every unit in the card's *Walk* scope, writing `slices/S<n>-<name>/walkthrough.md`. When the walk shows a unit is wrong or unneeded, revise the design doc in place ([`shared/rounds.md`](shared/rounds.md) *Going back*).

## 3. Grill

The second grill, now that the user has read the map and seen the code plan and walkthrough. Collect every open Q from steps 1–2 plus anything the cold reads raised, and ask them as rounds until the frontier is empty. Append each round to the transcript. Apply every answer to `design.md` and `walkthrough.md` (*Going back*).

**Done when** no Q about this slice is open: each is a D, a P, or N/A with a reason.

## 4. PRD delta

The slice design almost always teaches the PRD something: a story split, an outcome sharpened, a scope line moved. Edit `prd.md` in place with the *revised from* marker, and list each edit in design §3.n.10. A new story takes the next free US-id; a dropped one is struck through, never renumbered.

Then cold-read the slice folder and show the checkpoint card ([`shared/rounds.md`](shared/rounds.md)).

## 5. Views

Update what lives outside the folder, in this order ([`shared/views.md`](shared/views.md)):

1. **Tracking:** run `~/.config/devkit/bin/devkit-config tracking` and move this slice's item to *designed*, linking `design.md`.
2. **Publishing:** read and follow [`../prd-to-issues/SKILL.md`](../prd-to-issues/SKILL.md) in from-plan mode for this one slice, which updates its published issue (or publishes it, if it never was). If §3.n.10 changed the PRD and the PRD was published, run [`../write-a-prd/SKILL.md`](../write-a-prd/SKILL.md) in from-plan mode to update it.

Either lookup printing `none` or the default → nothing to do; say so on the close.

## 6. Close

1. Set the slice's roadmap status to `designed`, then update README §0.1 so a cold reader can continue: the next action (build `U<n>.1`, or the next slice to design), and who or what it waits on.
2. Report the Ds made this session and every file written, and the ignore line if the opening added one.
