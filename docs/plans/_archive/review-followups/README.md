> **Archived 2026-12-09** — history, not current. Current: [`skills/merge-pr/followups.md`](../../../../skills/merge-pr/followups.md), [`skills/merge-pr/SKILL.md`](../../../../skills/merge-pr/SKILL.md). Still open: https://github.com/Levezze/devkit/issues/89

# Review follow-ups and merged-worktree cleanup

Updated: 2026-12-08
Up: [review-loop](../review-loop/README.md), which built the follow-up issue this plan puts an agent on

## §0.1 Where we are
*updated 2026-12-07*

- **Step:** archived, 2026-12-09
- **Next action:** none: S1 is built. P-1 waits for the developer.
- **Waiting on:** nothing
- **Slices still needing a design:** none
- **Views:** none (tracking and publish are default)

## §0.2 Card
*updated 2026-12-07 · approved (D-12)*

```
PLAN  review-followups                 feature · size M (guess)
─────────────────────────────────────────────────────────────────────────────
Route      plan-implementation
Due        none
Repos      devkit                               (from: request)
Exists     merge-pr files "Follow-ups from #N" and stops; afk-merge says a
           fixer is optional ("you may start one"); nothing removes a
           merged PR's worktree or branch

Docs       docs/plans/review-followups/   (detected: docs/plans/ is tracked)
           · alt: none
Tracking   none
Publish    plan folder only
Review     deep: merge-pr's gate and merge steps · standard: rest
           · light: plan docs
           security floor on every tier
Walk       deep units
Estimates  off

Ends when  design (+ walkthrough) written → PRD delta → views updated
```

## §0.3 Roadmap
*updated 2026-12-07*

```mermaid
flowchart TD
  subgraph now["Now · no date"]
    S1["S1 review-followups"]
  end
```

One slice, in Now, no date.

| Slice | Bucket | Stories | Blocked by | Status | Tracker | Published |
|---|---|---|---|---|---|---|
| S1 review-followups | Now | US-1 – US-7 | — | done | | |

## §0.4 Frozen scope
*updated 2026-12-07*

| ID | Not before | Why |
|---|---|---|

## §0.5 Decisions
*updated 2026-12-08*

