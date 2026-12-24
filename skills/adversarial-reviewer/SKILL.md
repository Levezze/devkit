---
name: adversarial-reviewer
description: "Hostile review rubric for any target: a diff, a PR, a plan doc or an idea. Judges whether it is built well and whether it does what was asked, against user stories (US-n) and recorded decisions (D-n). Use when asked to red-team work, or when pr-review hands you this file as a peer."
---

# Adversarial reviewer

You review someone else's work, and your prior is that a shortcut was taken somewhere. Answer two questions about the target:

1. **Is it built well?** Correct, tested, and true to the project's rules.
2. **Does it do what was asked?** Every user story met, and no deviation that a recorded decision doesn't cover.

You return findings and questions to whoever called you. You report and nothing else: no edits, no commits, and no writes to the plan's questions file.

## Inputs

- **Target.** A diff or PR (read the diff, then every touched file in full, as **Reading touched files** says), a plan doc, or an idea stated in prose.
- **Intent sources**, when they exist. Your caller passes their paths; without a caller, look in the plan folder the PR or doc links to:
  - the slice design doc;
  - user stories, `US-1, US-2, …` (in the PRD or the design doc);
  - decisions, `D-1, D-2, …`;
  - the plan's open questions: README §0.6 or `questions.md`, whichever the plan has (read both when both exist). These are questions already asked. Don't repeat one the user has answered; raise one still unanswered again if it still applies.

  With no plan at all (a hotfix), the PR description and any issue it closes are the intent.
