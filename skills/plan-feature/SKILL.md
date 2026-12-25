---
name: "plan:feature"
description: "Plan multi-slice or foggy work: intent grill, context map and read-and-ask pause, full grill, living PRD with user stories, draft slices, then a Now/Next/Later roadmap. Use before a code change that needs several PRs, or whose intent is still foggy; one-PR work goes to /plan-implementation, something small to /build:chore, something broken to /build:fix."
---

# Plan feature

Plan work too big or too foggy for one slice. The result is a **living PRD** with stable user stories, one `slice.md` per slice, and a **roadmap** of those slices, all in the plan folder. Those documents, and the way the conversation points into them, follow [`../discussion-doc/SKILL.md`](../discussion-doc/SKILL.md). Every document this skill writes or asks the user to read is linked in the chat as a clickable markdown link with its absolute path, outside any code block ([`../../share/planner/rounds.md`](../../share/planner/rounds.md) *Format*). Each slice then goes to `plan-implementation`, one at a time, when it is next. The plan stays current while it is built (`/implement` adds *As built* notes as slices complete) and is archived once every slice has merged ([`../../share/planner/plan-folder.md`](../../share/planner/plan-folder.md) *Kept current*, *Archiving a plan*).

Invocations:

- `/plan-feature <idea>` — a new plan. Steps 0–7.
- `/plan-feature resume <slug or path>` — see [`../../share/planner/resume.md`](../../share/planner/resume.md).

**Sibling paths.** The shared procedure lives in devkit's `share/planner/`, read from here as `../../share/planner/<file>`. Every `../` path is relative to this skill's **real** directory: resolve it with `realpath` first (an installed skill is a symlink into the devkit checkout), then read the sibling from there. Single-slice work belongs in `/plan-implementation` directly; this skill is for several slices.

## 0. Opening

Follow [`../../share/planner/opening.md`](../../share/planner/opening.md) in full: orient, scale questions, start card, short intent grill, the macro context map `<slug>.map.md`, and the pause.

- The card's route is `plan-feature`, or `plan-feature XL` for foggy, months-long or architectural work: then also follow [`xl.md`](xl.md).
- If the answers say one slice, recommend `/plan-implementation` before the card. After the card, switching follows the opening's §2 *Switching planners*.
- *Ends when* on the card: `PRD → slices → roadmap → published per config → views updated`.

## 1. Full grill

The second grill, after the pause. With a Skill tool, call it for `grilling` and for `domain-modeling`. Without one, read [`../grilling/SKILL.md`](../grilling/SKILL.md) and [`../domain-modeling/SKILL.md`](../domain-modeling/SKILL.md) from this skill's real directory and follow both. IDs, transcript and bounds come from [`../../share/planner/rounds.md`](../../share/planner/rounds.md). `domain-modeling` lands the terms the grill settles in the glossary; if it isn't installed, record terms in PRD §1.12. ADRs are not written here: each D that meets the ADR bar is marked `ADR: yes` in §0.5 ([`../../share/planner/rounds.md`](../../share/planner/rounds.md) *ADRs*), and the slice that builds it writes the ADR.

Topics, beyond the opening's intent:

1. **Shape** — components, data flow, storage, and the contracts between repos (who owns each contract, who conforms). Top-down mermaid where it helps.
2. **Constraints** — legal, privacy, positioning, compatibility, cost.
3. **Heart** — where mistakes are most expensive. Confirm or correct the card's deep tier; a change is a D.
4. **Testing** — what proves the behaviour, at which level, and the prior art in the repos.
5. **Risks and unknowns** — what could sink it.
6. **Sequencing** — what gates what, what can run in parallel, deploy or migration order.
7. **Dates** — what must ship by the due date, and anything in scope that must not be built before a later date.

**Done when** the frontier is empty and the user confirms you share an understanding.

## 2. Living PRD

Fill the rest of `prd.md` from [`../write-a-prd/prd-template.md`](../write-a-prd/prd-template.md). Stories keep the US-ids the opening gave them; new ones take the next free id and name a real user, as its *User stories* says. The PRD is **living**: later steps and every slice's design edit it in place with the *revised from* marker, and § numbers and US-ids never change.

