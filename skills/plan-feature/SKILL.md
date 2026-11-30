---
name: plan-feature
description: "Plan multi-slice or foggy work: intent grill, context map and read-and-ask pause, full grill, living PRD with user stories, Now/Next/Later roadmap, then draft slices."
disable-model-invocation: true
---

# Plan feature

Plan work too big or too foggy for one slice. The result is a **living PRD** with stable user stories, a **roadmap** of slices, and one `slice.md` per slice, all in the plan folder. Each slice then goes to `plan-implementation`, one at a time, when it is next.

Invocations:

- `/plan-feature <idea>` — a new plan. Steps 0–7.
- `/plan-feature resume <slug or path>` — see [`../plan-implementation/shared/resume.md`](../plan-implementation/shared/resume.md).

The shared procedure lives in `plan-implementation`, read from here as `../plan-implementation/shared/<file>`: installed skills are sibling directories, so the path resolves after install. Single-slice work belongs in `/plan-implementation` directly; this skill is for several slices.

## 0. Opening

Follow [`../plan-implementation/shared/opening.md`](../plan-implementation/shared/opening.md) in full: orient, scale questions, start card, short intent grill, the macro context map `<slug>.map.md`, and the pause.

- The card's route is `plan-feature`, or `plan-feature XL` for foggy, months-long or architectural work: then also follow [`xl.md`](xl.md).
- If the answers say one slice, recommend `/plan-implementation` before the card. Switching after the card means the opening is already paid; carry the plan folder over and enter `plan-implementation` as *slice of a plan* for `S1`.
- *Ends when* on the card: `PRD → roadmap → slices → published per config → views updated`.

## 1. Full grill

The second grill, after the pause. Read and follow [`../grilling/SKILL.md`](../grilling/SKILL.md), with IDs, transcript and bounds from [`../plan-implementation/shared/rounds.md`](../plan-implementation/shared/rounds.md). If `domain-modeling` is installed (`../domain-modeling/SKILL.md`), follow it alongside, so terms the grill settles land in the glossary and hard-to-reverse choices become ADRs; without it, record terms in PRD §1.12.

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

Fill the rest of `prd.md` from [`../write-a-prd/prd-template.md`](../write-a-prd/prd-template.md). Stories keep the US-ids the opening gave them; new ones take the next free id. The PRD is **living**: later steps and every slice's design edit it in place with the *revised from* marker, and § numbers and US-ids never change.

Cold-read it and show the checkpoint card ([`../plan-implementation/shared/rounds.md`](../plan-implementation/shared/rounds.md)).

## 3. Roadmap

Follow [`roadmap.md`](roadmap.md): README §0.3 Now / Next / Later, and §0.4 Frozen scope for everything date-gated.

## 4. Draft slices

Break the stories into **tracer-bullet** slices with the vertical-slice rules in [`../prd-to-issues/SKILL.md`](../prd-to-issues/SKILL.md) step 3, and quiz the user on the breakdown as its step 4 does, in a round. XL: slice only what [`xl.md`](xl.md) says is specifiable.

For each approved slice `S<n>`, create `slices/S<n>-<name>/slice.md` as prd-to-issues step 5 writes it, and its row in the roadmap table. Every US-id is covered by a slice, frozen, or out of scope.

Cold-read and show the checkpoint card.

## 5. Publish

Read and follow, each in **from-plan** mode, which skips its interview:

1. [`../write-a-prd/SKILL.md`](../write-a-prd/SKILL.md) for `prd.md`;
2. [`../prd-to-issues/SKILL.md`](../prd-to-issues/SKILL.md) for the Now slices. Next and Later slices are published when they become Now, so their issues are not stale before anyone builds them.

Each runs `devkit-config publish`. With the default, nothing leaves the folder.

## 6. Tracking

Run `~/.config/devkit/bin/devkit-config tracking` and follow [`../plan-implementation/shared/views.md`](../plan-implementation/shared/views.md): an item per slice, linking its `slice.md`.

## 7. Close

1. Update README §0.1 so a cold reader can continue: the next action is `/plan-implementation <plan> S<first Now slice>`, and it names who or what it waits on.
2. Report the Ds made this session, every file written, and the ignore line if the opening added one.
