> **Archived 2026-12-09** — history, not current. Current: [`skills/pr-review/SKILL.md`](../../../../skills/pr-review/SKILL.md), [`skills/afk-merge/SKILL.md`](../../../../skills/afk-merge/SKILL.md). Still open: https://github.com/Levezze/devkit/issues/90

# Review loop fix — Transcript

Append-only and verbatim. Format: devkit's `share/planner/rounds.md`. Tool names are redacted as [tracker] and [orchestration tool].

## R-0 · 2026-12-05 · imported · the user's words from the discarded review-gate plan

That plan grew into an enforced rule system and the user stopped it. These are the answers that set this plan's intent, copied from its transcript.

### Asked and answered
**Q-6 Strict**: Q-6, in plain words. After this plan, small review findings no longer block a merge; they're deferred to the fixer. For some work you may want the old behaviour, where every finding blocks (security code, say). That's 'strict'. Where do you switch it on? (Either way it's read from main, never from the PR itself, so a PR can't switch its own strictness off.)

> Q-6 = "Well, I'm not saying I don't want small fixes to always be deferred. I'm saying that I don't want to get stuck on small fixes. If we do a review and we find like a round that has, you know, some things to fix. Let's fix them. Even if they're small, why not? It's cheap. I'm saying that if beyond like a single review or like let's say we go to a second review and there's a lot of small fixes left, then we can defer them. It doesn't matter like at that point if it's only small fixes after one review cycle, right? I'm not saying completely ignore small fixes and only defer them. It's better to ship a fixed PR after a single review rather than defer it and add all of this overhead just to fix a couple of small things and continue"

**Q-22 Count**: 'First review' is counted per PR: the first review of a PR is the one whose findings all get fixed. If a session restarts or a second run picks the PR up, it counts the earlier reviews from the review comments already posted on the PR, so a restart never resets the PR to 'first review' and reopens fix-everything. Agree?

> Q-22 = "Look, I don't know what we're trying to do here. Again, this is too much. These hardcore rules are too much. Again, this should be just skills. The point here is to not have PR reviews getting stuck in an eternal loop of fixes that take more time than the actual implementation of the PR, which happens all the time. So the idea here is to properly do this plan implementation phase and then have a proper implementation that doesn't fuck up a million things. And if the PR starts getting too crazy, then we can either go to the user to say, hey, we need to redesign this, as we said before, because you know the amount of serious problems isn't getting any lower, or we just say, oh, there's a bunch of small fixes. We've already done enough fixes to merge the PR. Let's defer it and have a sub-agent do the work in parallel. The one review cycle was an example. This shouldn't be so complex with so many rules that intersect, you're taking this way too far. This is what [orchestration tool] is going to do. It's going to be a framework with configs and everything. Dude, this is the fucking dev kit. It's just a bunch of markdown files. Relax. I'm not saying that I don't care about the quality of the work here. It's the contrary of the truth. I'm saying that over-convoluting and over-complicating everything will make this fail. Agents can't track all of these rules. It's not going to happen unless it's built in in a harness or in a framework like [orchestration tool] with server-injected instructions and stuff like that. Dude, this is just a bunch of skills. So the PR review skills should say something in the lines of first review should probably fix everything that's worth fixing, including small things. And after that, it is case-specific. If it seems like the PR is merge ready and the rest of the fixes are minor and can be deferred to a sub-agent while the work continues, then merge the PR. If the review exposes a lot of small issues that are cheap and are worth fixing before we continue, then do that. And the more rounds we go through, the less we want to keep blocking the main implementation path, right? And the PR review should note that after five rounds, this is like the you know, five rounds, it's okay, let's go talk to the user and ask them what to do and present them with the situation and show them different things and questions because this is probably not working. That's it, man"

### Result
Both peers (a reviewer model and the [orchestration tool] agent) proposed one small, prose-only PR. The design was presented to the user as four decisions.

## R-1 · 2026-12-05 · plan-implementation · opening (the four decisions)

### Asked
1. Review-loop fix: go as described (round 1 fixes everything worth fixing; from round 2, review only the delta and fail only on serious issues; a pass from round 2 means merge; fix-pr-review may defer minor items; leftovers in one GitHub issue per PR; cap 3 → 5 with a real escalation)?
2. plan-review: go, as its own plan after the loop fix?
3. Discard the old review-gate plan folder?
4. [orchestration tool] replacement row: go?

### Answered
> "go for all"

### Result
D-1 to D-10.
