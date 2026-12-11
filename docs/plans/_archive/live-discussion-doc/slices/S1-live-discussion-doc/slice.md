> **Archived 2026-12-11** — history, not current. Current: [`skills/discussion-doc/SKILL.md`](../../../../../../skills/discussion-doc/SKILL.md). Still open: [#112](https://github.com/Levezze/devkit/issues/112)

# S1 live-discussion-doc

Parent PRD: [`../../prd.md`](../../prd.md)

## What to build

Planning conversations and consults open a live, indexed discussion document at the first substantive message, without being asked. `discussion-doc` gets the trigger step, a `Start here` entry section, several indexes per question, links between sections, optional claim tags, and a worktree home. The planners write their pre-card material into a standalone doc that is folded into the plan on approval. `consult-peers` writes its answer into the open doc. `merge-pr` moves a kept worktree's discussion docs to the main checkout.

Design: [`design.md`](design.md)

## Acceptance criteria

- [x] `discussion-doc` *When to open one* opens a doc for a planning conversation, a consult, or an answer longer than a screen or holding questions, at the first substantive message, unasked; its description says so (US-1, US-6).
- [x] The template's first section is `<key>.1 Start here` with status, next step and a pending-questions table linked to sections (US-2).
- [x] *In the conversation* lets a question cite one or more indexes; *Links* covers links between sections of one document; claim tags are optional (US-2).
- [x] `share/planner/opening.md` writes a standalone doc and pre-card transcript from step 1, and folds them into the plan on approval with Q-ids unchanged (US-3).
- [x] `consult-peers` §5 writes the answer into an open doc once every reading is back, or opens one when long or holding questions (US-4).
- [x] In a worktree session the doc lives in the worktree, the agent says so, and `merge-pr` moves it to the main checkout before removing the worktree (US-5).
- [x] `npm test` is green.

## Stories addressed

US-1, US-2, US-3, US-4, US-5, US-6

## Tier

standard · AFK

## Blocked by

None.
