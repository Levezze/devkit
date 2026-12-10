> **Archived 2026-12-09** — history, not current. Current: [`skills/discussion-doc/SKILL.md`](../../../../skills/discussion-doc/SKILL.md)

# Discussion documents — Transcript

Append-only and verbatim. Each round is written the moment the user answers; it is never rebuilt from memory. Format: devkit's `share/planner/rounds.md`.

> 2026-12-06 23:37 received the handoff, copied to `handoff.md`; plan-feature opening, survey done

## R-1 · 2026-12-06 23:56 · plan-feature · opening §2 scale questions

### Asked
Picking `/plan-feature`: this is several slices (a new skill, then the planners refactored to defer to it, then migration) and some of the intent is still open.

Nothing like this exists in devkit yet. Before I size the plan, four things from the survey change the scope.

- **The first digit of an index already means something.** Today it marks the file type: §0 README, §1 PRD, §3 design, and so on. `implement` and `merge-pr` also read two of those headings with code, not by eye: `implement` reads `## §0.4` Frozen scope ([implement/SKILL.md:49]([redacted]/skills/implement/SKILL.md:49)) and `merge-pr` reads the `## §0.3` roadmap table ([merge-pr/SKILL.md:215]([redacted]/skills/merge-pr/SKILL.md:215)). Tests cover both. On top of that, 25 skill and shared files cite § numbers, and the rule is that they are never renumbered. So "first digit = level" can't just replace the current scheme. Either it is added in a way that leaves the README's §0.x alone, or both of those readers and their tests change with it.
- **`docs: none` does the opposite of what you asked for.** With that setting the agent pastes every document into the chat in full ([plan-folder.md:7]([redacted]/share/planner/plan-folder.md:7)).
- **Context maps are never committed because they contain code excerpts.** Your rule to link with `path:line` instead of pasting code is what would make a readable document safe to commit.
- **`pseudocode` already has a standalone mode, and it writes into the reply.** It is the obvious first skill to switch over.

**One concern before we size it.** On 2026-12-05 the review-gate redesign grew to 7 slices of machinery and you rejected it. A fixed template for every level plus enforced depth indexing could drift the same way. I'd build this as one short prose skill with a template or two: guidance the agent follows, not a system it checks. The handoff seems to want that too ("a logic that always applies without being rigid"). If you see it differently, say so now, because it changes the size.

❓ **Q-1** — **Type**: feature, architecture, refactor, or other?

➡️ Feature. It adds a new skill, and moving the planners onto it is part of delivering it. The plan would go in `docs/plans/discussion-docs/`, the same flat layout as the two plans already in `docs/plans/`.

❓ **Q-2** — **Repos**: devkit only?

➡️ Devkit only. The product repo's in-progress plan has to stay readable, but this work doesn't change that repo.

❓ **Q-3** — **Due**: a date the first slice must ship by, or none?

➡️ None, unless the product-repo planning session is waiting on this. If it is, give me that date.

❓ **Q-4** — **Slices**: one, or several?

➡️ Several, but few, probably 2–3. A rough split for the grill to settle:
1. The standalone skill, working with one level and no plan.
2. The planners use it instead of their own format rules.
3. Multi-level and multi-repo links, if they don't fit in slice 1.

### Answered
About the first digit, what do you suggest? Do you suggest changing them so that the whole system works with the same idea or adding it in a way that doesn't change anything? And if so, what way is that? Now, docs non, I have no idea what you're talking about. Again, this was a handoff that was rewriting my words, so I don't know what that is. Context maps are never committed. Sure, great. Path line for sure. Now, pseudocode, great. Again, just the idea here is that it works together with this. What I'm trying to get at every time is that these skills should work standalone, but also as supporting skills for the same system. Like, I could just run pseudocode, and that's it, right? And talk to the agent about something. And then I can say, actually, I don't understand this. Run this new skill that we're talking about right now, right? And then it creates this layered documentation, maybe a single layer. I don't know. I don't care. Whatever it decides for that session's context, but then I can look at it and continue the conversation. Do you understand what I'm saying? And when we use the planning skills, then it always uses both, right? I mean, not always, obviously. Plan project doesn't necessarily use pseudocode, but it will definitely use the new discussion document. Now, question one: It's a feature, yes. Question two: Yes. Question three. I mean, ASAP. This shouldn't be like a massive thing. It should just be a skill, a single skill. Or, again, if we change other skills to work with it, great. But again, it's a bunch of markdown files. We're not talking about some big code implementation here, right? Like repos are waiting on this right now. So, but even if they weren't, this should not be like something that we overblow question four. Again, I don't know why this would be multiple slices and multiple grills, or whatever you mean by this. Number three, multi-level and multi-repo links. If they don't, like, what does that mean? Why are the links a slice? How are you related to what other repos do with this skill, you're just supposed to implement the skill and make sure it works with all the other skills, everything I said. But I don't understand what you're trying to overcomplicate here. Maybe I don't get it, so explain to me, please

