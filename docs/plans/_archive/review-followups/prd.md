> **Archived 2026-12-09** — history, not current. Current: [`skills/merge-pr/followups.md`](../../../../skills/merge-pr/followups.md), [`skills/merge-pr/SKILL.md`](../../../../skills/merge-pr/SKILL.md). Still open: https://github.com/Levezze/devkit/issues/89

# Review follow-ups and merged-worktree cleanup — PRD

Updated: 2026-12-07
Up: [README](README.md)

## §1.1 Problem and why now
*updated 2026-12-07 · revised from R-1, R-2*

A passing review defers its minor items to a "Follow-ups from #N" issue, and nothing works them. By 2026-12-07 seven such issues were open (#57, #58, #60, #65, #66, #69, #73). On 2026-12-04 the developer asked for a sub-agent that keeps fixing deferred items in its own session while the main work moves on. The review-loop plan built only the issue (its D-6, D-9).

Merged work also leaves its worktree behind: 18 clean, merged worktrees had piled up by the same date.

## §1.2 Who
*updated 2026-12-07 · revised from R-1, R-2*

- The developer: wants the main work never blocked by minor items, and no leftover debt or clutter. Decides scope and "done".
- The implementing agent: merges a PR and moves on to the next slice.
- The fixer agent: a subagent of the session that merged, working the deferred items while that session moves on.

## §1.3 User stories
*updated 2026-12-07 · revised from R-1, R-2*

The developer:
- **US-1** As the developer, when a review defers minor items and the PR merges, I want an agent already working them in the background, so deferred items get fixed instead of piling up as issues.
- **US-2** As the developer, when a fixer hits a question only I can answer, I want the session that started it to put it to me, and the fixer to keep going on its other items meanwhile.
- **US-3** As the developer, after any merge, I want the merged PR's worktree and local branch gone, so my worktree list shows only live work.

The developer, continued:
- **US-7** As the developer, when I ask for a change, I want the agent to carry it from the open PR through review and fixes to the merge in one go, and to come back to me only for a decision that is mine, so I don't have to nudge it after every step.

The implementing agent:
- **US-4** As the implementing agent, when a review I merged on deferred items, I want merge-pr to tell me to start a fixer subagent on them, or to leave them for the long-running agent the settings name, so I start the next slice in the same turn instead of fixing nits.

The fixer agent:
- **US-5** As the fixer agent, when I take a follow-up item, I want to work from the current main and the review's own list, so I fix what is still wrong and skip what later work already changed.
- **US-6** As the fixer agent, when my items are done or nothing more can move, I want to close the issue once my PR has merged, or leave its status on it, then end with one report to the session that started me: the PR and its merge, each item I dropped and why, and every question, so that session can tell the developer.

## §1.4 Outcome
*updated 2026-12-07 · revised from R-1, R-2*

- After a merge whose review deferred items, a fixer is running on them, or merge-pr's report says why none could start (US-1, US-4).
- After a merge, the PR's worktree and local branch no longer exist, unless the worktree is one the cleanup keeps (dirty, locked, the merging session's own, another PR's merged within the hour, a branch PRs merge into, or one holding devkit's own local files), and the report names each kept one (US-3).
- A fixer's blocker question reaches the developer through the session that started it, while the fixer moves on to its next item (US-2, US-6).
- A deferred issue can be told from a PRD or slice issue at a glance and by a filter (US-1).
- After a PR opens, the agent reviews, fixes and re-reviews without ending its turn, and stops only at the cases D-13 lists (US-7).

## §1.5 Scope
*updated 2026-12-07 · revised from R-1, R-2*

In: merge-pr prose and its tests; removing afk-merge's follow-ups paragraph; the fixer's brief; a `followups` setting; worktree cleanup in merge-pr; the keep-going rule in pr-review, fix-pr-review, implement and the workflow section.
Out: anything long-running or cross-session (a queue, a state file, a dashboard, an orchestrator), which is CBC's; fixing the seven existing issues, which the fixer started by hand on 2026-12-07 already works on; #66, which needs its own design; afk-merge's rename and slimming (README P-1).
