> **Archived 2026-12-09** — history, not current. Current: [`skills/merge-pr/followups.md`](../../../../skills/merge-pr/followups.md), [`skills/merge-pr/SKILL.md`](../../../../skills/merge-pr/SKILL.md). Still open: https://github.com/Levezze/devkit/issues/89

# Review follow-ups and merged-worktree cleanup — Transcript

Append-only and verbatim. Each round is written the moment the user answers; it is never rebuilt from memory. Format: devkit's `share/planner/rounds.md`.

> 2026-12-07 17:30 opened from the user's 2026-12-07 message: "1. … Shouldn't you be providing me a linked file that I can look at? … 2. … start a subagent that continues to work on followups while the main session moves forward. … If we're implementing this as skills, why not apply it here already? 3. clean up then. This should also be a part of this work - merged finished worktrees should always be cleaned up, why keep them at all?"
> 2026-12-07 17:30 wrote README.md (draft card, Q-1 to Q-6) and prd.md §1.1–§1.5 (draft)

## R-1 · 2026-12-07 17:59 · plan-implementation · opening (scale and intent)

### Asked
Sent as README §0.6, with the chat line: "Answer Q-1 to Q-6 by id ("your call" takes my recommendation) and approve or edit the plan summary in §0.2." The questions as they stood:

### Q-1 — Who starts the fixer, and when is it optional?

Today afk-merge says "When the harness can run a background agent, you may start one" (`skills/afk-merge/SKILL.md:459`), and merge-pr only files the issue (`skills/merge-pr/SKILL.md:181`). So interactive merges never start one, and afk runs mostly don't.

Options: (a) merge-pr always starts one after filing the issue, interactive or afk, whenever the harness can run a background agent; (b) only afk-merge, made mandatory; (c) merge-pr asks first.

➡️ (a). merge-pr is the one place every merge passes through. Without a background agent (a plain terminal), it reports the issue and says no fixer could start.

### Q-2 — One fixer per issue, or one per repository with a queue?

(a) One fixer per "Follow-ups from #N" issue, in its own worktree, one PR, then done. (b) One long-lived fixer per repository: merge-pr hands each new issue to it if it is running, else starts it.

➡️ (b). Several fixers each touching pr-review's SKILL.md would conflict with each other. One fixer working a queue in order lands one PR at a time. Today's hand-started fixer is already this shape. The catch: a skill can't reliably find a running agent from a later session, so "is one running?" is answered from a small state file in the git common dir, like the review-sessions ledger, and a stale entry is treated as not running.

### Q-3 — How far does the fixer go on its own?

(a) The whole loop: implement → pr-review → fix-pr-review → merge-pr, merging on a PASS. (b) Up to a passing review, then it stops and the main session or you merge.

➡️ (a) where the repository already grants merge authority (devkit does), (b) everywhere else. The fixer never gets more authority than the session that started it.

### Q-4 — What stops a fixer?

Your 2026-12-04 words: the spawning agent "is responsible for the sub-agent making sense", and stops it "if later PRs change those files".

Options: (a) the fixer rebases on the latest main before each item and drops an item whose code is gone or rewritten, saying so in its PR; (b) also, the main session cancels the fixer when its own next PR touches a file in the fixer's queue.

➡️ (a) only. (b) needs the main session to track the fixer's files across sessions and compactions, which a skill can't hold reliably. (a) gets the same result at the fixer's end: it adapts to whatever main now says.

### Q-5 — Where do the fixer's questions go?

➡️ A blocker (your intent is unclear) stops that item. The question goes into the follow-up issue as a comment and into the fixer's final report, and the fixer moves on to the next item. Any other question: the fixer takes the most reversible option and records it as `assumed:` in its PR body. The main session surfaces the blockers to you, linking the issue, the next time it reports.

### Q-6 — Which worktrees does cleanup remove?

(a) Only the merged PR's own worktree and local branch, at the end of merge-pr. (b) Also sweep every other worktree that is clean and whose branch's PR has merged, as today's manual cleanup did.

➡️ (a) plus (b). (a) covers every merge from now on. (b) catches what an interrupted merge or another harness left behind. A dirty worktree, or one whose branch has no merged PR, is always left alone and reported, since it may be someone's live work.

### Answered
1. OK, about "Today afk-merge says "When the harness can run a background agent, you may start one" (`skills/afk-merge/SKILL.md:459`), and merge-pr only files the issue (`skills/merge-pr/SKILL.md:181`). So interactive merges never start one, and afk runs mostly don't." -> 
   1. Q1 - here's the thing - I feel like maybe `/afk-merge` is causing problems. This skill should just allow the agents to run the whole merging process end to end in full afk mode, but I don't think it should interfere with anything else. It's just permissions - for the agent to not "end the turn" after openign a PR or reviewing. Likewise - the skills shouldn't order an agent to end a turn unless there's a very good explicit reason - for example, an unavoidable HITL needed to continue.
   2. Q2 - That's actually a good point. We might find out that some fix is no longer necessary after a bunch of things were implemented after the original issue was deferred. Question is - what runs that fixer? It needs to write code and merge PRs, right? It needs proper context, it needs permissions, etc. With CBC that's actually a cool feature that can be CBC-specific, another long-running agent with its own session and updates to the hierarchy and dashboard - but how do we make sure it's consistent in our skills? Again, this is the devkit, we're not running infrastructure here. I think the skill should have a setting here - if nothing is configured, it runs the subagent immediately - if there is infrastructure for a long-running agent configured, it creates an issue. Thing is - we have a ton of issues in gh, because the whole PRD flow creates issues in gh. So how do we make sure these issues are tagged accordingly? Maybe a `deferred` tag and a `[DEFERRED] ...` title? Thoughts?
   3. Q3 - yes, the whole loop
   4. Q4 - yep, I mentioned that already, so (a)
   5. Q5 - again - this is why it makes no sense to plan this as an infrastructure "fixer" in this fucking `devkit`, this keeps happening. Don't get me wrong, I'm glad you brought it up because now we can plan this in CBC - but you should already understand the clear distinction - CBC is my agent orchestration framework, `devkit` is just my simple installer + md skills. That's it man. It sets up a computer to be ready to work, it doesn't create real infrastructure and isn't tied to a specific repo, project, or even person. About updates and questions? As I said - cbc will have its own updates big feature with a dashboard and all, in the skill? The session that continues running with a subagent will get it from its own subagent, what is the issue?
   6. Q6 - yep a+b
