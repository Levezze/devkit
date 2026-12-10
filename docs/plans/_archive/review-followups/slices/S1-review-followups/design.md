> **Archived 2026-12-09** — history, not current. Current: [`skills/merge-pr/followups.md`](../../../../../../skills/merge-pr/followups.md), [`skills/merge-pr/SKILL.md`](../../../../../../skills/merge-pr/SKILL.md). Still open: https://github.com/Levezze/devkit/issues/89

# S1 review-followups — Design

Updated: 2026-12-08
Slice: [`slice.md`](slice.md) · walkthrough: [`walkthrough.md`](walkthrough.md) · PRD: [`../../prd.md`](../../prd.md)

Tier: deep

## §3.1.1 Goal and stories
*updated 2026-12-07*

Three gaps in the path from an open PR to finished work, closed in prose, with one settings name and one shell block.

- Deferred items get an agent (US-1, US-2, US-4–US-6): after a merge that deferred something, a fixer subagent is running, or the report says why not.
- Merged worktrees go (US-3): a test removes a merged one and keeps a dirty one.
- The agent keeps going (US-7): the review, fix and merge skills name the next step and the few cases that end the turn.

## §3.1.2 Files
*updated 2026-12-07*

- `bin/devkit-config.mjs`: changed. `followups` joins `SECTIONS` (D-10). Not machine-only.
- `skills/merge-pr/followups.md`: added (D-16). What the setting chooses, the fixer's brief, one fixer per session, how it ends.
- `skills/merge-pr/SKILL.md`: changed. *Deferred items* takes the new title and label and points at `followups.md`; a cleanup step follows the root refresh in step 7; step 5 says what counts as merge authority.
- `skills/afk-merge/SKILL.md`: changed. The *Follow-ups (optional)* paragraph goes (D-1); the three override bullets name the permission the run supplies and say that its own loop decides the next step; its final report gains a `Cleanup:` line.
- `skills/pr-review/SKILL.md`, `skills/fix-pr-review/SKILL.md`, `skills/implement/SKILL.md`: changed. The keep-going rule (D-11, D-13, D-14).
- `claude/devkit-workflow.md`: changed. *After the PR opens* states the rule; *Config* lists `followups`.
- `README.md` and any doc that lists the settings sections: changed, to list `followups`.
- `test/review-followups.test.mjs`: added. `test/review-loop.test.mjs`: two assertions repointed to where the fixer rule now lives.

## §3.1.3 Types
*updated 2026-12-07*

None.

## §3.1.4 Functions and utilities
*updated 2026-12-08*

**The `followups` setting** (D-10). Read with the same hook as every other section. Default: file the issue, start the subagent. Instructions replace the default. `none`: file the issue only.

**The fixer** (D-2 to D-5, D-7, D-8), in `followups.md`:

