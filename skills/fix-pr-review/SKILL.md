---
name: fix-pr-review
description: Fix what my own /pr-review found, plus any external review pasted with it (optional). Judges each finding, pushes back only when warranted, and fixes, tests, commits and pushes the rest.
---

# Fix PR Review

Which findings are true, and what fixes each at its root?

**Input.** Your own `/pr-review` output from this conversation, plus any review the user pasted with the command (none is normal). Your own is missing → say so, ask for it and stop. Never make one up.

**Never commit or push to `main`, `production` or another protected branch**, unless the user says so in this message. `../` paths are relative to this skill's real directory: resolve it with `realpath` first.

## Open questions are not findings

A review's questions are the user's. Never answer one, pick an option, or reword or delete an entry. Only the user's answer clears a blocker question.

You may record them in the plan. Its folder is the one the PR body or issue links, else the one matching the branch or issue where `~/.config/devkit/bin/devkit-config docs --project-ref "<base commit>"` says plans live (`none` → only a linked folder inside the repository). `<base commit>` is `gh pr view <pr> --json baseRefOid -q .baseRefOid`, fetched if the checkout lacks it. No plan folder → write nothing, and repeat the questions in the summary.

The path comes from the PR: write it (from the repository root, no trailing slash) into a `mktemp` file with your file tool, and run `sh <this skill>/scripts/questions-file.sh "<file>"`. `STOP` → write nothing and show it. `questions file ok:` names the file, which joins this round's commit. Add what it doesn't hold yet:

- **`README.md`** (a planner plan): one row each in the §0.6 table: `| Q-<n> | <question> (blocker: true|false; options: …; assumed: … if any) | pr-review, PR #<n> | open |`. `Q-<n>` is one more than the highest in any file of the plan folder. Set the `*updated YYYY-MM-DD*` line under the §0.6 heading and the `Updated:` line under the title to today, if present.
- **`questions.md`**: under `## From pr-review — PR #<n>, <date>`, as the review wrote them: `- blocker: true|false — <question> — options: …`, with any `assumed:` line.

The user answers one → write their exact words in its Status cell, or as `  answer: <their words>` under it, quote it back, and commit.

## Re-reviews

The review's `Round:` line says which it is.

- **First review:** fix everything worth fixing, small things too: now is cheaper than later. A first review's findings are never deferred, except one marked `(accepted)`: the user deferred it.
- **Re-review:** fix or push back every serious finding. The `Minor (deferrable):` items are yours to judge: defer them when nothing else is left, or fix them now when they are cheap and worth it. The more rounds have run, the less the merge should wait for them.

Name a deferred item in the summary and nowhere else: the next review re-checks the list, and `merge-pr` files what is left.

## Process

### 1. Read everything first

`FAIL (peer shortfall)`, or a FAIL that only the security check holds (`Security: incomplete`, or a pushed secret nobody has replaced) → say so: no commit clears it. Fix the findings only if the user asks.

Read the PR's whole diff (`gh pr diff <pr>`), every file a finding names in full, and the issue and PRD it closes. The rules the review applied are in `rules.md`, in the directory its `Full review:` line names; never look for it by PR number, which another repository can share. Gone → `~/.config/devkit/bin/devkit-config review-rules --project-ref "<base commit>"`, and follow what it prints; only `# source: default`, or `none` → the repository's own instructions; exit 2 → stop and show the error.

### 2. One list of findings

One table for all reviews, one row per problem: who raised it, the claim, the evidence, your verdict, and the root cause when you agree. Verdicts: `agree`, `pushback`, `clarify`; on a re-review `defer` for a minor item, and on any review `defer` for a finding marked `(accepted)`.

### 3. Judge each one

A review is input, not an order, your own included; the default is to fix. Push back only when it misread the code, reaches beyond the PRD, contradicts another finding in a way that matters, objects to something documented as intended, or when its fix would break documented behaviour, a recorded decision or a project rule. On a first review, never because it's only style, a smell or a missing test.

