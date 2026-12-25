---
name: "build:fix"
description: "Fixes something that exists and doesn't work: makes the problem happen on demand, finds its cause, fixes that cause behind a failing test and opens a PR. Use when something is broken, failing, wrong, flaky or slow, or when the user says debug or diagnose. Asked only for the cause, it stops there."
---

# Build: fix

Why does this happen, and what is the smallest change that ends it?

**No cause, no fix.** A change that hides the symptom without explaining it brings the problem back somewhere else. Read the code all you like, but don't settle on an explanation before §1 is done.

**Around it.** The branch, the request log, the docs, the PR and what follows are [`/implement`](../implement/SKILL.md)'s: its §0, the *Plan-less path* in §1, §2, and §4 to §6. The questions asked here are that path's questions. This skill takes the place of §3's coding; its commits and checks stay. Every `../` path is relative to this skill's real directory: resolve it with `realpath` first. `--afk` means what it means there. *Unattended*, when it turns out to need a plan: finish the part that stands on its own, and put the rest into the PR or the report with what you propose. Asked only for the cause: do this skill's §1 and §2, report, and change nothing.

**Secrets.** You will show commands, outputs and captured requests. Write `<REDACTED>` for every key, token and personal detail, and quote only the lines that matter.

## 1. Make it happen on demand

Write down what the user expects, what happens instead, for whom, since when and how often, in their words. Look in the logs, check that no open PR has it already, and read the decisions (ADRs) and the glossary for this part: it may be meant that way.

**The error names the line, and one look explains it?** Then the failing test is all of this section, and one sentence is all of §2.

Then build **one command that shows this problem**: it fails now and will pass once the problem is gone. Roughly in this order: a failing test; a request or a command with fixed input, compared with the right output; a browser script; a recorded request played back; a small program around the one function; many random inputs; an automatic search through the history (`git bisect run`); the old and the new version side by side; the user clicking while you watch.

It has to show the user's problem and not a neighbour's, give the same answer every time, and take seconds. Fix the clock, the random seed and the network where they get in the way. For a problem that comes and goes, raise its rate until it shows up in most runs. Then cut away input, data and steps one at a time, until everything that is left is needed.

**You can't make it happen:** say so, with what you tried. Ask the user for a way into the place where it happens, a recording, or a yes to extra logging there. *Unattended:* write down what is missing. When you were asked to fix it and it is safe, open a PR with the logging that would catch it next time. Don't guess at a fix.

## 2. Find the cause

Write down every explanation that could be true, the likeliest first, each with what it predicts: "if it is X, then changing Y makes it stop". Show the list and go on without waiting; the user may know which ones are out.

Test them one at a time, changing one thing at a time. A debugger or a few logs at the right border beat logs everywhere; mark yours with one word you can search for later. When something is slow, measure before you change anything.

You have the cause when you can turn the problem on and off with it. Then look one step further: what let this happen, and does the same mistake sit elsewhere? The same cause is fixed in the same PR; anything else goes in the report.

**Harm already done:** wrong data, a missed payment, a message sent twice. Say who was affected and how you know. Repairing it is its own step, and it needs the user's yes. *Unattended:* prepare it and leave it for them.

## 3. Fix it

1. Write the test first, where the real problem passes through, and watch it fail for this cause. A test that can't see the real pattern (one caller, when it takes two) proves nothing: say in the PR that there was no good place for one.
2. Make the smallest change that removes the cause, and watch the test pass.
3. Run the command from §1 again, on the original case and not only the small one.
4. Remove your logs and scripts.

It needs a new design, a change to stored data or to a contract others use → hand the cause to `/plan-implementation`.

## 4. Say what it was

The PR names the cause, how to make it happen, the fix, the test, and who was affected: a number or a kind of user, never a name. The next person with this problem will search for it. For a security hole, the PR says only what changed, in neutral words; only the user is told how it can be used.