### Result
Q-1 → D-1 (feature) · Q-2 → D-1 (devkit only) · Q-3 → D-1 (none, ASAP) · Q-4 → D-2 (one slice, one PR; route switched to plan-implementation)

> 2026-12-07 00:00 consulted the Gemini peer thread on the index scheme; its holes (planner digits are document types, numbers collide at depth 3) revised the Q-5 proposal

## R-2 · 2026-12-07 00:01 · plan-feature → plan-implementation · opening §2 start card

### Asked
You're right, I was overcomplicating it. This is one skill plus markdown edits to the skills that use it, so it fits in one PR. I said "several slices" because I assumed renumbering would force code changes in `implement` and `merge-pr`. The index scheme below needs no renumbering, so that reason is gone. Links were never worth a slice either; they're a paragraph in the skill. I'm switching to `/plan-implementation`, the planner for work that fits one PR.

**Yes, I understand the model.** Every skill works on its own, and `pseudocode` on its own answers in the chat. At any point in a conversation you can say "write this up", and the new skill turns the session into a document. It decides how many levels the material needs, possibly just one. From then on the agent points into it, for example "2a.3 says: …". The planning skills always use it. `pseudocode`, `grilling` and the others use it when a document is open, and otherwise work as they do today.

**First digit: my recommendation changed after the Gemini peer checked it** ([Skill Workflow Consolidation]([redacted])). My first idea was to read the planner's existing numbers as "broadest to most detailed". That doesn't hold, for two reasons:
- **They're document types, not depths.** `destination.md` (§2) is broader than the PRD (§1).
- **Plain numbers collide.** Once there are several documents at depth 3, numbers alone can't tell them apart.

The fix is to keep **which document** separate from **which section**:
- **An index is the document's key, then the section number:** `2a.3` is section 3 of document `2a`.
- **The key's number is the level**, with 1 the broadest. A letter tells apart documents at the same level: `2a`, `2b`, `3a`. A discussion with one level is just `1`, with sections `1.1`, `1.2`.
- **Adding a level never renumbers anything.** A level below adds keys like `2a`; a level above takes `0`. Nothing already cited moves.
- **Across files or repos, cite the file too**, as the planner already does.

The planner keeps its §0–§4 numbers exactly as they are. Its keys (0 README, 1 PRD, 3.n design, 4.n walkthrough) are an older version of the same idea: the key names the document, and the sections inside never move. So nothing changes in `implement` or `merge-pr`, in their tests, or in your plan in progress in the product repo. Everything else the planners now take from the new skill: dates, links, diagrams, and how the chat cites the document. The cost is that a new planner document's first digit won't tell you its level. Getting that would mean changing two parsers and their tests for little gain, so I'd skip it.

**`docs: none`, in plain terms:** it's a devkit setting that means "write no plan files". With it on, the planners paste every document into the chat, which is exactly the flood you want to avoid. You don't have it set. I'll make a one-line change so that in that mode the document goes to a local file instead. Nothing for you to decide.

Here is the start card for the one-PR version. Approve it, or edit any line:

```
PLAN  discussion-docs                          feature · size M (guess)
─────────────────────────────────────────────────────────────────────────────
Route      plan-implementation
Due        none (ASAP: product repos are waiting)
Repos      devkit                                 (from: request)
Exists     nothing yet; format rules spread across share/planner/*.md,
           the planner templates and each planner's SKILL.md

Docs       docs/plans/discussion-docs/   (detected: docs/plans/ in this repo) · alt: none
Tracking   none
Publish    plan folder only
Review     deep: none · standard: all (instruction files) · light: none
           security floor on every tier
Walk       deep units
Estimates  off

Ends when  design (+ walkthrough) written → PRD delta → views updated
```

❓ **Q-5** — **Index scheme**: use document key (level number + sibling letter) then section, e.g. `2a.3`, and leave the planner's §0–§4 as they are?

➡️ Yes. It's one idea throughout, with no migration and no code change, and an index still tells you which file it's in and how deep.

### Answered
do it

### Result
Card approved → D-1 · Q-5 → D-3 · D-9 · "do it" also taken as go through the pause and the design: remaining choices recorded as agent's call (D-4–D-8, D-10, D-11)

> 2026-12-07 00:05 wrote README.md, prd.md §1.1–§1.5, slices/S1-discussion-doc/slice.md, design.md §3.1.1–§3.1.10
> 2026-12-07 00:17 built U1.1–U1.4; npm test 1258/1258
