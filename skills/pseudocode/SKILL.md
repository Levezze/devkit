---
name: pseudocode
description: "Walk code before writing it: pseudocode per unit of work, then the questions it exposes, put to the user. Use when the user asks for pseudocode or a walkthrough of a planned change."
---

# Pseudocode

Walk the code before writing it. For each unit of work, write pseudocode for its real paths, then put the decisions the pseudocode exposes to the user. This is where *"why are we writing this at all?"* surfaces, while it is still cheap to answer.

## Input

- **Inside a plan** (called by `plan-implementation`, or given a plan folder and slice): the units in scope come from `slices/S<n>-<name>/design.md` §3.n.9 and the card's *Walk* line. Write `slices/S<n>-<name>/walkthrough.md`, follow the plan's ID, round and transcript rules in [`../../share/planner/rounds.md`](../../share/planner/rounds.md) (relative to this skill's real directory: resolve it with `realpath`, since an installed skill is a symlink into the devkit checkout), and take Q-ids from the plan's README §0.6.
- **Plan mode** is inside a plan *and* called by `plan-implementation`: record each question as a Q in README §0.6 and in the unit's *Questions*, and do not ask; the caller's grill asks them with its own. Given a plan folder directly, ask them here as below.
- **Standalone:** the units are whatever the user names: a function, a change, a ticket. If they name a whole feature, split it into units first and confirm the list. Write the walk in the reply. With a discussion document open in the session, or when `discussion-doc` *When to open one* says to open one (a walk longer than about a screen or holding questions for the user, or the user asking to read along), write it there instead, one unit per section, as [`../discussion-doc/SKILL.md`](../discussion-doc/SKILL.md) says, and cite its indexes in the reply. Number questions Q1, Q2, ….

Read the code each unit touches before walking it. Name real functions, files and types.

## Per unit

1. **Pseudocode** — the main path, then each edge path. Close enough to the code that a reviewer can check the diff against it later.
2. **Manual vs generated** — what is hand-written, and what is produced from something else (codegen, a schema, a migration tool, a library).
3. **Edge cases** — inputs, states, concurrency, failure, retries.
4. **Test cases** — named, each a behaviour someone would notice breaking.
5. **Questions** — every choice the pseudocode forced, each with your recommendation.

In a plan, `walkthrough.md` opens with `# S<n> <name> — Walkthrough`, an `Updated: <YYYY-MM-DD>` line and an `Up:` line linking to `design.md`. Each unit is one section:

```markdown
## §4.n.u U<n>.<u> <unit name>
*updated <YYYY-MM-DD>*
### Pseudocode
### Manual vs generated
### Edge cases
### Test cases
### Questions   (Q-ids → D-ids / P-ids, one line each)
```

With estimates on ([`../../share/planner/estimation.md`](../../share/planner/estimation.md)), add `### Estimate (unchanged | was → now, and why)`.

For many units in Claude Code, a drafter subagent per group can write the first pass. You own the questions and the edits.

## Questions to the user

Not in plan mode: ask the questions as one round: the whole frontier, each with a recommendation. Wait for the answers, then apply them to the pseudocode. A question whose answer changes another unit's walk is applied there too.

**Done when** every unit in scope has all five parts and every question is answered or parked (in plan mode: recorded as a Q). Inside a plan, a walk that changed the design doc is marked *revised from §4.n.u* there.