2. Good, let's see that it does it properly.
3. Good.

### Result
Q-1 → D-1 · Q-2 → D-2, D-7 (the queue and state file are dropped), and opens Q-7, Q-8, Q-9 · Q-3 → D-3 · Q-4 → D-4 · Q-5 → D-5 · Q-6 → D-6 · Q-1's second half opens Q-10 · the card in §0.2 is not approved yet

> 2026-12-07 17:59 revised README §0.1, §0.5, §0.6 and prd.md §1.2–§1.5 from R-1

## R-2 · 2026-12-07 18:09 · plan-implementation · opening (intent)

### Asked
Sent as README §0.6, with the chat line: "The plan summary in §0.2 also still needs your approval. Answer by id; "your call" takes my recommendation." The questions as they stood:

### Q-7 — Does a merge that starts a subagent still file the issue?

You said: nothing configured → the subagent runs at once; long-running infrastructure configured → an issue. That leaves the first case open.

Options: (a) always file the issue, then start the subagent, whose PR closes it; (b) file nothing up front, and file one issue only for what the subagent hands back unfinished, or when no subagent could start.

➡️ (a). A subagent lives only as long as its session. If you close the thread or the session dies mid-fix, (b) loses the items: the review file is in `/tmp`. With (a) the issue is the record, and it closes itself when the fix merges, so a working fixer leaves no pile. The cost is one short-lived issue per merge that deferred something; Q-8's label keeps those out of your PRD view.

### Q-8 — The `deferred` label and the `[DEFERRED]` title

What is there today: no follow-up issue has a label, and their titles took five shapes before #68 settled on `Follow-ups from #<N>` (#46, #52, #53, #54, #57 all differ).

➡️ Both, as you suggest. Title: `[DEFERRED] Follow-ups from #<N>`. A title works on every tracker and needs no permission. Label: `deferred`, wherever the tracker has labels and the agent may set one (merge-pr creates it on first use; if it can't, the title alone marks the issue). The label is what filters: `gh issue list --label deferred` shows only these, and `-label:deferred` hides them from the PRD and slice issues. An outsider can copy the title on a public repo but can't set the label, so the label also tells the agent the issue is one of its own. The open issues with the old titles stay as they are: the fixer started on 2026-12-07 is closing them.

### Q-9 — The setting

devkit already has a per-machine and per-project settings file that skills read one section at a time (`~/.config/devkit/workflow.md`, read with `devkit-config <section>`; `review-peers` is one such section). A new section, `followups`, fits that:

- nothing configured → file the issue, start a subagent on it now (D-2);
- instructions → they replace the default, in your own words: for example "file the issue and stop; a long-running agent picks up the `deferred` label";
- `none` → file the issue and start nothing.

➡️ As above, and readable from a project's committed settings as well as the machine's, since "this repo has a fixer bot" is a team fact and holds nothing private. The one code change is adding the section name to `bin/devkit-config.mjs:35`.

### Q-10 — "Skills don't end the turn": in this slice, or its own?

Your R-1 words: "the skills shouldn't order an agent to end a turn unless there's a very good explicit reason - for example, an unavoidable HITL needed to continue", and afk-merge is "just permissions".

That reaches further than follow-ups: pr-review's "stop and wait" after its findings, merge-pr's step-5 confirmation, fix-pr-review's pushback gate, and afk-merge's own copy of the review rules. On 2026-12-06 you already decided to rename and slim afk-merge as its own plan.

➡️ Its own plan, together with that afk-merge slimming. This slice takes only the piece it touches: the follow-ups paragraph leaves afk-merge and merge-pr owns it (D-1). Folding the rest in would turn one small PR into a rewrite of four skills' stop rules.

### Answered
7. yes, the subagent is responsible for updating it when it's finished (to close to issue or update with the status) and then reports to the spawning agent
8. good
9. good
10. I mean, sure, but you don't feel like we're in an endless loop here? a lot of these things are directly related - do we really want to keep breaking them down into separate processes? This will keep going for days if we do. Let's start moving forward.

### Result
Q-7 → D-8 · Q-8 → D-9 · Q-9 → D-10 · Q-10 → D-11 (folded into this slice), P-1 · "Let's start moving forward" → D-12 (the card stands; no map pause, no further rounds: the remaining choices are the agent's calls, D-13 to D-16)

> 2026-12-07 18:09 no context map written and no pause held (D-12); design.md links the code it changes
> 2026-12-07 18:09 wrote slices/S1-review-followups/slice.md, design.md, walkthrough.md; revised README §0.1–§0.3, §0.5–§0.8 and prd.md §1.3–§1.5