Cold-read it and show the checkpoint card ([`../../share/planner/rounds.md`](../../share/planner/rounds.md)).

## 3. Draft slices

Break the stories into **tracer-bullet** slices with the vertical-slice rules in [`../prd-to-issues/SKILL.md`](../prd-to-issues/SKILL.md) step 3, and quiz the user on the breakdown as its step 4 does, in a round. The quiz also asks each slice's bucket (Now / Next / Later, [`roadmap.md`](roadmap.md)); no slice sits in an earlier bucket than its blockers. XL: slice only what [`xl.md`](xl.md) says is specifiable.

For each approved slice `S<n>`, create `slices/S<n>-<name>/slice.md` as prd-to-issues step 5 writes it. Every US-id is covered by a slice, out of scope, or (XL) in `destination.md` §2.3 Not yet specified. A frozen story is covered by a slice too, a Later slice if no other fits, so it has an owner when its date passes.

## 4. Roadmap

Follow [`roadmap.md`](roadmap.md). It owns the roadmap: from the approved slices it writes README §0.3 (the mermaid and one table row per slice) and §0.4 Frozen scope for everything date-gated.

Cold-read and show the checkpoint card.

## 5. Publish

Read and follow, each in **from-plan** mode, which skips its interview:

1. [`../write-a-prd/SKILL.md`](../write-a-prd/SKILL.md) for `prd.md`;
2. [`../prd-to-issues/SKILL.md`](../prd-to-issues/SKILL.md) for the **Now** slices only. Next and Later slices are published when they are promoted to Now ([`../../share/planner/resume.md`](../../share/planner/resume.md)), so their issues are not stale before anyone builds them.

Each runs `devkit-config publish`. With the default, nothing leaves the folder.

With `docs: none` there is no plan folder for those modes to check (the local copies are not one), so run `~/.config/devkit/bin/devkit-config publish` first. The default or `none` → skip this step and say so on the close. Exit 2 or any other failure → stop and show the error. A destination → pick from what it publishes before saving anything: the PRD only if it publishes a PRD, the Now slices only if it publishes slices. Ask the user where to save only those, as approved in the conversation, per [`../write-a-prd/publishing.md`](../write-a-prd/publishing.md) *Where to*, then run `write-a-prd` for a saved PRD and `prd-to-issues` only for saved `slice.md` files; if the user declines, publish nothing. A saved slice's `Design:` link → ask whether to save `design.md` too, otherwise replace the link with `design: conversation-only`, so no body cites a missing path (a local scratch copy is not a durable link, so it counts as conversation-only). A saved `design.md` has header links of its own, to `slice.md`, `walkthrough.md` and `../../prd.md`, and `/implement` reads the walkthrough through its link. Settle each link the header has, so it names a real place (a `walkthrough: none` line is not one: leave it). A document already saved → point the link at where it was saved. One not saved → ask whether to save it, and where, then point the link there; on a no, replace the link with `walkthrough: conversation-only`, or for the PRD with the approved durable link under `PRD`, else `PRD: conversation-only`. Saved slices without a saved `prd.md` → their *Parent PRD* is an approved durable link under `PRD`, otherwise `Parent PRD: conversation-only`, never a missing path.

## 6. Tracking

Run `~/.config/devkit/bin/devkit-config tracking` and follow [`../../share/planner/views.md`](../../share/planner/views.md), which sets per-plan or per-slice items: per slice, run its *a slice is drafted* row for each slice; per plan, its *each checkpoint and close* row. Update the item the cell or the library names, and create one only when neither has it.

## 7. Close

1. Update README §0.1 so a cold reader can continue: the next action is `/plan-implementation <plan> S<first Now slice>`, or with no Now slice the decision that makes one (a promotion, a date, an XL fog question), and who or what it waits on.
2. Report the Ds made this session, every file written, and every ignore line the run added (maps, `links.local.md`, `workflow.local.md`).
