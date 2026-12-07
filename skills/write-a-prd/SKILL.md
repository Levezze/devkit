---
name: write-a-prd
description: "Create a PRD through user interview, codebase exploration, and module design, then publish it where the workflow config says (by default, a file in the plan folder). Use when user wants to write a PRD, create a product requirements document, or plan a new feature."
---

# Write a PRD

Two modes:

- **Standalone** (the default): interview the user, then write and publish the PRD. Steps 1–6.
- **From a plan**: given a plan folder with `prd.md`, or a PRD file, skip the interview: the planner already asked. Steps 5–6 only. `plan-feature` and `plan-implementation` call this mode.

The PRD's shape is [`prd-template.md`](prd-template.md), with user stories as `US-1`, `US-2`, …, each naming a real user as its *User stories* section says. Each `../` path is relative to this skill's real directory: resolve it with `realpath` first (an installed skill is a symlink into the devkit checkout).

## Standalone

You may skip steps you don't consider necessary.

1. Ask the user for a long, detailed description of the problem they want to solve and any ideas for solutions.
2. Explore the repo to verify their assertions and understand the current state of the codebase.
3. Interview the user relentlessly about every aspect of this plan until you reach a shared understanding. Walk down each branch of the design tree, resolving dependencies between decisions one by one.
4. Sketch the major modules to build or modify. Actively look for opportunities to extract deep modules that can be tested in isolation: a lot of functionality behind a simple, testable interface that rarely changes. Check with the user that these modules match their expectations, and which modules they want tests written for.

## Both modes

5. **Write the PRD file.**
   - From a plan: the file exists. Check it against the template; report any empty § the plan should have filled, and never invent content to fill it.
   - Standalone: fill the template, under *Never in a plan file* in the `plan-folder.md` linked below. Run this and every later `devkit-config` lookup from the repo that owns the work, as [`../../share/planner/opening.md`](../../share/planner/opening.md) §2 says, asking the user if that is ambiguous. Save it as `prd.md` in a plan folder: the one the user names, or the place `~/.config/devkit/bin/devkit-config docs` says, or with its default the detection in [`../../share/planner/plan-folder.md`](../../share/planner/plan-folder.md) with `<type>/<slug>/` from the PRD's subject. A body of `none` → no file in a repo: write the PRD to a local scratch folder outside every repo, as `plan-folder.md` says for `docs: none`, and give the user its path. Exit 2 or any other failure → stop and show the error.
6. **Publish** per [`publishing.md`](publishing.md). With no destination configured, the PRD stays in the plan folder; tell the user its path.