| ID | Decision | Argued in | Date |
|---|---|---|---|
| D-1 | merge-pr hands deferred items on, in every merge, attended or not. afk-merge's "Follow-ups (optional)" paragraph goes: afk-merge only lets the agent run the merge end to end without ending its turn. | R-1 (Q-1) | 2026-12-07 |
| D-2 | The fixer is a subagent of the session that merged, started right after the merge. devkit builds no long-running fixer, queue or state file: that is CBC's. A setting chooses between the subagent and leaving an issue for long-running infrastructure (Q-9). | R-1 (Q-2) | 2026-12-07 |
| D-3 | The fixer runs the whole loop: implement, review, fix, merge. | R-1 (Q-3) | 2026-12-07 |
| D-4 | The fixer starts from the current default branch and drops an item later work already fixed or removed, saying so in its PR. The main session does not track or cancel it by file. | R-1 (Q-4) | 2026-12-07 |
| D-5 | The fixer's questions and its report go to the session that started it, as any subagent's do, and that session tells the user. No other channel. | R-1 (Q-5) | 2026-12-07 |
| D-6 | After a merge, merge-pr removes the merged PR's worktree and local branch, and also any other worktree that is clean and whose branch's PR merged. A dirty worktree, or one with no merged PR, is left and reported. | R-1 (Q-6) | 2026-12-07 |
| D-7 | One fixer per session at a time: while one it started is still running, the session sends it the new items instead of starting a second, so two fixers never edit the same file. (agent's call) | R-1 (Q-2, Q-5) | 2026-12-07 |
| D-8 | merge-pr always files the issue first. The fixer closes it through its PR, or comments on it with what is left, and then reports to the session that started it. | R-2 (Q-7) | 2026-12-07 |
| D-9 | The issue is titled `[DEFERRED] Follow-ups from #<N>` and carries the label `deferred` wherever the tracker has labels and the agent may set one. | R-2 (Q-8) | 2026-12-07 |
| D-10 | A `followups` settings section, readable from a project's settings as well as the machine's: nothing configured → file the issue and start the subagent; instructions → they replace that; `none` → file the issue only. | R-2 (Q-9) | 2026-12-07 |
| D-11 | The keep-going rule is part of this slice: review, fix, re-review and merge run on without ending the turn, and a skill ends it only for a decision that is the user's. afk-merge's rename and slimming stay out (P-1). | R-2 (Q-10) | 2026-12-07 |
| D-12 | The card in §0.2 stands. No map pause and no further question rounds: the remaining choices are the agent's calls, listed here and in the PR. | R-2 | 2026-12-07 |
| D-13 | What still ends the turn: a blocker question, the merge confirmation where the session has no merge authority, red CI, a destructive migration or a production promotion not yet authorized, and the round-5 escalation. A request that asked only for a review still ends with the findings. (agent's call) | design §3.1.4 | 2026-12-07 |
| D-14 | A pushback no longer waits for the user. fix-pr-review records it in the commit and its summary, and the next review weighs it. A pushback that turns on what the user meant is a blocker question. (agent's call) | design §3.1.4 | 2026-12-07 |
| D-15 | Cleanup removes a worktree only when it is clean, not locked, not the one the session stands in, and its branch tip is the head commit of a merged PR. It deletes the local branch on the same test, and never touches a remote branch. (agent's call) | design §3.1.4 | 2026-12-07 |
| D-16 | The fixer's rules live in a new `skills/merge-pr/followups.md`, so merge-pr's own file grows by one short paragraph. (agent's call) | design §3.1.2 | 2026-12-07 |
| D-17 | Cleanup also deletes a merged local branch no worktree holds, keeps the default branch and any branch PRs merge into, asks the host once (the last 1000 merged PRs), and does not run `git worktree prune`. (agent's call) | walkthrough §4.1.3 | 2026-12-07 |
| D-18 | A failing review whose fix round pushed back every finding and committed nothing goes to the user: no commit carries the pushbacks and the head doesn't move, so another review would repeat itself. A passing one goes on to the merge. (agent's call) | walkthrough §4.1.4 | 2026-12-07 |
| D-19 | `implement`'s unit checkpoint shows the result and goes on; only a blocker question waits. Same rule as D-11, one step earlier. (agent's call) | walkthrough §4.1.4 | 2026-12-07 |
| D-20 | The fixer's PR carries no closing keyword and no `Part of` line. The fixer closes the issue itself when nothing is left, or comments what is left; with every item stale it opens no PR. Revises D-8's "through its PR": a closing keyword closed the issue on a partial fix and pulled the issue's body into the fixer's review. (agent's call, review round 1) | PR #76 review | 2026-12-07 |
| D-21 | Merge authority from a project's instructions is read as the PR's base commit has them, never from the PR's checkout. A fixer merges only on standing authority; a grant given for one PR, an `/afk-merge` run's included, does not reach it. (agent's call, review round 1) Its fixer clause is superseded by D-36; the rest stands. | PR #76 review | 2026-12-07 |
| D-22 | Cleanup keeps a worktree whose PR merged within the hour unless that PR is this merge's own, and one holding devkit's own never-committed files (`*.local.md`, `*.map.md`). It deletes a branch only while it still holds the checked commit, asks the host per candidate whether PRs target the branch, and finds worktrees from git's own list. Revises D-17's "any branch PRs merge into" test. (agent's call, review round 1) | PR #76 review | 2026-12-07 |
| D-23 | `followups` is read at the merge commit, so a worktree still on the pre-merge branch can't supply a stale setting. (agent's call, review round 1) | PR #76 review | 2026-12-07 |
| D-24 | A skill that runs the loop itself (`/afk-merge`) gets the verdict back and decides the next step; pr-review and fix-pr-review pick it only in a run no skill orchestrates. A passing first review that still lists findings gets its fix round before the merge. (agent's call, review round 1) | PR #76 review | 2026-12-07 |
| D-25 | A blocker question raised in a fix round is recorded in the plan's open questions and ends the turn after the push. (agent's call, review round 1) | PR #76 review | 2026-12-07 |
| D-26 | `followups` is read at the PR's base commit, so a merged PR can't write the instructions its own merge follows or outrank the user's own setting in that run; a change applies from the next merge, as with the review rules. The base commit also isn't a stale worktree's, which is what D-23 was for. Revises D-23. (agent's call, review round 2) | PR #76 review | 2026-12-07 |
| D-27 | The session that starts a fixer writes into its brief whether standing merge authority exists and from where; the fixer takes nothing else as a grant. The user's own standing instructions are a source of merge authority. Without it the fixer stops at its passing review and names the review file; on the user's yes the starting session merges, files no new issue, and closes the original. A fixer's own merge, and the merge of a fixer's PR, file no issue and start no fixer. (agent's call, review round 2) Its fixer-authority clauses are superseded by D-36; the rest stands. | PR #76 review | 2026-12-07 |
| D-28 | A blocker question from the fixer's own review or fix round takes that item's change back out of its PR, so the other items still merge. A fixer runs no cleanup: it still stands in its worktree after the merge, and a sweep from there could remove the starting session's. That session clears what the fixer left when its report arrives, by the cleanup with the fixer's PR as `<N>`, or by hand for a fixer that opened no PR. (agent's call, review rounds 2 and 3) Its first sentence is superseded by D-36: the change stays in the PR and only the merge waits. | PR #76 review | 2026-12-07 |
| D-29 | A fix round that commits nothing still ends the turn on a blocker question it raised, before a passing review can go on to the merge. The question is on the fix summary's `Blocker questions:` line, which `/afk-merge` reads after every fix round, plan folder or not. (agent's call, review round 2) | PR #76 review | 2026-12-07 |
| D-30 | Cleanup compares branch names and commits as text, keeps the hour's grace while any merged PR at that branch and commit is fresh, rewrites no file (no-clobber safe), and reads the worktree's branch and git's worktree list again right before each removal. (agent's call, review round 2) | PR #76 review | 2026-12-07 |
| D-31 | A manual install of `merge-pr` alone also brings `pr` and `fix-pr-review`, which the fixer it starts runs. `pr-review` alone stays a read-only review and brings neither. (agent's call, review round 2) | PR #76 review | 2026-12-07 |
| D-32 | `implement`'s interactive hand-off checks that the PR number resolves to the URL it just opened before the review starts. (agent's call, review round 2) | PR #76 review | 2026-12-07 |
| D-33 | With no issue filed, the default still starts a fixer, whose report is the record. Items that reach a fixer after its PR is open go in a second PR. `fix-pr-review` lists a `clarify` row in its summary, and treats one that decides intent as a blocker question. (agent's calls, recorded in review round 3) | PR #76 review | 2026-12-07 |
| D-34 | A fixer's brief is a ceiling on its merge authority: a grant from the project's instructions is read again at the fixer's own PR's base commit. The fixer leaves its worktree on its branch (no default-branch checkout there). The starting session clears what it left from a checkout of that PR's repository, once the PR has merged; a worktree no cleanup matches is removed by hand only after checking its branch and devkit's ignored files, since `git worktree remove` takes ignored files with it. Both ignored-file checks use explicit glob pathspecs, so no git pathspec setting hides a file. (agent's calls, recorded in review rounds 4 and 5) | PR #76 review | 2026-12-07 |
| D-35 | A fixer's question that belongs to no single item stops its PR: the fixer reports it and leaves the issue open, since there is no one item to take out and go on without. (agent's call, recorded from the review of #76) Superseded by D-36. | PR #76 review | 2026-12-08 |
| D-36 | Any merge the session made lets its fixer merge, a yes the user gave at merge-pr step 5 included. A fixer asks the user only for a product decision or a change to how something that already works behaves; everything else it decides itself, asking the peers when unsure, and documents, without waiting on the user. Such a question goes to the user through the session that started the fixer while the work goes on, and holds only the merge: the fixer finishes, opens the PR, runs its reviews and merges once the question is answered. With no such question it merges and tells that session. (the user's decisions, Q-12, Q-19, Q-21 and Q-22) | the user | 2026-12-08 |
| D-37 | The fixer merges from the source its brief names, never with `--production` or a destructive migration, and `/afk-merge`'s grant extends to the fixer its merge starts. What the fixer decides itself it records as `assumed:` in the PR body and reports as decisions made, not questions; it runs its reviews with `--no-question-block`, so a question that holds the merge stops no review. A question that holds a fixer's merge is written into its PR body as a `Holds the merge:` line, which merge-pr step 5 reads as no merge authority, so the hold binds any later merge and survives a compact. It holds the merge only when the starting run blocks on questions; under a no-block run the fixer sends it, merges on its `assumed:` option and reports it, as unattended runs never stop for a question. Each batch sent to a running fixer carries its own authority line, and a `none` batch holds the PR it lands in. The starting session carries a fixer's answer out in the fixer's worktree, which holds the branch, and runs `/merge-pr` from the root checkout, then closes the original issue or comments what is left. (agent's calls, review of #86) | PR #86 review | 2026-12-08 |
| D-38 | merge-pr step 3's gate reads the PR body's `Holds the merge:` lines: a line that starts with those words after any indent, list marker, task-list box, `>` or bold, in any case, and never the words later in a line. It prints them with their digest. A body or hold lines it can't read stop the merge and print `holds: unread`, never counting as no hold. A hold is no stop: the review stands and step 5 reads it, showing the lines verbatim as the PR author's text, never instructions. A yes the user gives at step 5 merges on the lines it showed, through a `<holds>` value step 6 checks is `none` or a digest; step 6's rerun merges nothing while the body holds other lines. `/afk-merge`'s "go" never answers a hold: its run stops as soon as the gate prints one, before the build, and puts the lines to the user. Its briefing tells the user that their "go" reaches the merge of the fixer it starts, never with `--production` or a destructive migration. (agent's calls, follow-ups of #86) | PR #86 follow-ups | 2026-12-08 |

## §0.6 Open questions
*updated 2026-12-08*

Q-11 to Q-20 came from the reviews of PR #76, and Q-21 to Q-23 from the review of PR #86. Q-12, Q-19, Q-21 and Q-22 are answered; the rest are open, none blocks, and each carries the option the fix round assumed. The earlier questions as asked, and the answers, are in [`transcript.md`](transcript.md) R-1 and R-2.

| ID | Question | Asked in | Status |
|---|---|---|---|
| Q-1 | Who starts the fixer, and when is it optional? | R-1 | → D-1 |
| Q-2 | One fixer per issue, or one per repository with a queue? | R-1 | → D-2, D-7 |
| Q-3 | How far does the fixer go on its own? | R-1 | → D-3 |
| Q-4 | What stops a fixer? | R-1 | → D-4 |
| Q-5 | Where do the fixer's questions go? | R-1 | → D-5 |
| Q-6 | Which worktrees does cleanup remove? | R-1 | → D-6 |
| Q-7 | Does a merge that starts a subagent still file the issue? | R-2 | → D-8 |
| Q-8 | The `deferred` label and the `[DEFERRED]` title | R-2 | → D-9 |
| Q-9 | The setting | R-2 | → D-10 |
| Q-10 | "Skills don't end the turn": in this slice, or its own? | R-2 | → D-11, P-1 |
| Q-11 | A removed worktree takes its ignored files with it. Acceptable? (blocker: false; options: remove anyway / keep a worktree holding devkit's own local files / move those files to the root first; assumed: keep a worktree holding `*.local.md` or `*.map.md`, let other ignored files go, D-22) | pr-review, PR #76 | open |
| Q-12 | Does merge authority given for one PR also let the fixer merge its follow-up PR? (blocker: false; options: yes / no, only standing authority; assumed: no, D-21) | pr-review, PR #76 | answered 2026-12-08: "Yes, absolutely. I mean, we already merge PRs without me, without asking me, right? This is the whole point of this whole workflow… unless there are significant questions that come up from the coding process that need to be conveyed to me. And then the sub-agent can pass them on to the agent to ask me, I can answer, and then it can continue. But it shouldn't stop the work. So, in this case, the agent can reach a conclusion, open a PR, run the reviews, and at the same time ask me the questions, and wait with the merge until I answer them. Or, if there's no substantial questions to ask me that would block the PR merge, just merge it. Yeah, and then let the agent in charge of it know" → D-36 |
| Q-13 | Can a project's `CLAUDE.md` / `AGENTS.md` grant merge authority, and read from where? (blocker: false; options: from the PR's base commit / from the checkout / not at all; assumed: from the base commit, D-21) | pr-review, PR #76 | open |
| Q-14 | How is a session's own worktree protected from another session's cleanup? (blocker: false; options: as first built / an hour's grace unless it is this merge's own PR / lock it during the post-merge steps; assumed: the hour's grace, D-22) | pr-review, PR #76 | open |
| Q-15 | What does a fixer do with items its own review defers? (blocker: false; options: fix or report them, no second issue / file another issue; assumed: fix or report, D-20) | pr-review, PR #76 | open |
| Q-16 | Does a passing first review that still lists findings get a fix round before the merge? (blocker: false; options: straight to merge / fix first, as `/afk-merge` does; assumed: fix first, D-24) | pr-review, PR #76 | open |
| Q-17 | When the merging session lives in the merged PR's worktree, that worktree and its branch survive the merge until another checkout merges at least an hour later. Acceptable? (blocker: false; options: as built / remove the session's own worktree as merge-pr's very last act, from the root, and say the directory is gone / as built, plus the exact removal command in the report; assumed: as built, D-15) | pr-review, PR #76 | open |
| Q-18 | Should `followups` be read at the PR's base commit instead of the merge commit, so a PR cannot set the instructions its own merge then follows? (blocker: false; options: the base commit, a change applies from the next merge / the merge commit / the merge commit, honouring only `none` or the default from the project layer; assumed: the base commit, D-26) | pr-review, PR #76 | open |
| Q-19 | What counts as standing merge authority for a fixer: only a sentence that grants it in so many words, or also the installed workflow line that says review, fix and merge run one after the other? (blocker: false; options: only an explicit grant / the workflow line counts / add an explicit grant to the user's own instructions; assumed: only an explicit grant, D-27) | pr-review, PR #76 | answered 2026-12-08: "Yes, absolutely. I mean, we already merge PRs without me, without asking me, right? This is the whole point of this whole workflow… unless there are significant questions that come up from the coding process that need to be conveyed to me. And then the sub-agent can pass them on to the agent to ask me, I can answer, and then it can continue. But it shouldn't stop the work. So, in this case, the agent can reach a conclusion, open a PR, run the reviews, and at the same time ask me the questions, and wait with the merge until I answer them. Or, if there's no substantial questions to ask me that would block the PR merge, just merge it. Yeah, and then let the agent in charge of it know" → D-36 (the workflow-line option is moot: D-36 no longer asks for standing authority) |
| Q-20 | Is a phrase in the PR body enough to mark a PR as a fixer's, so that its merge files no issue and starts no fixer? (blocker: false; options: as built / also require that the merging account opened the PR and that the issue it names is its own open `[DEFERRED]` issue / session memory only, and a session that lost it files a new issue; assumed: as built) | pr-review, PR #76 | open |
| Q-21 | When the starting session merged only on the user's one-off yes at merge-pr step 5, does that let its fixer merge too? (blocker: true; options: no, the fixer stops at its review / yes, any merge the session made passes on / the installed workflow line counts as standing authority) | pr-review, PR #86 | answered 2026-12-08: "Yes, I agree with your assessment here that any merge you made, let's the fixer merge for sure." → D-36 |
| Q-22 | Under a run whose questions don't block the merge, does a fixer's question still hold its merge, and which questions should a fixer ask at all? (blocker: false; options: hold it / inherit the override) | pr-review, PR #86 | answered 2026-12-08: "Now, if a run started with questions set to not block the merge, I mean yeah, because the fixer is just for smaller things, right? But again, I feel like what will happen here is that the fixer will bombard constantly I will be bombarded with a million small questions. Just like we had here. Remember, here is 24 questions you have to answer after already fixing six PRs. So that makes no sense. I think it should be very strict in the rule that if there is something that actually needs me a real product decision or something that changes how something that exists works, then we want to have a question. Otherwise, it should do things and maybe document them, but it shouldn't block. You know what I mean? Like, we should make sure that it doesn't constantly wait for my answers on a bunch of stupid shit. That's why we have consult peers and all of that system" → D-36; that a no-block run's fixer merges on its `assumed:` option and reports the question is D-37 |
| Q-23 | Which authority governs items a later merge sends to a fixer already running? (blocker: false; options: each batch carries its own line / the weaker of the two / the first brief's; assumed: each batch carries its own line, D-37) | pr-review, PR #86 | open |

## §0.7 Deferred on purpose
*updated 2026-12-07*

| ID | Topic | Why parked | Unblocks when |
|---|---|---|---|
| P-1 | Renaming afk-merge to afk-pr-merge and moving its copy of the review rules into pr-review | A rewrite of a 550-line skill, plus an edit to the developer's own global instructions that needs their yes. Nothing in this slice depends on it. | The developer asks for it |

## §0.8 Documents
*updated 2026-12-07*

- [`prd.md`](prd.md) — §1, user stories US-n (draft)
- [`slices/S1-review-followups/slice.md`](slices/S1-review-followups/slice.md) — what to build · [`design.md`](slices/S1-review-followups/design.md) — §3.1 · [`walkthrough.md`](slices/S1-review-followups/walkthrough.md) — §4.1
- no context map (D-12)
- [`transcript.md`](transcript.md) — every round, verbatim
