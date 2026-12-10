> **Archived 2026-12-09** — history, not current. Current: [`ADR 0003`](../../../adr/0003-finished-plans-are-archived.md), [`share/planner/plan-folder.md`](../../../../share/planner/plan-folder.md), [`skills/documentation-pass/SKILL.md`](../../../../skills/documentation-pass/SKILL.md), [`skills/merge-pr/SKILL.md`](../../../../skills/merge-pr/SKILL.md), [`README.md`](../../../../README.md). Still open: https://github.com/Levezze/devkit/issues/93

# Document lifecycle — Transcript

Append-only and verbatim. Each round is written the moment the user answers; it is never rebuilt from memory. Format: devkit's `share/planner/rounds.md`.

Context before R-1, on 2026-12-08: the user asked whether discussion docs should be committed, and proposed that a discussion end by being summarized into an ADR; the agent proposed routing outcomes to ADRs, the plan's decision log, the glossary or nowhere, and deleting the doc. The user agreed, asked how a plan's decision log is kept from being mistaken for an ADR, and asked for a marker about the planning phase, not the implementation.

<!-- first round below -->

## R-1 · 2026-12-08 · plan-implementation · opening (card and intent)

### Asked
Before the start card, two things I found that change the shape:
- **Plans already have an end state.** README §0.1 has a `Step:` field that becomes `complete` when every slice is done or dropped (`share/planner/resume.md`, step 6). The new marker and banner can hook onto that moment instead of adding another.
- **Sentence (4) has a natural home.** `claude/devkit-workflow.md` is the devkit section the installer writes into each agent's global instructions, so a sentence there reaches every agent in every repo with no per-repo edits.

```
PLAN  close-out                                feature · size M (guess)
─────────────────────────────────────────────────────────────────────────────
Route      plan-implementation
Due        none
Repos      devkit                                 (from: request)
Exists     plan end state (§0.1 Step: complete, set by resume); no closing
           step in discussion-doc; ADR format in domain-modeling

Docs       docs/plans/close-out/   (detected: docs/plans/ in this repo)
           · alt: follow-up slice S2 in docs/plans/discussion-docs
Tracking   none
Publish    plan folder only
Review     deep: none · standard: all (instruction files) · light: none
           security floor on every tier
Walk       deep units
Estimates  off

Ends when  design (+ walkthrough) written → PRD delta → views updated
```

My answers to the size questions, unless you object: it's a feature, it touches only devkit, it has no due date, and it fits in one slice.

---

❓ **Q-5 — When does planning close?** (a) when every slice is done or dropped, the moment that already exists; (b) when every slice is designed, while building continues; (c) both, as two separate markers.

➡️ (a), shown as `Planning: closed YYYY-MM-DD` under `Updated:`. Until then the plan is still being edited (redesigns, new slices), so planning isn't really over. Adding a slice later sets it back to `Planning: open` and removes the banner.

❓ **Q-6 — Where does the "ADRs stand, plans are history" sentence go?** The devkit section the installer writes into each agent's global instructions (`claude/devkit-workflow.md`), or each repo's `AGENTS.md`.

➡️ The installed section: it reaches every repo and every agent with no per-repo setup.

❓ **Q-7 — What happens to a discussion doc that lives inside a plan folder** (for example `<plan>/discussion/…`)?

➡️ It's a plan document: it stays committed and closes with the plan under its banner. Only a standalone discussion doc (`docs/discussions/…`) is sorted and deleted at close.

❓ **Q-8 — Who decides which plan decisions become ADRs at close?**

➡️ The agent, using domain-modeling's three-part test, and it lists the ADRs it wrote as decisions made. Under your question rule this isn't a product decision.

❓ **Q-9 — Should this PR also close devkit's own plans that are already complete** (discussion-docs, review-loop, and the others)?

➡️ Yes. It's a few lines each, and those are the plans agents here read first.

Already settled: a standalone discussion doc is deleted at close, not committed with a banner (you agreed earlier). Approve the card, or edit any line, and answer or object to Q-5–Q-9. Then I'll write the plan folder and the micro map.

### Answered
Q5 - Good question. I'd say that if that's the case - then we want to tie the `discussion-doc` to the `documentation-pass` at the end of the `implementation`. It makes sense, be cause this discussion document survives compaction, crashes, agent switches, etc. It shows the decision making process, why, what, where, and the implementation tells the story of the execution. The only thing that worries me about these being tied together with (a) is that implementation often finds things that work or don't, and changes are made on the fly. This makes the discussion doc...

Wait. I just realized - I was talking about `discussion-doc`, not about the plan. I guess the name creates confusion and this generally makes this whole thing fragile and hard to follow.

Maybe we should call it `plan-document`? And then each of the `plan-*` skills use it to write the plan docs that way, and the skill can also be invoked on its own, to just create a document from a conversation, at which point the agent can suggest to user to integrate it in the `plan-*` process, the user can agree or just say "no, just create the document for me to look at what we're discussing. Or, we keep it as `discussion-doc`, but the `plan-*` skills know to just use its formatting, not that actual doc to live alongside the actual plan documents. Because that creates 3 concurrent docs to maintain (discussion, plan, final docs). If the plan maintains only its own temporary plan docs that then close-out into an ADR/decisions - how does that interact with the actual `documentation-pass` at the end of the implementation? The agent doing it should probably be a new subagent that goes over the implementation vs the plan doc and understands what happened and why. No? This seems like this whole flow can create a lot of confusion, come up a lot in `grep`s during implementation with stale information, and confuse new agents looking at the code.