**"Doesn't exist", "invalid", "can't work"**, about a syntax, an API, a version or a model: agree only after running something that proves it: your knowledge has an end date, and so has every reviewer's. No proof, and green tests say otherwise → push back.

### 4. Pushbacks

None → just go on. Otherwise show each before you edit: the claim, its evidence, why you disagree, what you suggest. Don't wait: fix the rest. Its `Pushed back:` line in the commit and the summary is what the next `/pr-review` weighs. The user can overrule one at any time.

- A pushback that turns on what the user meant (asked for, or out of scope?) is a blocker question. Record it with the plan's open questions, as raised by `fix-pr-review`, and on the summary's `Blocker questions:` line, which a calling skill reads. Don't settle it yourself; go on with the others.
- A `clarify` row stays unapplied and goes in the summary with what you need to know. If the answer decides whether the change does what the user wants, it's a blocker question.

You agreed with a finding and it turns out wrong → a pushback, not a quiet drop.

### 5. Fix

The most important first, each at its root cause. A change in behaviour starts with a failing test (`/tdd`). Never loosen or delete a test to clear a finding; replace a wrong one with one that checks the real behaviour, and say so in the commit. No shims, flags or unrelated cleanup.

### 6. Verify

Run the repository's own checks: build or typecheck, tests, lint, and e2e when the change touches what it covers. A kind it doesn't have is `n/a`. **Read each one's exit code**, and never pipe a check through `tail`, `head` or `grep`, which hides a failure. Red → fix the cause; never commit on red. Auto-fix commands only where the user or the repository's instructions allow them.

### 7. Commit

Run `sh <this skill>/../git-commit/scripts/ready.sh`. A `STOP` → do what [`/git-commit`](../git-commit/SKILL.md) says about it. `ready to commit` → one commit for this round through `/git-commit`, of the files you changed; `git-master` commits only the listed paths and stages nothing else.

The body names the round and the main fixes, plus one line per pushback: `Pushed back: <file:line> — <finding> — <reason>`. Describe a finding marked `(security)`, here and in the PR, in neutral words that don't show the hole.

Then, when this work has a request log, run `~/.config/devkit/bin/devkit-requests` (a fixer subagent skips it).

**`nothing to commit`** → no empty commit and no push: the head didn't move, so another review would only repeat this one. Called by a skill that runs the loop (`/afk-merge`) → print the summary and return to it. Otherwise:

- A blocker question you raised is still open → print the summary and end the turn with it, even after a PASS. With the no-block override (`pr-review` **Questions**), write your pick as its `assumed:` line and go on.
- **The review was a PASS** → go on to `/merge-pr`, if the request goes that far.
- **The review was a FAIL** → put it to the user and end the turn. They can accept a finding by name, overrule a pushback, or scope one down.

### 8. Push

Push to the PR's branch, never with `--force` or `--no-verify`. Rejected → stop and show it; don't rebase or merge yourself. Print the summary. Then:

- Called by `/afk-merge` → return to it.
- A blocker question you raised is still open → end the turn with it, or go on under the override as in step 7.
- Otherwise the enclosing request decides: asked only for this round, end here; on the way to a merge, don't end the turn: go back to `/pr-review`.

The summary, one item per line. It gets pasted into other sessions, so it never starts with a slash command:

```
PR #<n> — Fix-Review summary

Reviews reconciled: <N>  (<sources>)
Findings: <total> — applied <a> / pushed back <p> / deferred <d> / to clarify <c> / skipped per user <s>
Pushed back: <file:line — finding — reason> | none
Deferred: <file:line — finding> | none
To clarify: <file:line — finding — what you need to know> | none
Blocker questions: <the question> | none
Commit: <sha> <subject> | none
Pushed: <branch> → origin | none
Build: ✓   Test: ✓   Lint: ✓   E2E: ✓ | n/a
Open: <PR url>
```