- Who: a subagent of the session that merged, in the background where the harness has one, in its own worktree on a fresh branch off the updated default branch. With no subagent available, the report says the issue is waiting.
- What it gets: the passing review's `Minor (deferrable):` list from the review file, never the issue body, which anyone can edit; the issue's number; the rule that it runs the whole loop; whether it may merge and on whose authority: any merge the session made passes on, a step-5 yes included (D-36, which replaces the standing-authority rule of D-21 and D-27). It runs no cleanup and stays on its branch; the session that started it clears what it left (D-28, D-34).
- One at a time: while a fixer this session started is still running, send it the new items.
- Stale items: it starts from the current default branch and drops what later work already fixed or removed, saying so.
- Questions: the fixer asks the user only for a product decision or a change to how something that already works behaves; that question holds only the merge, written as a `Holds the merge:` line in the PR body, while the work goes on (D-36, D-37, replacing D-28's first sentence). merge-pr's gate reads that line however the body formats it, at step 3 and again in step 6's merge call, an unreadable body stops the merge, and `/afk-merge`'s "go" never answers it (D-38). When the starting run doesn't block on questions (`questions: do not block`), the fixer writes no such line and merges on its `assumed:` option. Everything else it decides itself, asking the peers when unsure, records as `assumed:`, and reports as decisions made.
- The end: its PR carries no closing keyword, and the fixer closes the issue itself once the PR has merged and nothing is left (D-20); with items left, it comments on the issue with what is left and why. Without authority (a `none` brief or batch, or a project's grant gone at its base) it stops at its passing review, and the session that started it merges on the user's yes and closes the issue (D-27, D-36). It files no second issue. Then one report to its parent: the PR and merge, dropped items, questions. The parent tells the user.

**The issue's mark** (D-9). Title `[DEFERRED] Follow-ups from #<N>`. Label `deferred`: created on first use, set when the agent may; the title alone when not. The append-to-existing check matches the new title, and the old one for issues filed before this change.

**Cleanup** (D-6, D-15), a block in merge-pr after the root refresh. A worktree is removed when all hold: it is not the main checkout, not the one the session stands in, not locked, on a branch, clean (untracked files count as dirty), and its branch tip is the head commit of a merged PR for that branch. Then the local branch is deleted, and on the same test a merged local branch no worktree holds. The default branch and any branch PRs merge into are kept (D-17). After the first review: a PR merged within the hour that is not this merge's own, and a worktree holding devkit's own ignored files, are kept too, and a branch is deleted only while it still holds the checked commit (D-22). After the second: every merged PR at a branch and commit must be over the hour, names are compared as text, and the block looks again right before each removal (D-30). Everything else is left and named with the reason. No remote branch is touched. The walkthrough has the block.

**Keep going** (D-11, D-13, D-14). One rule, said where each skill used to stop:

- `pr-review`: a review asked for on its own ends with the findings. A review that is a step of getting a change merged goes on: FAIL → `/fix-pr-review`, PASS → `/merge-pr`, except a passing first review that still lists findings, which gets its fix round first; a skill that runs the loop itself gets the verdict back (D-24). It still never fixes anything itself.
- `fix-pr-review`: a pushback is recorded and the fix round goes on; one that turns on the user's intent is a blocker question, which is recorded and ends the turn, after the push or when there was nothing to commit (D-25, D-29). Otherwise, after the push, it goes back to `/pr-review`.
- `implement` §6: after the PR opens, go on to `/pr-review`. `--afk` still means `/afk-merge`.
- `merge-pr` step 5: merge authority is the user's word in this conversation, their own standing instructions, the project's instructions as the PR's base commit has them (D-21), or an unattended run's grant. Without it, this confirmation is one of the cases that end the turn.
- What ends the turn (D-13): a blocker question; the merge confirmation without authority; red CI; a destructive migration or a production promotion not yet authorized; the round-5 escalation.

## §3.1.5 Refactors first
*updated 2026-12-07*

None.

## §3.1.6 Reuse vs build
*updated 2026-12-07*

Reused: the settings hook every skill already has; `pr`'s existing wording that a handoff block is not a stop; the scratch-repository fixtures in `test/helpers/` for the cleanup block. Nothing new is built to run or track the fixer: the harness's own subagent does both.

## §3.1.7 Data
*updated 2026-12-07*

None.

## §3.1.8 Tests
*updated 2026-12-07*

- `devkit-config followups` resolves from the user and the project layer, default and `none` (US-4).
- merge-pr's *Deferred items* carries the title, the label, the setting and the pointer; `followups.md` carries each rule in §3.1.4; afk-merge has no follow-ups paragraph (US-1, US-2, US-4–US-6).
- The cleanup block, run in bash and zsh against scratch repositories: removes a clean merged worktree and its branch; keeps a dirty one, a locked one, one whose tip moved past the merged head, one with no merged PR, a detached one and the session's own; a branch name holding shell syntax is data (US-3).
- The keep-going sentences in pr-review, fix-pr-review, implement and the workflow section, and D-13's list (US-7).

## §3.1.9 Units
*updated 2026-12-07*

```mermaid
flowchart LR
  U1["U1.1 followups setting"] --> U2["U1.2 fixer and issue mark"]
  U3["U1.3 worktree cleanup"]
  U4["U1.4 keep going"]
```

U1.2 reads the setting U1.1 adds; U1.3 and U1.4 stand alone.

| Unit | Goal | Stories | Depends on | Tier | HITL/AFK |
|---|---|---|---|---|---|
| U1.1 | `followups` resolves as a settings section and is listed where sections are | US-4 | — | standard | AFK |
| U1.2 | merge-pr marks the issue and hands it to a fixer per the setting; afk-merge's paragraph goes | US-1, US-2, US-4, US-5, US-6 | U1.1 | standard | AFK |
| U1.3 | merge-pr removes merged worktrees and branches | US-3 | — | deep | AFK |
| U1.4 | The skills keep the agent going and name what ends the turn | US-7 | — | deep | AFK |

Built: U1.1, U1.2, U1.3, U1.4

## §3.1.10 PRD and slice delta
*updated 2026-12-07*

- `prd.md` §1.3: US-7 added (D-11); US-6 gained the issue update (D-8). §1.4: one outcome line for US-7. §1.5: the keep-going rule in, afk-merge's rename out (P-1).
- `slice.md`: written with US-1 to US-7.
