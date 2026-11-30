---
name: fix-pr-review
description: Reconcile and apply fixes from my own /pr-review output plus any external PR reviews. External reviews are optional — with none pasted, it operates on the internal /pr-review findings alone. Scrutinizes findings, voices pushback only when warranted, applies the rest end-to-end (edits → build → test → commit → push).
---

# Fix PR Review

No `model:` pin — this skill inherits the session model. See `docs/adr/0001-no-model-pin-in-skill-frontmatter.md` for why pinning a non-Opus model breaks in 1M-context sessions.

Companion to `/pr-review`. After I've run `/pr-review` myself — and optionally pasted back one or more **external** PR reviews (Codex, Antigravity, another Claude, a human reviewer's structured comment block) — this skill reconciles whatever review input is present, applies the fixes, and pushes the updated branch. External reviews are optional; with none, it works from the internal `/pr-review` output alone.

```
/grill-me  →  /write-a-prd  →  /prd-to-issues  →  /tdd  →  /pr  →  /pr-review (mine + optional external)  →  /fix-pr-review
```

## Inputs

The internal `/pr-review` output is **required**; external reviews are **optional**.

1. **My own `/pr-review` output** (required): assumed already present earlier in this conversation. Find it in scrollback. If it is genuinely not in context, say so plainly and stop — do not fabricate one and do not silently skip the reconcile step. Ask the user to run `/pr-review` first or to paste it.
2. **External review(s)** (optional): the user may paste one or more external reviews (Codex, Antigravity, another Claude, a human reviewer's structured comment block) in the same message that invokes `/fix-pr-review`. Treat every block of review-shaped text in that message as external review input. Multiple reviewers raising the same point independently is strong signal — reconcile all of them.

If no external review is pasted, this skill is **not** a no-op: it operates on the internal `/pr-review` findings alone, and every guideline below (reconcile, pushback threshold, apply, verify) applies to those findings. Only stop if **neither** the internal `/pr-review` output nor any external review is in context.

## Branch protection

NEVER commit or push to `main`, `production`, or another protected branch. If `git rev-parse --abbrev-ref HEAD` returns one of these, stop and surface the situation. Only proceed on a protected branch if the user EXPLICITLY instructs you to in this message.

## Open questions are not findings

`<plan>/questions.md` holds the user's questions. This skill never answers one itself and never resolves, rewords or deletes an entry. It writes there in two cases only:
- **A review's new questions.** When the review's `## Questions for the human` lists open questions not yet in the file, append them under `## From pr-review — PR #<n>, <date>`, each as `- <question> — options: <a> / <b> (raised by <source>)` followed by an indented `  answer:` line left empty.
- **The user's answer.** When the user answers one, in this conversation or by pointing at their answer, write it verbatim after that entry's `answer:`, quote it back, and commit it.

The next `/pr-review` lists an entry with a non-empty `answer:` as answered, and `merge-pr` merges only on a review with no open question.

Find the plans location as the base branch says: `cd` to the checkout, then run `~/.config/devkit/bin/devkit-config docs --project-ref "$(gh pr view <pr> --json baseRefOid -q .baseRefOid)"`, with the base fetched as `pr-review` step 0 fetches it. If it prints `none`, or the plan folder doesn't exist in this checkout, write nothing: the questions stay in the PR comment the review posted, and the summary says so.

The PR names the plan folder, so check the file before writing it. Write its path, relative to the repository root, into a new file from `mktemp` with your file-writing tool; `<qfile>` is that file's path. Run this as one call; any `STOP` line → write nothing and show it:

```bash
Q=$(cat "<qfile>"); TOP=$(cd "$(git rev-parse --show-toplevel)" && pwd -P)
[ "$(wc -l < "<qfile>")" -le 1 ] || echo "STOP: one path only"
case "$Q" in *'"'*|*'$'*|*'`'*|*'\'*) echo "STOP: shell metacharacters in the path" ;; esac
case "/$Q/" in //*|*/../*|*/./*) echo "STOP: not a normalized path inside the checkout" ;; esac
D=$(cd "$TOP" && cd "$(dirname "$Q")" 2>/dev/null && pwd -P) || echo "STOP: no such plan folder"
case "$D/" in "$TOP"/*) ;; *) echo "STOP: the plan folder resolves outside the checkout" ;; esac
[ ! -L "$TOP/$Q" ] && { [ ! -e "$TOP/$Q" ] || [ -f "$TOP/$Q" ]; } || echo "STOP: questions.md is not a regular file"
```

Then append with your file-editing tool, never through the shell, and include the file in step 7's commit.

## Process

### 1. Read everything before deciding anything

If the review's verdict is `FAIL (peer shortfall)`, report that first: no fix round meets a peer count, so the re-review will fail the same way until a peer is available or the tier changes. Fix the listed findings only if the user asks.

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
- **Verdict** (yours, after scrutiny): `agree` / `pushback` / `clarify`.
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
- Coverage gaps — add the test.
- Smells from the `adversarial-reviewer` rubric (patch, wrapper, hand-wave, hidden mock, architecture-conformance, coverage). These are fix-targets; that's why they're listed.
- "Could be cleaner" suggestions that don't change behavior. If the suggestion is reasonable and small, just apply it.
- Disagreement between two reviewers on a stylistic call. Pick one and move on.

**Empirical-verification gate (non-existence / invalidity claims).** Any finding asserting a **syntax error**, **doesn't exist / nonexistent**, **invalid API/model/version**, or **can't import / can't work** gets verdict `agree` ONLY after you prove it by tool execution (`py_compile`/compiler, run the snippet, run the cited test). You have a training cutoff; current reality is past it — never agree to such a claim from training knowledge. If the claim is unverifiable AND contradicted by a green test suite (the module already imported to run those tests), the verdict is `pushback (reviewer misread — verified valid)`, not `agree`. Reviewers (Codex, Antigravity, sub-agent, you) sharing the same stale cutoff is not corroboration. A model name the author wrote or that lives in the codebase is assumed real.

If after scrutiny **every** finding either resolves to `agree` or is a trivially addressable nit, **do not pre-announce pushbacks just to look thorough.** Skip the pushback section and proceed to fixes.

### 4. Voice pushbacks — only if non-empty

If and only if the unified table contains `pushback` rows, present them to the user **before** any edits, in this shape:

```
Pushback on N finding(s):

1. [Reviewer(s)] — [one-line claim]
   Evidence reviewer cited: <file:line>
   Why I'm pushing back: <root reason — misread / regression / ADR violation / out-of-scope / etc.>
   Recommendation: <skip | partially apply scoped to X | escalate to follow-up issue>

2. ...
```

Then STOP and wait for user decision on the pushback rows. The user can override ("apply anyway"), accept the pushback ("skip"), or scope down ("apply just the rename, not the refactor"). Apply their decision, then proceed.

The pushback gate halts execution even under auto mode — pushback means user input is required, by design. Do not "optimize" the gate away. If the user tells the skill to proceed without addressing pushback rows individually (e.g. "just go" / "do the rest"), treat each unaddressed pushback row as `skip` (accepted) and move on.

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

Use the **`/git-commit` skill** (which dispatches the `git-master` subagent). One commit covering this review round, limited to the files you changed. Their names can come from the PR, so they never go into a command line: write them, one per line, into a new file from `mktemp` with your file-writing tool, then run `GIT_LITERAL_PATHSPECS=1 git add --pathspec-from-file="<list>"` and commit with the same `GIT_LITERAL_PATHSPECS=1` and `--pathspec-from-file="<list>"`, so nothing else already staged rides along. If `git diff --cached --name-only` lists any other path first, stop and ask the user about it. `<plan>/questions.md` is included only for the questions or answers you wrote (see **Open questions are not findings**). Conventional commit format. No AI watermarks, no `Co-Authored-By: Claude` lines, no bot attributions. Match the branch prefix to the commit prefix (`fix/*` → `fix:`, `feat/*` → `feat:`).

Commit message body should reference the review round and the load-bearing fixes — not enumerate every line touched. Example body line: `Addresses Codex + self-review on PR #N: dedup snapshot lookup, plug missing 404 path, add cascade-cycle test.`

If `/git-commit` reports nothing to commit (e.g. all findings resolved to pushback and the user accepted), stop here. Don't create empty commits.

### 8. Push

Push the new commit(s) to the remote tracking branch. This updates the open PR. No `--force`, no `--no-verify`. If the push is rejected (remote has commits the local branch doesn't), stop and surface the situation — do not auto-rebase or auto-merge.

After push, output a one-block summary:

```
PR #<n> — Fix-Review summary

(Do not include any leading slash-command token like `/fix-pr-review` in this output. The user pastes summary output back into other sessions and a leading slash would be re-interpreted as a skill invocation.)

Reviews reconciled: <N>  (<sources>)
Findings: <total> — applied <a> / pushed back <p> / skipped per user <s>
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
- **Silent stance flips.** If during fixes you discover the reviewer was wrong on something you initially marked `agree`, stop, surface it, and reconcile — don't silently downgrade it to `skip` mid-implementation.