Thoughts?

Q6 - sure, but it should also clearly state that in the skill itself.

Q7 - So yeah, this is my answer to Q5, this must be solved and laid out cleanly to work.

Q8 - The agent decides with a `reason` and presents it to the user, unless explicitly told to work full afk

Q9 - yes

/consult-peers

### Result
Q-6 → D-8 · Q-8 → D-6 · Q-5 and Q-7 reopened as the lifecycle question, put to the peers · Q-9 yes (later reframed as Q-10)

> 2026-12-09 consulted codex and agy (resumed sessions) on naming, close-out and staleness; advisor consulted too, not independent

## R-2 · 2026-12-09 · plan-implementation · opening (while the peers ran)

### Asked
(no question: the user added a note while the peers were out)

### Answered
By the way, about consult-peers - claude using its own `/advisor` can absolutely also be an option for it.

### Result
→ P-1

## R-3 · 2026-12-09 · plan-implementation · opening (consult answer)

### Asked
Both peers answered. In short: keep the name `discussion-doc`, keep only one living document per piece of work, and give the close-out to `documentation-pass`. Two of my own proposals don't survive.

**Agree** (codex, agy; advisor raised the same points, but it read my whole chat, so its view isn't independent)
- **Don't rename to `plan-document`.** Standalone docs aren't always plans (this session's open-items doc, a bug investigation), and the new name would make "write this up for me" sound like "start a plan".
- **Planners already only borrow the format.** Inside a plan, the plan files themselves are the discussion; there's no separate discussion tree. A standalone doc that turns into a plan gets folded in, and the original is linked and frozen. That gives one living document per piece of work, then the standing docs.
- **`documentation-pass` owns the close-out, not `discussion-doc`.** A fresh subagent runs it once, when the plan completes. It gets the plan's decisions, the merged PRs' *Assumptions & Deviations* sections, and the current code. It proposes ADRs, glossary terms and guide edits, each with a reason, and you approve them unless the run is fully afk. Your Q-8 answer fits.
- **The two ADR rules have to become one first.** I checked: `domain-modeling` uses `docs/adr/` and the strict three-part bar. `documentation-pass` looks in `docs/architecture/adr/` or `docs/adrs/`, and its subagent uses a looser bar and a six-section template. Everything should follow `domain-modeling`'s rule.
- **Drop my `Planning: closed` line.** It duplicates the existing `Step: complete` and gives two fields that can disagree. I'm changing my position because of that, which I'd found myself and then underweighted.
- **A banner on the README doesn't fix grep.** A search lands in `design.md` or `transcript.md` and never opens the README.

**Disagree**
- **Where closed plans go.**
  - codex: keep them where they are, so links from issues, trackers, `Up:` lines and ADRs keep working. Each plan file gets a header link to its README, and one rule (below) goes in the workflow section *and* in the skills, as your Q-6 answer asked.
  - agy: delete them at close, or move them to `docs/plans/_archive/` and hide them from default search with `.ignore`, because the file path is the only thing every grep hit shows.
  - My lean is codex's: moving breaks links into the plan from outside the repo. This one is yours to decide (below).
- **Plan docs during the build.**
  - codex: when an approved choice changes, edit the design section.
  - agy: keep the design as the contract signed before the build; small deviations go in the PR body and get reconciled at close.
  - `/implement` already works both ways: a change to a story or a decision becomes a blocker question, then a D, and smaller deviations go to the PR body. That's enough as it is.

**Unique**
- **agy:** even under full afk, ADRs land through a reviewed PR, never written straight to `main`.
- **codex:** a standalone discussion doc that was itself the thing you asked for is finished as it is, so the automatic delete at close goes away.
- **codex's rule**, for the workflow section and the skills: "For current behavior, start with code, tests, and maintained docs. Before acting on a plan search result, check its README §0.1, the slice status in §0.3, and the decision in §0.5. A completed plan records what was intended and why."

**Questions for you** (from agy)
1. Once close-out has pulled out the ADRs and updated the standing docs, do you want closed plan folders kept in `docs/plans/`, deleted at close (git history keeps them), or moved to `docs/plans/_archive/` and hidden from default search?
2. Should standalone `discussion-doc` files stay local (gitignored) by default, unless they get folded into a plan or an ADR?

This is now several slices: `documentation-pass` owning the close-out, one ADR rule for all skills, the reading rule, a header in each plan document, and folding a standalone doc into a plan. Once you answer, I'll write a new start card for `/plan-feature`.

The peer sessions are recorded in `[redacted]/sessions.json`.

### Answered
- **Where closed plans go.** - if we take codex's idea - won't it create confusion when agents `grep` or etc. and find something about a feature, without reading the whole document to see that it was a discussion doc that was marked complete? Don't be a yes man - tell me what you genuinely think
- **Plan docs during the build** - "becomes a blocker question, then a D" please explain what that means.
- **agy:** even under full afk, ADRs land through a reviewed PR, never written straight to `main`. -> of course. Needless to say, everything is reviewed.

1. I personally lean to delete them from the repo (they're still in git history) - leaving them just creates a massively polluted & stale repo
2. yes. I'd go as far as to say that if they then turn into something real, they should follow the same pattern (committed, then when turning into real persistent documentation - deleted). Thoughts?

### Result
→ D-3, D-4, D-6, D-7, D-9 · Q-5 superseded · Q-7 → D-3, D-4

## R-4 · 2026-12-09 · plan-implementation · opening (re-card)

### Asked
**Codex's option.** You're right, and I'm changing my lean. A header link only helps an agent that opens the file and reads its top. An agent that greps, reads a hit and acts never sees it. The reading rule just asks every agent to behave well, and nothing enforces it. My reason for keeping plans was that deleting them breaks links into them. What changed my mind is the close-out we just agreed on: once it has pulled out the ADRs, glossary terms and guide edits, deleting the plan loses nothing worth keeping, and an agent that wants the history can find it in git.

Two costs come with deleting, and the close-out has to handle both:
- **Links into the plan break.** Before deleting, the close-out rewrites each one to a permalink at the closing commit: other plans' `Up:` lines, ADRs that cite a `D-n`, open issues.
- **A long plan still goes stale while it's open.** Deleting at completion doesn't help a plan that runs for months: the design docs of its finished slices go stale before it closes. For those plans the reading rule still matters. A per-slice close-out for very large plans could be a later slice.

**"Becomes a blocker question, then a D".** This describes what happens today, in `/implement` §3, when building shows the design can't be followed as written.
- **Small deviations:** a renamed function, a moved file, an extra test. The agent just does it and lists it in the PR's *Assumptions & Deviations*.
- **A change to a user story or a recorded decision:** for example, the design says the fixer stops at its review, and the build shows it must merge. The agent may not decide that alone. It raises a question marked `blocker: true` and stops for you (an afk run takes the most reversible option and records it as `assumed:`). Your answer becomes a new decision row, say D-40, in the plan's §0.5 with your words; the old row is marked superseded and `design.md` is updated.

So anything that changes intent goes back into the plan, and only details live in PR bodies. The close-out then reconciles both against the code.

**Your Q2 rule.** I agree, and it's simple: every working doc is temporary. A standalone discussion stays local. If it becomes a plan, the plan is committed while it's live, because worktrees and other agents need it on `main`, then sorted and deleted at close. One detail: "local" should use the mechanism context maps already use, a line in `.git/info/exclude`, so it works in every repo without devkit touching anyone's `.gitignore`. One limit of that: a local doc in the root checkout is invisible from a worktree unless the agent is given its absolute path.

That makes it several slices, so it's `/plan-feature`:

```
PLAN  doc-lifecycle                            feature · size L (guess)
─────────────────────────────────────────────────────────────────────────────
Route      plan-feature
Due        none
Repos      devkit                                 (from: request)
Exists     plan end state (§0.1 Step: complete); two conflicting ADR rules
           (domain-modeling vs documentation-pass); no close-out; maps
           already kept local through .git/info/exclude

Docs       docs/plans/doc-lifecycle/   (detected: docs/plans/ in this repo)
Tracking   none
Publish    plan folder only
Review     deep: none · standard: all (instruction files) · light: none
           security floor on every tier
Walk       deep + standard
Estimates  off

Ends when  PRD + slices + roadmap written → each slice designed by
           /plan-implementation
```

The slices I'd draft:
1. **One ADR rule.** `documentation-pass` and its subagent switch to `domain-modeling`'s bar, path and format.
2. **Close-out.** When a plan completes, a fresh subagent from `documentation-pass` proposes ADRs, glossary terms and guide edits, each with a reason, through a reviewed PR. Then it rewrites links to permalinks and deletes the plan folder.
3. **Discussion docs local by default,** folded into a plan when one starts.
4. **The reading rule,** in the installed workflow section and in the skills that read plans.

Your answers so far go into the plan as decisions. Approve the card or edit any line.

### Answered
- **A long plan still goes stale while it's open.** Deleting at completion doesn't help a plan that runs for months: the design docs of its finished slices go stale before it closes. For those plans the reading rule still matters. A per-slice close-out for very large plans could be a later slice.

Good point. I'd say that if implementation works that completes *doesn't complete a plan*, then it needs to update the plan with its relevant information so that the plan is always updated as different parts of it come to completion. It should be a part of the implement skill and also mentioned in the actual plan skills.

About slices, look - we are mostly making changes to markdown files, right? Do you really want to turn this into a multi-PR piece of work? This keeps coming up. Why?

### Result
→ D-2, D-5 · route back to one slice (D-1)

## R-5 · 2026-12-09 · plan-implementation · opening (card)

### Asked
**Keeping the plan current as parts finish:** agreed. When a slice's PR merges but the plan isn't complete, `/implement` updates the plan in that same PR:
- the slice's design doc is rewritten to match what was actually built, with the deviations from the PR's *Assumptions & Deviations* folded in;
- any decision that changed gets its new D-n row.

The plan then never lags behind the merged code, and the close-out at the end has little left to reconcile. Both planners will say so too.

**On slices: you're right, and I don't have a good defence.** I counted topics (the ADR rule, close-out, local discussion docs, the reading rule) as if each needed its own PR. For devkit, every PR costs a full review loop, often three rounds, so four PRs means four loops for one coherent change to markdown files. The ladder says to use `/plan-feature` when there are several slices *or the intent is foggy*. Your answers settled the intent, and one review can hold the whole diff. It keeps happening because I size by concerns rather than by diff and review load. That's now in memory so I stop doing it.

So it's one slice:

```
PLAN  doc-lifecycle                            feature · size M (guess)
─────────────────────────────────────────────────────────────────────────────
Route      plan-implementation
Due        none
Repos      devkit                                 (from: request)
Exists     plan end state (§0.1 Step: complete); two conflicting ADR rules
           (domain-modeling vs documentation-pass); no close-out; maps
           already kept local through .git/info/exclude

Docs       docs/plans/doc-lifecycle/   (detected: docs/plans/ in this repo)
Tracking   none
Publish    plan folder only
Review     deep: none · standard: all (instruction files) · light: none
           security floor on every tier
Walk       deep units
Estimates  off

Ends when  design (+ walkthrough) written → PRD delta → views updated
```

What the one PR would cover:
- **One ADR rule** for every skill: `domain-modeling`'s bar, path (`docs/adr/`) and format.
- **Discussion docs** stay local by default and are folded into a plan when one starts.
- **Keeping the plan current:** `/implement` brings it up to date when a slice finishes.
- **Close-out:** when the plan completes, a fresh subagent from `documentation-pass` proposes ADRs, glossary terms and guide edits, each with a reason, in a reviewed PR. Then it rewrites links into the plan as permalinks and deletes the plan folder.
- **The reading rule,** in the installed workflow section and in the skills that read plans.

Approve the card, and I'll write the plan folder with your answers recorded as decisions.

### Answered
go

### Result
card approved → D-1 · plan folder written

> 2026-12-09 wrote README.md, prd.md §1.1–§1.5, slices/S1-doc-lifecycle/slice.md
> 2026-12-09 wrote slices/S1-doc-lifecycle/S1.map.md (local)

## R-6 · 2026-12-09 · plan-implementation · opening (pause)

### Asked
I've written the plan folder in a new worktree on `feat/doc-lifecycle`, with your answers recorded as decisions D-1 to D-9. Before the code plan, read two things: the user stories, and the map of the code this touches.

```
MAP  doc-lifecycle · S1 micro                                    2026-12-09
─────────────────────────────────────────────────────────────────────────────
Read       [redacted]/docs/plans/doc-lifecycle/slices/S1-doc-lifecycle/S1.map.md
Covers     discussion-doc, implement §3–§5, merge-pr step 11, resume step 6,
           documentation-pass + scholar, domain-modeling ADR, workflow section
Gaps       nothing starts a close-out today; merge-pr step 11 already reads
           the roadmap row after a merge, so it's the natural trigger
Next       ask anything about the map · say "go" for the code plan
```

- **User stories:** [prd.md §1.3]([redacted]/docs/plans/doc-lifecycle/prd.md). There are six: a later agent's searches find only current docs; you get ADR proposals with reasons when a plan closes; an agent partway through a long plan finds finished slices' designs matching what was built; your discussion docs stay local; one ADR rule; and the reading rule.
- **Decisions:** [README §0.5]([redacted]/docs/plans/doc-lifecycle/README.md). The `advisor` idea for consult-peers is parked there as P-1.

❓ **Q-10 — Closing devkit's own finished plans** (discussion-docs, review-loop and the others): do it inside this PR, or as the new close-out's first real use after it merges?

➡️ After it merges, as its own PR. This PR's review then covers the rule, and that PR's review covers what gets deleted.

The detailed design questions are listed under the map's *Gaps*: what starts the close-out, what "as built" means for a design doc, links into a deleted plan, plans kept outside the repo. They come in the grill after the code plan.

### Answered
You always need to LINK the documents you wrote for me in the chat. Make sure this is an instruction in the `plan-*` skills.

### Result
→ D-10, US-7 · Q-10 open · pause continues (no go yet)

## R-7 · 2026-12-09 · plan-implementation · opening (pause)

### Asked
I've added it to this plan: decision D-10 and user story US-7. The planner skills, the shared planner files and `discussion-doc` will link every document they write or ask you to read, as a clickable link in the chat. A path inside the card's code block didn't count, which is how I missed it last time, so the card is now followed by its links.

Read these before the code plan:
- [S1.map.md]([redacted]/docs/plans/doc-lifecycle/slices/S1-doc-lifecycle/S1.map.md): the code this touches, and the open design gaps.
- [prd.md]([redacted]/docs/plans/doc-lifecycle/prd.md): the seven user stories in §1.3.
- [README.md]([redacted]/docs/plans/doc-lifecycle/README.md): decisions D-1 to D-10 in §0.5, with Q-10 still open.
- [transcript.md]([redacted]/docs/plans/doc-lifecycle/transcript.md): every round so far, word for word.

❓ **Q-10 — devkit's own finished plans:** close them in this PR, or as the close-out's first real use after it merges?

➡️ After it merges, as its own PR, so this PR's review covers the rule and that PR's review covers what gets deleted.

Ask anything about the map, or say "go" for the code plan.

### Answered
- **Who starts the close-out.** Nothing runs when a plan's last slice merges. merge-pr step 11 sees the roadmap row, so it can tell; resume step 6 sees it only when someone resumes. Q for the code plan. -> I mean, the agent that merged it sees it, no? Last one out locks the door, no?
- **What "as built" means for a design doc.** Edit the affected § in place (with a *revised from* marker), or add an *As built* note per unit? `/implement` knows the deviations only as PR-body lines. - I think that an *As built* note is smart
- **Links into a deleted plan.** In-repo links (other plans' `Up:`, ADRs citing a D-n, docs) can be rewritten to permalinks; published issues and tracker items outside the repo can't be edited from a PR -> first of all they CAN be edited, second - I know, hence the issue. I'd say that the cleanest solution is to have a single link and indexes, with the decision indexes staying intact after the planning phase is complete and deleted, and this section is literally copied to the final documentation. Another solution is to change direction - keep the planning files, but to add status, date closed, and link to the active most recent doc in every section, or in another similar way - this way we can stop beating around the bush, planning docs remain as audit trail history, and are very clearly marked as inactive or deprecated. I know this is a 180 from my previous decisions, but this seems to get more and more complicated and I feel like we're making a simple system very complex.

### Result
→ D-11, D-12 · deletion reopened

## R-8 · 2026-12-09 · plan-implementation · opening (pause)

### Asked
**1. Who starts the close-out.** Yes, the agent that merges the plan's last slice, in merge-pr step 11, which already reads that slice's roadmap row. Settled.

**2. As-built notes.** Agreed: an *As built* note per unit, written when the slice completes. Settled.

**3. The 180.** First, a correction: I was wrong that issues and tracker items can't be edited. `gh issue edit` does it. My real view is that you're right about the complexity, but its source isn't keeping versus deleting. It came from deleting: the permalink rewrites, the external links, extracting every decision before deleting, the special case for long plans. Keeping the plans makes all of that go away.

Markers alone still miss the grep case, though, even one per section. A search result shows the file path and the matching line, not the nearby status line. So I'd combine your option B with one cheap step:

- **Keep closed plans as history.** At close, `git mv docs/plans/<slug>` to `docs/plans/closed/<slug>`. Every search hit then carries `closed/` in its path, which an agent sees whether or not it opens the file. It's one command, and links inside the plan stay valid because they're relative.
- **Put one fixed line at the top of each plan file:** `Closed <date> — history, not current. Current: <links>`. That covers an agent that opens the file directly.
- **Update the links that pointed at the old path**, inside the repo and in the plan's issues and tracker items. That's a search over one known path.
- **Keep the decision IDs.** D-n stays where it is, so an ADR cites `closed/<slug> D-12` and the link resolves forever. Your idea of copying the decision table into the final docs isn't needed then: the table itself stays.
- **Keep the close-out small:** the merging agent proposes ADRs, each with a reason, for decisions that pass the bar, plus any guide edits. It extracts nothing else.

**What drops out:** deletion, permalinks, and any special handling for long plans. A long plan's finished slices are covered by their *As built* notes until the whole plan closes and moves.

**What stays:** discussion docs local by default, one ADR rule, the reading rule (now one line: "`docs/plans/closed/` is history"), as-built notes, and always linking documents.

This replaces the deletion half of D-4 and D-6. Do you want this shape? If yes, I'll record it as a new decision that supersedes those, update the PRD, and go to the code plan.

### Answered
> - **Keep closed plans as history.** At close, `git mv docs/plans/<slug>` to `docs/plans/closed/<slug>`. Every search hit then carries `closed/` in its path, which an agent sees whether or not it opens the file. It's one command, and links inside the plan stay valid because they're relative.

OK - this means that we maybe want to add a single short line in our agent md files that tells them that any `/plans/closed/*` is a historical plan file that shuold be validated and not taken as current fact, right? Oh never mind, you wrote that right after, but you said in the plan file - I agree, I'm just saying that when devkit installs the skill, it should probably also add this as a single line instruction too.

> - **Update the links that pointed at the old path**, inside the repo and in the plan's issues and tracker items. That's a search over one known path.

This part bothers me, because - what do we update it *to*? The real docs? The now-moved plan files (my preference)? It's kind of weird here, no? I think historical issues etc should point to the historical plan file, otherwise nothing will make sense once things moved forward. Agents that look at a historical file will know to look for actual updated and relevant ADRs and docs.

> - **Keep the decision IDs.** D-n stays where it is, so an ADR cites `closed/<slug> D-12` and the link resolves forever. Your idea of copying the decision table into the final docs isn't needed then: the table itself stays.

I disagree - because an agent going from an ADR to an old file - reads that whole old file, which bloats their context with potentially a lot of stale and possibly incorrect information. BUT - we can cite them in a way that gives an agent that looks at it enough information so that they don't need to go - i.e actually write something, don't just say "D-12" but give it some short description in the ADR.

>  - **Keep the close-out small:** the merging agent proposes ADRs, each with a reason, for decisions that pass the bar, plus any guide edits. It extracts nothing else.

I mean, agreed, but to an extent. Someone needs to write those ADRs, do all of that, right? So you mean that the close-out just delegates the work to the documentation pass subagent?

### Result
→ D-13, D-14, D-15

## R-9 · 2026-12-09 · plan-implementation · opening (pause)

### Asked
**1. The install line.** Already covered: the rule goes in `claude/devkit-workflow.md`, the devkit section the installer writes into `~/.claude/CLAUDE.md`, `~/.codex/AGENTS.md`, `~/.cursor/AGENTS.md` and `~/.gemini/AGENTS.md`. So installing devkit adds the line for every agent, in every repo. Roughly: "Anything under `docs/plans/closed/` is a historical plan: check it against the code before you take it as fact." The skills that read plans say it too.

**2. What the links point to.** Your preference is what I meant, and I put it badly. The move breaks every link to the old path, so "updating" means repointing those links at the moved plan, `docs/plans/closed/<slug>`, and nothing else. A historical issue keeps pointing at the historical plan, which then says it's closed and links to the current docs. Nothing gets repointed at the real docs.

**3. ADR citations.** Agreed, and that's better. An ADR must make sense without its source: `ADR-FORMAT.md` already asks for "what's the context, what did we decide, and why". The citation is an origin line, `Origin: closed/<slug> D-12 — <one-line summary of what was decided>`, enough that an agent never needs to open the old plan.

**4. Who does the work.** Yes, the close-out delegates. Concretely:
1. The agent that merges the last slice starts the close-out as a background subagent of its session, in its own worktree, the same way it starts the fixer for deferred items. The main work carries on.
2. That subagent runs `documentation-pass` in a new close-out mode. It reads the plan, the merged PRs' deviations and the code, and **writes** the ADRs that pass the bar, the guide edits, the `git mv` to `closed/`, the "Closed" line at the top of each file and the repointed links, all in one PR.
3. The PR body lists each ADR with its reason, along with each decision it judged *not* ADR-worthy, and why.
4. That PR goes through the normal review and merges on the session's merge authority.

One choice is yours, from your Q-8 answer ("presents it to the user, unless explicitly told to work full afk"):

❓ **Q-11 — Should the ADR list hold the close-out's merge until you've seen it?** (a) In an interactive run, the PR waits for your ok on the list; a full-AFK run merges without waiting. (b) It never waits: the list comes to you as decisions made, and you object afterwards.

➡️ (a). That's how I read your Q-8 answer, and once merged, ADRs aren't edited, only superseded by later ones. That makes them costly to take back, which is exactly when your one-question rule allows a stop.

Once you answer, I'll record this shape as decisions that supersede the deletion parts of D-4 and D-6, update the PRD and the slice, and go to the code plan.

### Answered
Well, it's a problem. We're talking about a subagent inside a subagent. I think I take my point back - I think that ADRs should be planned in the actual planning phase, not added by chance. ADRs **are decisions after all**, it's a document of decisions, and the planning phase is where we make those decisions, interact with the agent, peers, and the user, and is the best place to decide whether this plan warrants an ADR (or multiple), no? If some big decision was made during the implementation that deserves its own ADR, then it must have already involved the user, and hence - could have been asked there already. If the agent works in complete AFK mode, then it can make its own decision to write an ADR for big decisions made - and point it out to the user at the end

### Result
→ D-16 · Q-11 N/A · Q-8's answer superseded

## R-10 · 2026-12-09 · plan-implementation · opening (pause)

### Asked
Agreed, and it's a better design than mine. Decisions get made, and argued, during planning, with you, the peers and the grill. Choosing ADRs at close meant a later agent guessing which decisions mattered from documents it didn't write. It also removes the subagent-inside-a-subagent, and with it the close-out as a separate job.

What I'd do with it:

- **Planning decides.** When the grill turns an answer into a D-n, it also applies the ADR bar (hard to reverse, surprising, a real trade-off) and marks the row `ADR: yes` or leaves it. That call is made in front of you, so it's yours to confirm or reject.
- **The building PR writes it.** The ADR goes in the PR that implements the decision, as one of the slice's units, not at planning time. It's written from the D as it stands when the code lands, so if the build changed the decision, the ADR describes what was built, and it's reviewed together with that code. It carries the `Origin: <plan> D-n — <summary>` line we agreed on.
- **A big decision made during the build** already comes to you as a blocker question that becomes a D (interactive), and the ADR question gets asked with it. Under full AFK the agent decides, writes the ADR, and lists it in its final report, as you said.
- **The last one out locks the door, inside its own PR.** When `/implement`'s closing commit finds the slice it built was the plan's last open one, that commit also moves the plan to `docs/plans/closed/<slug>`, adds the "Closed" line at the top of each file (linking to the ADRs and guides the plan produced), and repoints the links that used the old path. It's reviewed and merged with the slice, and if that PR never merges, the move never happens. No extra PR, no subagent.
  - One edge case: two last slices in flight at once each see the other as still open, so neither closes the plan. `merge-pr` step 11 already reads the roadmap after a merge. It reports "plan complete but not closed", and the next `/plan-* resume` closes it.
- **`documentation-pass` goes back to being an audit you run on request,** following the one ADR rule (D-7).

What still stands from before: as-built notes, discussion docs kept local by default, the reading line in every agent's instructions, and always linking documents.

Q-11 no longer applies. Q-10 gets cheap now: moving devkit's finished plans is just `git mv` plus one header line each. Rather than waiting, I'd do it in this PR as the first real use.

If this is the shape, I'll record it as decisions that supersede D-4's deletion clause and D-6, update the PRD and the slice, and go to the code plan.

### Answered
> - - One edge case: two last slices in flight at once each see the other as still open, so neither closes the plan. `merge-pr` step 11 already reads the roadmap after a merge. It reports "plan complete but not closed", and the next `/plan-* resume` closes it.

I mean, I feel like this would be easy to solve. Slices are numbered. If slice 6 is the last one, but it finished before slice 5, it communicates that to the other agent (so that it closes out) or directly to the user, if it has no way to communicate to its peer. I assume that in this case, they would be sessions that are either directly managed by a user, or by another orchestrating agent, which will solve the issue.

> - **`documentation-pass` goes back to being an audit you run on request,** following the one ADR rule (D-7).

I disagree. The documentation for a feature is **not just an ADR or a plan**. It's the actual existing `docs/` of a repo - guides, readmes, explanations, contracts, etc. They often are synced online with things like Confluence etc. The documentation pass is *essential* at the end of an implementation.

### Result
→ D-17 (in part) · Q-10 → D-18 (not objected)

## R-11 · 2026-12-09 · plan-implementation · opening (pause)

### Asked
**1. Out-of-order finishes.** Agreed, with one adjustment: devkit has no channel between two sibling sessions, so the slice that finishes early tells whoever runs it. The rule is simple: the PR that merges last closes the plan.
- When S6's closing commit sees S5 still `in progress`, it doesn't close the plan. Its final report says "S5 is still open; its PR closes the plan", which reaches you or the orchestrating agent.
- S5's closing commit then reads the roadmap from the default branch, sees S6 `done`, and closes the plan.
- If S5's closing commit was made before S6 merged, `merge-pr`'s check after the merge remains the backstop.

**2. `documentation-pass`.** You're right, and I was wrong to drop it. I collapsed "documentation" into ADRs and plans, when what actually serves people later is `docs/`: guides, READMEs, explanations, contracts. Here's where it fits:
- **Per slice:** `/implement` §4 *Docs impact* already fixes docs that a PR makes stale, by searching for what it touched. That stays.
- **At the end of the plan:** the PR that closes the plan also runs a full `documentation-pass` over the feature as a whole: guides, READMEs, explanations, contracts. Its edits go in that same PR, next to the move to `closed/`, so one review covers the closed plan and the docs that replace it. It's one level of subagent (the building agent starts `documentation-scholar`), with no nesting.
- **External sync** (Confluence and the like): devkit doesn't know those tools. The pass follows the repo's own instructions for them, through a config section or `AGENTS.md`, the same way `tracking` works.

❓ **Q-11 — Does the end-of-plan documentation pass wait for your approval?** Today `documentation-pass` shows its plan and waits for a go before it edits anything.

➡️ No waiting inside `/implement`. It applies the edits in the closing PR, lists each one in the PR body, and the review is the gate. Doc edits aren't a product decision, and the PR shows you everything before it merges. Run on its own (`/documentation-pass`), it keeps its approval step.

If that's right, I'll record the whole shape as decisions and go to the code plan.

### Answered
No waiting. Let's continue.

### Result
recorded as Q-12 → D-17 · pause ends (go for the code plan)

> 2026-12-09 recorded D-11–D-18; superseded D-6 and D-4's deletion clause; rewrote prd.md §1.3–§1.5 and slice.md

> 2026-12-09 the user asked mid-turn whether PRs would wait for approval and break /afk-merge; clarified D-17: nothing waits for the user, /pr-review is the gate

> 2026-12-09 wrote slices/S1-doc-lifecycle/design.md (code plan); walkthrough: none (no deep unit); Q-13–Q-21 recorded for the grill

## R-12 · 2026-12-09 · plan-implementation · grill

### Asked
**No, nothing waits for you, and `/afk-merge` is untouched.** "The review is the gate" meant `/pr-review`, the automated review with peers, not you. The end-of-plan documentation pass applies its edits, lists them in the PR body, and the PR goes through the usual `/pr-review` → `/fix-pr-review` → `/merge-pr` loop, `/afk-merge` included. I've reworded D-17 to say exactly that. Your answers enter only during planning, when the grill marks which decisions get an ADR.

The code plan is written. It's one PR in nine units, all standard tier and runnable unattended, with a test pinning each rule. No unit is deep tier, so there's no walkthrough.
- [design.md](slices/S1-doc-lifecycle/design.md): the units are in §3.1.9, and the three text formats (the `ADR` column, the `Closed` line, the `Origin:` line) are in §3.1.3.
- [README.md](README.md): D-11 to D-18 are recorded, and the grill questions are Q-13 to Q-21 in §0.6.
- [prd.md](prd.md): user stories rewritten for the new shape.

All nine grill questions are implementation details, so I've **settled them unless you object**. The recommendation for each is in its §0.6 row; the two worth a glance:
- **Q-14, where a closed plan goes:** `<parent>/closed/<slug>/`. This repo has `docs/plans/<slug>`, while AevArk's planner layout has `<root>/<type>/<slug>`, and this rule works for both.
- **Q-20, who closes a plan left open by out-of-order finishes:** the next `/plan-* resume` opens a closing PR, which goes through the normal loop.

Say ok, or object to any of them. Then I'll update the PRD and slice to match, show the checkpoint card, and hand off to `/implement`.

### Answered
Q14 - sure, although, I feel like here it sits with all the rest of the docs of a repo, so maybe we want something like `closed-plans/`? Not just `closed`? Just so that it's really clear? Or a `plans/closed/*` with a `plans/README.md`? Or `docs/history/plans/*`? Or back to your idea, `docs/closed/plans/*` and then any doc that's irrelevant can go there as well? Just to prevent confusion and really centralize the app's documentation style and structure? I guess it depends on each project/repo, no? So something like `history/ ...` can always work? Or anything else similar to "history" that conveys that these are not active docs? I mean, `closed/` can actually work too, maybe it's actual common terminology and me coming from another field - can't put it in the "right" place in my head when it's actually very fitting? Honest thoughts?

Q20 - I don't understand this. Who runs `/plan-* resume`? In which case? I mean, either a user works with a single agent to run through the implementation of a plan, or the user uses some orchestration tool - or the user even runs multiple simultaneous sessions themselves, but regardless - somethign or someone is aware of what's going on, right? It's not that shit is random. The edge case here is that a final-slice agent finishes, goes to close, but sees that the previous slice/s weren't finished yet, and informs whoever they are in contact with, no? I feel like I'm missing your meaning here

### Result
Q-14 and Q-20 reopened; Q-13, Q-15–Q-19 and Q-21 not objected

## R-13 · 2026-12-09 · plan-implementation · grill

### Asked
**Q-14. Honestly: I'd drop `closed`, and your instinct is right.** It isn't standard terminology for documents, and it reads ambiguously. A "closed plan" can sound like a final, settled one, which is the opposite of what we want an agent to infer. For documents that are no longer current, the common word is **`archive`**: `docs/archive/`, `_archive/`, "archived". It's also the word a model most reliably reads as "not current". `history` works too, but it's more often read as a changelog.

On where: layouts differ per repo, so devkit shouldn't impose one. I'd make **the word** the rule and leave the place flexible:
- **Default:** the plan moves to an `archive/` folder beside it: `docs/plans/archive/<slug>/`, or `<root>/<type>/archive/<slug>/`.
- **A repo that wants one central place** (your `docs/archive/plans/`, with other stale docs beside it) names it in its `docs` config, and the close-out uses that.
- **The installed reading line becomes generic:** "Anything under an `archive/` folder is historical: check it against the code before taking it as fact." That covers both placements and any other doc a repo archives.

**Q-20. You're not missing anything; I over-specified.** The rule is just yours:
- Each slice's `/implement` checks the roadmap on `main` when it makes its closing commit. If its slice is the last open one, it closes the plan in that PR.
- If S6 finishes while S5 is still open, S6 doesn't close the plan and tells whoever it reports to, the user or the orchestrator. When S5's agent later makes its closing commit, S6 already shows `done` on `main`, so S5 closes the plan.
- The one gap is a race: both closing commits are made before either PR merges, so each saw the other as open. The agent that merges the second PR sees, in `merge-pr` step 11, that every slice is done and the plan isn't archived. It reports that to whoever it reports to, and they have any agent close the plan by the same rule. No `resume`, nothing automatic.

I've settled Q-20 that way. The rest of the questions stand unless you object.

❓ **Q-14: `archive/`, with the default placement beside the plans and a repo-wide location configurable?** Say yes, or name the word you prefer.

### Answered
_archive is excellent. It can be committed and still be super clear that this isn't active or relevant anymore. Agents can also exclude it from their `grep`s. Now, about question 20. Look, I understand what I'm saying is that it's simply about communication. That's it. It's very simple. We can just say, if you want, that it's the last slices responsibility to close up, and then all it does is it looks at the previous slices, and if they're not complete, it either communicates that to the user if the user is directly controlling it, or if it has an orchestrator, or if it's a sub-agent, it reports it to the agent that spawned it. Again, it's simple because the work is complete, right? I would say that the last slice creates a last PR of documentation. So that last slice PR is not the same PR. What it means is that even if the user says work AFK, and this case happens, then they come back in the morning and the work was implemented, right? The only thing that wasn't complete was the documentation, and even that, again, I think this is like a really specific edge case. Because, again, in most cases, agents have a way to communicate with each other or with an orchestrator or with the user who spawned them, right? So I really don't think this should be an issue. I really don't again if the last slice finish the work, merged its final PR, and now it gets to the documentation path and it sees it needs to check, right? And it sees that the previous work wasn't complete, then it can simply wait for the user. Again, this is in the specific edge case where that last slice agent is working in parallel with other agents, and at the same time, it doesn't have anyone to report to, which doesn't happen often because, again, most of the time it's an agent spawning sub-agents, and then it can just talk to the sub to the agent who spawned, and that agent who spawned can just tell it whenever all the slices were, you know, finally merged, it can start the documentation pass. So, again, it's a tiny case, and even in that case, the work is complete and it does the documentation pass in a separate PR always

### Result
Q-14 → D-19 (`_archive/`) · Q-20 → D-20 (supersedes D-17) · Q-13, Q-15–Q-19, Q-21 → D-21–D-27 (not objected) · D-13 marked `ADR: yes`

> 2026-12-09 step 4: PRD §1.2–§1.5 and slice.md revised; design §3.1 rewritten for D-19/D-20 (close-out moves from /implement to merge-pr and documentation-pass --close; resume.md dropped; U1.10 ADR added)

> 2026-12-09 cold read: 10 findings, all fixed in the plan; D-20 refined (no waiting: the merge that completes the plan starts the close-out), D-28 and D-29 added
