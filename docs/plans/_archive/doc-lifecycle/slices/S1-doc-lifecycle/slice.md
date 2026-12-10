> **Archived 2026-12-09** — history, not current. Current: [`ADR 0003`](../../../../../adr/0003-finished-plans-are-archived.md), [`share/planner/plan-folder.md`](../../../../../../share/planner/plan-folder.md), [`skills/documentation-pass/SKILL.md`](../../../../../../skills/documentation-pass/SKILL.md), [`skills/merge-pr/SKILL.md`](../../../../../../skills/merge-pr/SKILL.md), [`README.md`](../../../../../../README.md). Still open: https://github.com/Levezze/devkit/issues/93

# S1 doc-lifecycle

Parent PRD: [`../../prd.md`](../../prd.md)

## What to build

An end for devkit's working documents. A plan stays current while it is built (*As built* notes), and once the merge that completes it lands, a close-out PR runs a full documentation pass and moves the plan to `_archive/` as history. ADRs are chosen in the grill and written by the PR that builds each decision. Standalone discussion docs stay local unless they become a plan. One ADR rule, one reading line for every agent, and every document linked in the chat.

Design: [`design.md`](design.md)

## Acceptance criteria

- [ ] After the merge that completes a plan (every slice `done` or `dropped`), `merge-pr` opens the close-out PR: `documentation-pass` over the feature with its edits applied without waiting, missing `ADR: yes` ADRs written, the plan moved to `_archive/<slug>/` (or the `docs` section's `Archive:` path) with an `Archived` line atop each file, links repointed, open P-n and Q-n filed as one issue; the PR goes through the usual review loop, `/afk-merge` included. When the last-numbered slice merges with others open, it tells whoever it reports to which ones. `/documentation-pass --close <plan>` starts a close-out by hand (US-1, US-2).
- [ ] When a slice completes, `/implement` adds *As built* notes to its design doc; `plan-folder.md` and both planners' SKILL.md say a plan stays current while built (US-3).
- [ ] `discussion-doc` keeps a standalone document local by default (kept out of git as context maps are) and folds it into a plan when one starts (US-4).
- [ ] The grill marks ADR-worthy decisions; `/implement` writes each ADR with an `Origin:` line in the PR that builds it; `documentation-pass` and `documentation-scholar` use `domain-modeling`'s ADR bar, `docs/adr/` and `ADR-FORMAT.md` (US-5).
- [ ] The reading line is in `claude/devkit-workflow.md` and in the skills that read plans (US-6).
- [ ] The planners, the shared planner files and `discussion-doc` say to link every document the agent writes or asks the user to read, as a clickable absolute-path link outside code blocks (US-7).
- [ ] devkit's completed plans are under `docs/plans/_archive/` with their `Archived` lines (D-18), and `docs/adr/0003` records why finished plans are archived (D-13).
- [ ] `npm test` is green.

## Stories addressed

US-1, US-2, US-3, US-4, US-5, US-6, US-7

## Tier

standard · AFK

## Blocked by

None.
