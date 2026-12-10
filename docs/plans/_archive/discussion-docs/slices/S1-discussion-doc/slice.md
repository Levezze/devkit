> **Archived 2026-12-09** — history, not current. Current: [`skills/discussion-doc/SKILL.md`](../../../../../../skills/discussion-doc/SKILL.md)

# S1 discussion-doc

Parent PRD: [`../../prd.md`](../../prd.md)

## What to build

A standalone `discussion-doc` skill that owns how discussion documents are written and cited in conversation, plus the pointer edits that make the planners and three other skills use it.

Design: [`design.md`](design.md)

## Acceptance criteria

- [x] `/discussion-doc` works with no plan folder and a single level, and states the rules for levels, the `2a.3` index, links up and down across repos, per-section dates, readability and the chat convention (US-1–US-4).
- [x] The planners' shared files point at it and keep their §0–§4 numbers; `docs: none` writes to a local file (US-5).
- [x] `pseudocode`, `grilling` and `diagnosing-bugs` write into an open discussion document (US-1).
- [x] Installing a planner or `pseudocode` brings `discussion-doc`; `npm test` is green.

## Stories addressed

US-1, US-2, US-3, US-4, US-5

## Tier

standard (instruction files) · AFK

## Blocked by

None.