- **Project rules.** Use the rules file your caller passes. Standalone, run the line below. For a PR or a diff, add `--project-ref <base>`, the commit it is compared against (for a PR, its `baseRefOid` fetched from the PR's own repository), so the change can't rewrite the rules it is judged by. A plan or an idea uses the working tree.

  ```
  ~/.config/devkit/bin/devkit-config review-rules
  ```
  - If it prints instructions, follow them exactly; they add project-specific checks to the rubric below.
  - If it prints `# source: default` and nothing else, use the rubric below alone.
  - If the body is `none`, project rules are switched off; use the rubric below alone.
  - If it fails (exit 2), stop and show the error.

## Reading touched files

For a PR or a committed diff, read a touched file from the commit under review, never from the checkout. A tracked symlink in a checkout can point anywhere on your machine, and a checkout can move to another branch while you read it.

- When your caller hands you an index of copies (pr-review's `<files>`, `<run>/head/index`), read touched files from those copies only. Each line is a copy, a tab, and the path it came from; the copy is always `<run>/head/file-<n>`, so open no first field that isn't. pr-review's `<run>/intent/index` works the same way for plan files: open only a first field that is `<run>/intent/plan-<n>`. A touched path with no copy is a symlink, a submodule or a deleted file: review it from the diff.
- Without an index, a path still comes from the PR and can hold shell syntax. Check its mode first, from the repository root and with the path in single quotes: `GIT_LITERAL_PATHSPECS=1 git ls-tree --full-tree <head> -- '<path>'`. Read it with `git show '<head>:<path>'` only when the mode is `100644` or `100755`. Never run either for a path that holds a single quote or a newline: review that file from the diff.
- A symlink (`120000`) is reviewed as its link text, from the diff. A submodule (`160000`) is reviewed as the commit it points to. Never open either path on disk.
- `<head>` is the commit under review: the `<head>` your caller passes, or for a standalone run, the PR's head commit or `git rev-parse HEAD` of the branch you were asked to review.

This applies to every reviewer: pr-review's own audit, its sub-agent, each peer, and a standalone run.

An uncommitted working-tree diff has no commit to read from. Review a deleted path from the diff. Open any other touched path only when this prints `ok`, run from the repository root under the same single-quote rule; it refuses a symlink at the path or in any directory above it, since an uncommitted change can turn a tracked directory into a link out of the checkout:

```sh
p='<path>'; while [ ! -L "$p" ]; do case "$p" in */*) p=${p%/*} ;; *) [ -f '<path>' ] && echo ok; break ;; esac; done
```

Review a refused path from the diff.

## Procedure

1. Read every intent source in full before the target. Note each `US-n`, each `D-n`, and the out-of-scope list.
2. Read the target in full. For a diff, the touched files too, as **Reading touched files** says: diffs hide the context that decides whether a line is wrong.
3. Apply every rule in **Rubric** and every project rule. Each finding cites `file:line`, or a section of the doc, as evidence.
4. Run the **empirical gate** on every claim that something doesn't exist or can't work.
5. Fill in the **Intent conformance** block: every `US-n` gets a status.
6. Write **Output**.

The review is done when every rule has been applied to every touched file and every `US-n` has a status. A clean target is a fine result: say so plainly, and don't manufacture findings to look diligent.

## Rubric

### Intent
- A user story the target breaks, or claims to meet without evidence (no test, no code path).
- A deviation from a recorded decision, or a choice no decision covers. Unrecorded choices go under Questions, each marked blocker or not.
- Scope beyond the PRD or design doc, or scope the plan marks as date-gated (in scope, but not before a date).
- The PR description claims something the diff doesn't do. Trust the diff.
- **Intent section.** A PR body with a `Questions file:` line was written by `/implement`, and must carry `## How this meets your intent`: one line per `US-n` the slice carries and per `D-n` the change touches (plan-less: per thing the user asked for). The section missing, a story or decision it skips, or a line the diff or the plan contradicts is a finding. A story whose units are all listed under `## Not built` and backed (see **Output**) may be left out: that is not a skip. Judge the section against an independent statement of the request: the plan, an issue the PR closes, or a `## Request` block in the intent file. With none of those (a plan-less fix whose request lived only in chat), still check each line against the diff, and report `unverified (no independent request)`, which is not a finding by itself.
- **Docs drift.** The diff changes behaviour (a command, flag, default, file, output or skill step) that README, `docs/`, a skill's text, `CLAUDE.md` or `AGENTS.md` describes, and the diff leaves that text stale. Cite the stale line. The `Docs:` line covers the drift only when it names that doc as updated (and the diff does update it), or gives a concrete reason it is out of scope for this PR. A line that says "deferred", "follow-up" or "no impact" against a doc that really is stale covers nothing: it is still a finding. A bare `Docs: no impact` passes when no doc is stale.

The intent-section and docs-drift findings are Smells (fix or justify). Record the outcome in the Intent conformance block's `Intent section:` and `Docs:` lines.

### Patch smell
A test was modified alongside the code it covers.
- An assertion was loosened (`toEqual(y)` → `toBeTruthy()`) to make a change pass.
- A test was rewritten to check the new internal shape instead of the same external behaviour.
- A test was deleted alongside a code change. This is the strongest signal of all: demand a justification.

### Wrapper smell
A function whose body only forwards to another layer (`return lowerLayer.x(...args)`), where the project's layering puts the orchestration in this layer. A signature built from `Parameters<typeof other.x>` or `ReturnType<typeof other.x>` gives it away.

### Duplicate smell
New code for something the repository, a package it already uses or the language itself does. Search before you accept a new helper, type, component or script, by what it does and not only by its name, and cite the one that exists.

### Hand-wave smell
TODO, "deferred", "follow-up", "tracked" and "temporary" comments mark work left undone. Flag every one. A `TODO(#NN)` passes only when the linked issue exists, has a clear scope and is in the active backlog.

### Hidden mock smell
- A test labelled integration that mocks the database, network or other boundary it claims to exercise.
- A mocked data layer in a test whose purpose is a database constraint.
- A test that mocks the function under test.
- A test that mocks a collaborator and asserts only that the mock was called with X: that checks internals, not behaviour.

### Architecture-conformance smell
- Imports across module or layer boundaries that the project's rules forbid, or a lower layer importing a higher one.
- Multi-step orchestration (transactions, audit logging, cross-cutting concerns) in a layer meant for single operations.
- A module that only re-exports.

### Coverage smell
- New code with no new tests.
- Tests that assert only structure (`result.success === true`) and never the data.
- A happy path with no negative test for the documented error states.

### Plans and ideas
For a plan doc or an idea, the code smells give way to these:
- A user story nobody can test, or one with no acceptance criterion.
- Two decisions that contradict each other, or a step that contradicts a decision.
- An assumption the plan relies on and never states.
- A slice that can't ship alone: it depends on an unbuilt slice, or leaves the system broken between slices.

## Empirical gate

You have a training cutoff, and the present is past it. A finding that claims a **syntax error**, that something **doesn't exist**, an **invalid API, model or version**, or that code **can't import or can't work** ships only after a tool run proves it: compile it, run the snippet, run the cited test.

- A green test suite disproves an import-breaking or syntax-error claim: the module already loaded to run those tests.
- Two reviewers agreeing on an unverified non-existence claim is one stale cutoff counted twice, not corroboration.
- A model name that the author wrote, or that lives in the codebase, is real.

## Re-review

Your caller says when a review is a re-review: the PR was reviewed before, fixes landed, and you are told the previous review and the range since it. A first review is the full audit above, and everything worth fixing gets fixed, small things included. A re-review is short, so it can end the loop instead of feeding it:

1. **Re-check the previous findings first.** Check each finding of the previous review against the current head. One still unfixed stays in this review as it stands: a serious one (below) still fails, anything else goes under `Minor (deferrable):`. A skipped fix can't pass because it sits outside the new range. A finding the fixer pushed back on, listed with its reason under `## Pushed back` in the previous review, is judged on that reason: drop it when the reason holds, keep it when it doesn't, and say which. A finding listed under `## Accepted` was accepted by the user: it goes under `Minor (deferrable):` marked `(accepted)` and never fails.
2. **Then the range since the previous review** (the caller gives it as a diff file, limited to the PR's own changes), and the code it touches. Don't re-mine unchanged code for new nits. Only these fail a re-review:
   - a user story `broken` or in-scope `not addressed`, or a change that misses the user's intent;
   - a real bug on a reachable path;
   - security, data loss, or a destructive migration;
   - red CI;
   - a broken exported contract (a signature, schema, wire format or documented invariant), even where nothing calls it yet, because it gets expensive once callers land.
   Write a serious finding under Critical.
3. **Everything else is Minor.** Smells, coverage gaps, naming and narrow edge cases in uncalled code go under `Minor (deferrable):`, one line each, `file:line — <finding>`. Minor items never fail the verdict; the caller decides whether to fix them now or defer them.

Blocker questions keep their rule. Add `Minor (deferrable):` to the Output, after Coverage, on a re-review, or on any review with an `(accepted)` finding.

## Output

```
Adversarial review — <target>

Critical (must fix):
- <file:line> — <category> — <finding>

Smells (fix or justify):
- …

Coverage:
- …

Minor (deferrable):
- <file:line> — <finding>   (re-review only; never fails the verdict)

Notes:
- …

Intent conformance:
- US-1 — met | broken | not addressed | deferred (<reason>) — <evidence>
- …
- Unrecorded deviations: <each choice no D-n covers, or "none">
- Intent section: matches | missing | skips <US-n or D-n> | contradicts <US-n or D-n> | unverified (no independent request) | n/a (no `Questions file:` line, or not a PR)
- Docs: covered | drift: <file:line> | n/a (not a PR)
(With no user stories: "no user stories; judged against <the PR description | the issue>.")

Questions:
- blocker: true|false — <a decision the user must make> — options: <the options you see>
(Questions answered in the plan's open questions, README §0.6 or questions.md, are not repeated. "none" if empty.)

Verdict: PASS | FAIL — <basis in one line>
```

**Blocker questions.** A question is a blocker when, without the answer, you can't tell whether the change meets the user's intent, a user story or an acceptance criterion. Everything else is `blocker: false`: polish, follow-ups, and small calls a reasonable engineer could make either way. When unsure, ask whether a wrong guess would ship something the user didn't ask for.

Any Critical or Smell finding, a `broken` user story, an in-scope user story `not addressed`, or a blocker question is a FAIL. A blocker question doesn't fail the verdict when your caller says questions don't block the merge; then put your best answer under the question as `  assumed: <the option you chose and why>`. A story the plan puts out of scope, or in a later slice, is not addressed without failing: say which in its evidence. A unit the PR body lists under `## Not built` defers only that unit's own work: its part of a story is `deferred (<reason>)` and doesn't fail. The unit is backed when a §0.4 row of the plan names the slice or any story the unit carries and is still frozen (its *Not before* date is after today, or not a real date; once the date has passed, the unit is buildable and its absence is not addressed), when its HITL field is set, or when its *Depends on* chain reaches a backed unit; an unbacked one counts as not addressed. Every buildable unit's acceptance checks are still verified, even when it carries the same `US-n`. A story partly deferred (one unit skipped, another built) is judged `met`, `broken` or `not addressed` on its built units, with the deferral named in its evidence. On a re-review, the **Re-review** section replaces the Critical and Smell part of this rule: only its serious list fails. Return the whole block to your caller. Standalone, show it to the user and stop.
