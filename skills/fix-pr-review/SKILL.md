---
name: fix-pr-review
description: Reconcile and apply fixes from my own /pr-review output plus any external PR reviews. External reviews are optional — with none pasted, it operates on the internal /pr-review findings alone. Scrutinizes findings, voices pushback only when warranted, applies the rest end-to-end (edits → build → test → commit → push).
---

# Fix PR Review

No `model:` pin — this skill inherits the session model. See `docs/adr/0001-no-model-pin-in-skill-frontmatter.md` for why pinning a non-Opus model breaks in 1M-context sessions.

Companion to `/pr-review`. After I've run `/pr-review` myself — and optionally pasted back one or more **external** PR reviews (Codex, Antigravity, another Claude, a human reviewer's structured comment block) — this skill reconciles whatever review input is present, applies the fixes, and pushes the updated branch. External reviews are optional; with none, it works from the internal `/pr-review` output alone.

```
/plan-feature or /plan-implementation  →  /implement (opens the PR)  →  /pr-review (mine + optional external)  →  /fix-pr-review
```

## Inputs

The internal `/pr-review` output is **required**; external reviews are **optional**.

1. **My own `/pr-review` output** (required): assumed already present earlier in this conversation. Find it in scrollback. If it is genuinely not in context, say so plainly and stop — do not fabricate one and do not silently skip the reconcile step. Ask the user to run `/pr-review` first or to paste it.
2. **External review(s)** (optional): the user may paste one or more external reviews (Codex, Antigravity, another Claude, a human reviewer's structured comment block) in the same message that invokes `/fix-pr-review`. Treat every block of review-shaped text in that message as external review input. Multiple reviewers raising the same point independently is strong signal — reconcile all of them.

If no external review is pasted, this skill is **not** a no-op: it operates on the internal `/pr-review` findings alone, and every guideline below (reconcile, pushback threshold, apply, verify) applies to those findings. Only stop if **neither** the internal `/pr-review` output nor any external review is in context.

## Branch protection

NEVER commit or push to `main`, `production`, or another protected branch. If `git rev-parse --abbrev-ref HEAD` returns one of these, stop and surface the situation. Only proceed on a protected branch if the user EXPLICITLY instructs you to in this message.

## Open questions are not findings

A review's questions are for the user. This skill never answers one, never picks an option, and never rewords or deletes an entry in the plan's open questions. A blocker question fails the review until the user answers it (see `pr-review`'s **Questions**); no fix here clears it.

It may record the review's questions in the plan, where the plan keeps its open questions, and nowhere else. The block below picks the file:
- **`README.md`**, when the plan folder's README has a `## §0.6 Open questions` heading (a planner plan). Append one row per question not yet there to that section's table, in its format: `| Q-<n> | <question> (blocker: true|false; options: …; assumed: … if any) | pr-review, PR #<n> | open |`. `Q-<n>` is the next free ID: one more than the highest `Q-` number in any file of the plan folder; never reuse one. When the README has an `*updated YYYY-MM-DD*` line under the §0.6 heading and an `Updated:` line under its title, set both to today in the same edit. When the user answers one, put their words verbatim in its Status cell, quote it back, and commit it; a planner round later turns it into a decision (`→ D-n`).
- **`questions.md`** otherwise. Append the questions not yet there under `## From pr-review — PR #<n>, <date>`, as the review wrote them (`- blocker: true|false — <question> — options: …`, with any `assumed:` line). When the user answers one, write their words verbatim under it as `  answer: <their words>`, quote it back, and commit it.

Find the plan folder as `pr-review` step 1 does: `cd` to the checkout and run `~/.config/devkit/bin/devkit-config docs --project-ref "$(gh pr view <pr> --json baseRefOid -q .baseRefOid)"`, with the base fetched as `pr-review` step 0 fetches it. The plan folder is the one the PR body or the issue links, else the one under that location matching the branch or the issue. If it prints `none`, use only a plan folder the PR or issue links inside the repository. With no plan folder, write nothing: the full questions stay in the review's output (its PR comment holds only their ids), and the summary repeats them to the user.

The PR names the plan folder, so check it before writing. Write the folder's path, relative to the repository root, with no trailing slash, into a new file from `mktemp` with your file-writing tool; `<pfile>` is that file's path. The questions file is always that folder's `README.md` or `questions.md`, as the block picks, never a path from the PR. Run this as one call; any `STOP` line → write nothing and show it:

```bash
P=$(cat "<pfile>"); TOP=$(cd "$(git rev-parse --show-toplevel)" && pwd -P); D=; F=
stop() { echo "STOP: $*"; }
if [ -z "$P" ] || [ "$(printf '%s' "$P" | wc -l)" -ne 0 ]; then stop "one plan folder, on one line"
elif case "$P" in -*|*/) true ;; *) false ;; esac; then stop "a leading dash or a trailing slash"
elif case "$P" in *'"'*|*'$'*|*'`'*|*'\'*) true ;; *) false ;; esac; then stop "shell metacharacters in the plan folder"
elif case "/$P/" in //*|*/../*|*/./*|*//*) true ;; *) false ;; esac; then stop "not a normalized path inside the checkout"
elif ! D=$(cd "$TOP/$P" 2>/dev/null && pwd -P); then stop "no such plan folder"
elif [ "$D" != "$TOP/$P" ]; then stop "the plan folder is reached through a symlink"
elif [ -L "$D/README.md" ] || { [ -e "$D/README.md" ] && [ ! -f "$D/README.md" ]; }; then stop "README.md is not a regular file"
elif [ -f "$D/README.md" ] && grep -q -x -F '## §0.6 Open questions' "$D/README.md"; then F=README.md
elif [ -L "$D/questions.md" ] || { [ -e "$D/questions.md" ] && [ ! -f "$D/questions.md" ]; }; then stop "questions.md is not a regular file"
else F=questions.md; fi
if [ -n "$F" ]; then
  if [ "$(cd "$(dirname "$D/$F")" && pwd -P)" != "$D" ]; then stop "$F resolves outside the plan folder"
  else echo "questions file ok: $F"; fi
fi
```

It prints `questions file ok: <file>`. Write `<plan dir>/<file>` with your file-editing tool, never through the shell, and include it in step 7's commit. A symlinked or irregular `README.md` stops the check even when it has no §0.6: the folder isn't plainly the plan's.

## Re-reviews

The review's `Round:` line says which kind this is (see `pr-review` **Re-reviews**).

- **First review:** fix everything worth fixing, small things included. It's cheap, and a PR fixed after one review beats deferring work and adding overhead to come back for it. The one exception is a finding the review marks `(accepted)`: the user deferred it, so it stays deferred.
- **Re-review:** it's case by case. Every serious finding is fixed, or pushed back with a reason. The items under `Minor (deferrable):` are yours to judge:
  - If the PR is merge-ready and what's left is minor, defer the rest and let it merge.
  - If the review exposed many small, cheap items worth fixing before work continues, fix them in this round.
  - The more rounds have run, the less the main path should wait on minor items.

A deferred item gets the verdict `defer` in the findings table, and the report names each one. Nothing else records it: the next review re-checks the previous one, so a deferred item stays on its `Minor (deferrable):` list, and `merge-pr` files that list as one follow-up issue after the merge. A first review's findings are never deferred, except one the review marks `(accepted)`.

## Process

### 1. Read everything before deciding anything

If the review's verdict is `FAIL (peer shortfall)`, report that first: no fix round meets a peer count, so the re-review will fail the same way until a peer is available or the tier changes. Fix the listed findings only if the user asks. The same goes for a FAIL that only the security check holds: `Security: incomplete`, or a pushed secret nobody has replaced. No commit clears either.

- Re-read the diff of the open PR in full (`gh pr diff <pr>`), not just the files a finding cited. A review — external or your own `/pr-review` — points at specific lines; you see the touched files in full, and that often resolves whether a finding is real.
- Read every file referenced by any finding in full. Do not act on a finding from a snippet.
- If the PR closes an issue, re-read the issue and the parent PRD. The PRD is the contract — a finding that pushes scope beyond the PRD is itself suspect.
- **Project rules.** The review's `Full review: <run>/final.md` line names its run directory. Read `<run>/rules.md` from that same directory: those are the rules the review applied. Never pick a rules file by PR number alone; another repo's PR can share the number. If the review names no run directory or its `rules.md` is gone, run:

  ```
  ~/.config/devkit/bin/devkit-config review-rules --project-ref "$(gh pr view <pr> --json baseRefOid -q .baseRefOid)"
  ```
  That is the PR's base commit, fetched as `pr-review` step 0 fetches it.
  - If it prints instructions, follow them exactly; they are the project rules the findings are judged against.
  - If it prints `# source: default` and nothing else, there are no project rules beyond the repo's own `CLAUDE.md` / `AGENTS.md` and recorded decisions.
  - If the body is `none`, project rules are switched off; judge against the repo's instructions and recorded decisions only.
  - If it fails (exit 2), stop and show the error.

### 2. Build the unified findings table

Merge findings from all reviews into one list. With only the internal `/pr-review` output and no external review, this table is simply those findings (single source) — the scrutiny in step 3 still applies; internal findings are input, not a mandate. For each finding capture:

- **Source(s)**: which reviewer(s) raised it. Two reviewers raising the same point independently is strong signal.
- **Claim**: what the reviewer says is wrong.
- **Evidence**: file + line(s) the claim points at.
- **Verdict** (yours, after scrutiny): `agree` / `pushback` / `clarify`, or on a re-review `defer` for a minor item, and on any review `defer` for a finding marked `(accepted)` (see **Re-reviews**).
- **Root cause** (if `agree`): the underlying reason, not just the symptom. Fixing the symptom without naming the cause produces hand-wave fixes.

Deduplicate. If two reviewers describe the same issue at different abstraction levels, collapse into one row.

### 3. Decide pushback per finding — narrow threshold

**Default to fix.** Voice pushback only when the cost of complying is real and the finding has a defect.

Pushback is warranted when:

- The reviewer **misread the code**. The claim is factually wrong against the file as it exists.
- Complying would **regress documented behavior** (a test, an ADR decision, or an explicit PRD line).
- Complying would **violate a project rule**: an architecture rule, a recorded decision (`D-n`), or a rule from `review-rules` (see **Project rules** in step 1).
- The change is **out of PRD scope** and would meaningfully expand the PR. Flag rather than silently absorb.
- The reviewer **disagrees with itself** across two findings, or with the other reviewer, and choosing one side has consequences.
- The "issue" is **intentional** per a comment, ADR, or recent decision in conversation.

Pushback is NOT warranted for:

- Style, naming, ordering, or formatting nits.
- Coverage gaps on a first review — add the test.
- Smells from the `adversarial-reviewer` rubric (patch, wrapper, duplicate, hand-wave, hidden mock, architecture-conformance, coverage) on a first review. These are fix-targets; that's why they're listed. On a re-review they may be deferred (**Re-reviews**).
- "Could be cleaner" suggestions that don't change behavior. If the suggestion is reasonable and small, just apply it.
- Disagreement between two reviewers on a stylistic call. Pick one and move on.

**Empirical-verification gate (non-existence / invalidity claims).** Any finding asserting a **syntax error**, **doesn't exist / nonexistent**, **invalid API/model/version**, or **can't import / can't work** gets verdict `agree` ONLY after you prove it by tool execution (`py_compile`/compiler, run the snippet, run the cited test). You have a training cutoff; current reality is past it — never agree to such a claim from training knowledge. If the claim is unverifiable AND contradicted by a green test suite (the module already imported to run those tests), the verdict is `pushback (reviewer misread — verified valid)`, not `agree`. Reviewers (Codex, Antigravity, sub-agent, you) sharing the same stale cutoff is not corroboration. A model name the author wrote or that lives in the codebase is assumed real.

If after scrutiny **every** finding either resolves to `agree` or is a trivially addressable nit, **do not pre-announce pushbacks just to look thorough.** Skip the pushback section and proceed to fixes.

### 4. Record pushbacks — only if non-empty

If and only if the unified table contains `pushback` rows, write them out **before** any edits, in this shape:

```
Pushback on N finding(s):

1. [Reviewer(s)] — [one-line claim]
   Evidence reviewer cited: <file:line>
   Why I'm pushing back: <root reason — misread / regression / ADR violation / out-of-scope / etc.>
   Recommendation: <skip | partially apply scoped to X | escalate to follow-up issue>

2. ...
```

A pushback doesn't wait for the user. Show the block, leave each pushed-back finding unapplied, and go on to step 5 with the rest. Each one is recorded where the next review reads it: a `Pushed back:` line in the commit (step 7) and in the summary (step 8). The next `/pr-review` weighs it: a reviewer who still disagrees raises the finding again, with your reason in front of them.

A pushback that turns on what the user meant (is this out of scope, or was it asked for?) is a blocker question, not a pushback. Record it in the plan's open questions as **Open questions are not findings** says for a review's questions, marked `blocker: true` and raised by `fix-pr-review`; with no plan folder it goes in the summary. Either way it is also listed on the summary's `Blocker questions:` line, which is what a calling skill reads. Go on with the other findings meanwhile, and never settle it yourself; the one exception is the `assumed:` pick steps 7 and 8 record where the no-block override is set. Steps 7 and 8 end the turn on it.

A `clarify` row is a smaller question about the finding itself: leave it unapplied, list it in the summary with what you need to know, and treat one whose answer decides whether the change meets the user's intent as a blocker question.

The user can overrule a pushback at any point: "apply anyway", or scope it down ("apply just the rename, not the refactor"). Apply their decision.

If the table contains zero `pushback` rows, do not produce this section at all. Move directly to step 5 with a one-line summary like: `Reconciled N findings across M reviews — no pushback. Applying fixes.`

### 5. Apply fixes

For each `agree` finding, in order from most-load-bearing to least:

- **TDD by default for non-trivial fixes.** If a fix changes runtime behavior or adds a code path, write the failing test first (RED), then the minimum change to make it pass (GREEN). Use the `/tdd` skill discipline. Skip TDD only for: pure renames, comment/doc edits, dead-code removal, and visual-only frontend tweaks.
- Fix the **root cause**, not just the line the reviewer pointed at. If two findings share a cause, one fix covers both.
- Do **not** loosen or delete tests to make a finding go away. If a test was wrong, replace it with one that verifies the actual behavior and call out the swap explicitly in your commit message.
- Do **not** introduce backwards-compat shims, feature flags, or "// removed" tombstones for code you delete in this round. Just delete.

### 6. Verify

Run the repository's configured verification gates before commit. Detect them from project files instead of assuming a package manager:

1. Read the repo instructions (`CLAUDE.md`, `AGENTS.md`, README, package scripts, Makefile, pyproject, etc.) for required build/test/lint commands.
2. Prefer the repo's broadest cheap deterministic gates: build/typecheck, unit/integration tests, then lint/format checks.
3. If the repo has no configured gate for a category, mark it `n/a` in the final summary instead of inventing one.
4. Run e2e only when the change touches request-path code, query shape, env wiring, browser behavior, or another path the repo instructions say requires e2e.

**Read each gate's exit code, not just its tail.** Never pipe a pass/fail gate through `tail`/`head`/`grep` (e.g. `biome check . | tail -2`) — a pipeline's exit status is the last command's, so `tail` returns 0 and a non-zero gate failure is swallowed while the trimmed output looks clean. Run gates unpiped, or make the status explicit (`cmd && echo PASS || echo "FAIL exit=$?"`, or append `; echo "exit=${PIPESTATUS[0]}"`). `build`/`test` shout on failure even when piped; `lint`/format and any tool whose failure is just a non-zero exit + a one-line summary are the silent ones — and they are exactly the gates this skill re-runs after a fix.

If any gate fails, fix the failure (root cause, not by neutering the test) and re-run the relevant gate. Do not commit on red. Run auto-fix commands only when the user has authorized auto-fixes or the repo instructions explicitly make them part of the normal workflow.

### 7. Commit

First, before dispatching `git-master` or the fallback, run this check. It stops on anything already staged and on a merge, cherry-pick, revert or rebase in progress (a multi-commit cherry-pick or revert until its sequence ends), the same list git-commit checks, whichever path commits:

```bash
OP=""
for f in MERGE_HEAD CHERRY_PICK_HEAD REVERT_HEAD sequencer rebase-merge rebase-apply; do
  [ ! -e "$(git rev-parse --git-path "$f")" ] || OP="$OP $f"
done
if [ -n "$OP" ]; then printf 'STOP: a git operation is in progress (%s); finish or abort it first\n' "${OP# }"
elif [ -n "$(git diff --cached --name-only)" ]; then echo "STOP: something else is already staged:"; git diff --cached --name-only
else echo "ready to commit"
fi
```

On `ready to commit`, commit through the **`/git-commit` skill**: it dispatches the `git-master` subagent, or, where that agent can't be dispatched (Codex, Antigravity, an install without it), you commit yourself with its *Without git-master* block, which runs the branch, staging and attribution checks and unstages after a failed commit. One commit covering this review round, limited to the files you changed. Their names can come from the PR, so they never go into a command line: write them into a `<list>` file, as that block says. Hand `git-master` the same list and tell it to commit only the listed paths, as a path-limited commit, and never to stage anything else.

A `STOP` → act on it as git-commit says. The plan's questions file (`README.md` or `questions.md`) is included only when you wrote to it (see **Open questions are not findings**). Conventional commit format. No AI watermarks, no `Co-Authored-By: Claude` lines, no bot attributions. Match the branch prefix to the commit prefix (`fix/*` → `fix:`, `feat/*` → `feat:`).

Commit message body should reference the review round and the load-bearing fixes — not enumerate every line touched. Example body line: `Addresses Codex + self-review on PR #N: dedup snapshot lookup, plug missing 404 path, add cascade-cycle test.` Add one line per finding pushed back on, `Pushed back: <file:line> — <finding> — <reason>`: the next re-review reads them from the commits, which survive a `/compact` where this conversation doesn't. A finding marked `(security)` is described there, and in the PR, in neutral words that don't show the hole.

When this work has a request log, run its check after the commit, `~/.config/devkit/bin/devkit-requests`, and give each message it prints a row or a place on its `Not requests` line: a long review is where a request gets lost. A fixer subagent skips this.

If `/git-commit` reports nothing to commit, don't create an empty commit, and don't push. The head didn't move, so the review still stands and another review of it would only repeat this one. First, when step 4 raised a blocker question that is still unanswered, print the summary (step 8's block, with `Commit:` and `Pushed:` as `none`) and end the turn with that question, whatever the verdict: the old PASS doesn't cover it. Under the no-block override (`pr-review` **Questions**), record your pick as its `assumed:` line and go on. Otherwise:

- **The review was a PASS** (what was left was deferred or pushed back): when the enclosing request reaches the merge, go on to `/merge-pr`.
- **The review was a FAIL** and nothing changed (every finding that failed it was pushed back, or an agreed fix turned out to change nothing): no fix can clear it and no commit carries your reasons, so put it to the user and end the turn. They can accept a finding by name (the next review then lists it as accepted, and can pass), overrule a pushback, or scope one down.

Called by a skill that runs the loop itself (`/afk-merge`), do none of these: print the summary and return to it, and its loop decides.

### 8. Push

Push the new commit(s) to the remote tracking branch. This updates the open PR. No `--force`, no `--no-verify`. If the push is rejected (remote has commits the local branch doesn't), stop and surface the situation — do not auto-rebase or auto-merge.

After push, output a one-block summary. Then the enclosing request decides, as it does in `/pr-review`: asked only to fix this round, end with the summary; as a step of getting a change merged, don't end the turn, and go back to `/pr-review` for the re-review. Two exceptions. When step 4 raised a blocker question that is still unanswered, end the turn with that question after the summary: a re-review can't answer it, and would only fail on it. Under the no-block override, record your pick as its `assumed:` line and go back to the review. And when a skill that runs the loop called this one (`/afk-merge`), return to it: its loop starts the next review.

```
PR #<n> — Fix-Review summary

(Do not include any leading slash-command token like `/fix-pr-review` in this output. The user pastes summary output back into other sessions and a leading slash would be re-interpreted as a skill invocation.)

Reviews reconciled: <N>  (<sources>)
Findings: <total> — applied <a> / pushed back <p> / deferred <d> / to clarify <c> / skipped per user <s>
Pushed back: <file:line — finding — reason, one per line | none>
Deferred: <file:line — finding, one per line | none>
To clarify: <file:line — finding — what you need to know, one per line | none>
Blocker questions: <the question, one per line | none>
Commit: <sha> <subject>
Pushed: <branch> → origin
Build: ✓   Test: ✓   Lint: ✓   E2E: ✓ | n/a
Open: <PR url>
```

## Anti-patterns in this skill

- **Rubber-stamping the reviewer.** No review is authoritative — external reviews *and* your own `/pr-review` output are input, not mandates. A confident-sounding finding can still be wrong. Read the file before agreeing, even when the finding is your own.
- **Manufacturing pushback.** Pushing back on every review to look critical is the same failure mode as rubber-stamping, mirrored. If everything resolves to `agree`, that's fine — say so and fix.
- **Symptom-fixing.** Editing exactly the line the reviewer pointed at without understanding the root cause. The fix often belongs one or two layers up.
- **Patch-test cheating.** Loosening an assertion or deleting a test because the new behavior makes it red. The test was either right (your fix is wrong) or already bad (replace it, don't quietly mutate it).
- **Stacking unrelated cleanups.** This commit addresses the review round. Don't fold in refactors, dependency bumps, or drive-by renames the reviewer didn't raise. Open a separate branch for those.
- **Hard-coding verification commands.** This skill is global. Do not assume `pnpm`, Jest, Vitest, Biome, or e2e scripts exist. Detect and run the repo's actual gates.
- **Silent stance flips.** If during fixes you discover the reviewer was wrong on something you initially marked `agree`, make it a recorded pushback (step 4: the `Pushed back:` line and the summary), and don't silently downgrade it to `skip` mid-implementation.
