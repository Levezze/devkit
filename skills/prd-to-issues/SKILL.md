---
name: prd-to-issues
description: "Break a PRD into independently-grabbable issues using tracer-bullet vertical slices, kept in the plan folder and published where the workflow config says. Use when user wants to convert a PRD to issues, create implementation tickets, or break down a PRD into work items."
---

# PRD to Issues

Break a PRD into independently-grabbable issues using vertical slices (tracer bullets). Each slice is a file, `slices/S<n>-<name>/slice.md`, in the PRD's plan folder; a published issue is a view of that file.

Two modes:

- **Standalone** (the default): steps 1–6.
- **From a plan**: the slices are already approved as `slice.md` files (all of them, or the ones the caller names). Skip the interview: steps 5–6 only. `plan-feature` and `plan-implementation` call this mode. When the folder has a README, only slices in its §0.3 **Now** bucket that are not `dropped` are published; name any others as skipped. A `dropped` slice in any bucket that already has an issue (a `Published:` line, or an `S<n>` key in the link library, including one resume recorded from [`publishing.md`](../write-a-prd/publishing.md) step 5's search) gets a cancellation update instead, never a new issue: update that issue in place ([`publishing.md`](../write-a-prd/publishing.md) *Updating*) to say the slice was dropped, citing its D, and close it where the destination allows.

Each `../` path is relative to this skill's real directory: resolve it with `realpath` first (an installed skill is a symlink into the devkit checkout).

## Standalone

### 1. Locate the PRD

Ask the user where the PRD is: a `prd.md` path or plan folder, a link to a published PRD, or a PRD in a local scratch folder, in the conversation or pasted (as with `docs: none` and no publishing). A published PRD made by `write-a-prd` is a short view linking to its `prd.md`: follow the link and use that file and its plan folder. Only a published PRD with no such link is the PRD itself; read it with the tool the link belongs to, including its comments. A PRD with no `US-n` ids or § numbers (an older `write-a-prd` PRD, or one from elsewhere) keeps its own labels: cite its own story labels and headings wherever this skill says US-n or §1.n, and count them as the story IDs.

The slices go in the PRD's plan folder. A PRD outside any plan folder gets one, found as [`../write-a-prd/SKILL.md`](../write-a-prd/SKILL.md) step 5 does. A PRD link the user gave stays in the conversation with `docs: none`; otherwise it goes in that folder's `links.local.md` under `PRD` ([`../../share/planner/plan-folder.md`](../../share/planner/plan-folder.md) *Link library*) before step 5 writes any `slice.md`. A pasted or in-conversation PRD needs a parent too, unless `docs` is `none`: once the user approves its text, save it as that folder's `prd.md` under [`plan-folder.md`](../../share/planner/plan-folder.md) *Never in a plan file*, or record a durable link the user gives under `PRD`, before step 5 writes any `slice.md`.

### 2. Explore the codebase (optional)

If you have not already explored the codebase, do so to understand the current state of the code.

### 3. Draft vertical slices

Break the PRD into **tracer bullet** slices. Each is a thin vertical slice that cuts through ALL integration layers end to end, NOT a horizontal slice of one layer.

Slices may be HITL or AFK. HITL slices need human interaction, such as an architectural decision or a design review. AFK slices can be implemented and merged without one. Prefer AFK over HITL where possible.

<vertical-slice-rules>
- Each slice delivers a narrow but COMPLETE path through every layer (schema, API, UI, tests)
- A completed slice is demoable or verifiable on its own
- Prefer many thin slices over few thick ones
- Every user story (US-n) is covered by some slice, or explicitly left out
</vertical-slice-rules>

### 4. Quiz the user

Present the breakdown as a numbered list. For each slice, show:

- **Title**: short descriptive name
- **Type**: HITL / AFK
- **Tier**: deep / standard / light, which sets how the slice's work is reviewed ([`../../share/planner/review-tiers.md`](../../share/planner/review-tiers.md) *Choosing a tier*), with your recommendation
- **Blocked by**: which other slices (if any) must complete first
- **User stories covered**: US-ids from the PRD

Ask the user:

- Does the granularity feel right? (too coarse / too fine)
- Are the dependency relationships correct?
- Should any slices be merged or split further?
- Are the correct slices marked HITL and AFK?
- Is each slice's tier right?

Iterate until the user approves the breakdown.

## Both modes

### 5. Write the slice files

- Standalone: run `~/.config/devkit/bin/devkit-config docs` first; this and every later lookup run from the repo that owns the work, as [`../../share/planner/opening.md`](../../share/planner/opening.md) §2 says, asking the user if that is ambiguous; exit 2 or any other failure → stop and show the error. Only exit 0 with a body of `none` means no files in a repo: write each slice to the PRD's local scratch folder, or a new one outside every repo, as [`../../share/planner/plan-folder.md`](../../share/planner/plan-folder.md) says for `docs: none`, and give the user the path. Otherwise create `slices/S<n>-<name>/slice.md` per approved slice, under [`../../share/planner/plan-folder.md`](../../share/planner/plan-folder.md) *Never in a plan file*, numbered in dependency order: a `# S<n> <title>` line (the issue's title), then the body template below.
- From a plan: the files exist. Check each against the template; report a missing part, and never invent one. When `prd.md` now has a `Published:` line, put that key under *Parent PRD*.

<issue-template>
## Parent PRD

<`PRD` when the link library has a `PRD` key (a published PRD, or an outside one registered in step 1; a published body shows the link itself only on the same destination or when cleared for sharing, else the path; an outside PRD with no `prd.md` shows the key, or nothing with a note, per publishing.md step 5, never a path), otherwise the path to prd.md>

## What to build

A concise description of this vertical slice. Describe the end-to-end behavior, not layer-by-layer implementation. Reference specific sections of the parent PRD (§1.n) rather than duplicating content.

## Acceptance criteria

- [ ] Criterion 1
- [ ] Criterion 2

## Blocked by

- S<n> <title> (if any)

Or "None - can start immediately" if no blockers.

## User stories addressed

- US-3
- US-7

Tier: <deep | standard | light> · <HITL | AFK>
</issue-template>

### 6. Publish

Follow [`../write-a-prd/publishing.md`](../write-a-prd/publishing.md). When published, *Blocked by* cites the blockers' published ids as well, under [`publishing.md`](../write-a-prd/publishing.md) step 5's link check. With no destination configured, the slices stay in the plan folder; tell the user their paths, and that a slice's PR body should link its `slice.md` (which links `prd.md`) so the review can find the plan.

Leave the parent PRD as it is.
