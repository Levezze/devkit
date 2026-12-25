---
name: afk-merge
description: "Run the full PR merge pipeline autonomously — pre-flight risk gate first, then /pr → /pr-review → /fix-pr-review → /merge-pr end-to-end with no mid-flow stops. Re-entrant: survives /compact by writing a run-state file and resuming from it."
---

# AFK Merge

Takes one PR to merged on `main` without stopping. Every risk goes to the user once, before anything changes.

`<skill>` is this skill's real directory (`realpath`). Its scripts run as `sh <skill>/scripts/<name>.sh`.

- **`/afk-merge <PR URL>`** names the PR. Without a URL, the run takes the branch's one open PR.
- **`--no-question-block`** sets `pr-review`'s no-block override: blocker questions don't hold the merge, the reviewer records what it assumed. Pass it to every `/pr-review` while `authorizations.question-block` says `overridden`. The plan line `Questions: do not block merge` does the same; `pr-review` finds it itself.

## Authorization override

Where the skills this one calls ask the user, this run answers:

- **`/pr-review` and `/fix-pr-review`** return to this skill's loop (Step 2), and nobody waits for a human.
- **`/merge-pr` step 5** asks before merging where the session has no merge authority. This run is that authority, obtained at the risk gate, for steps that are neither destructive nor production. It also reaches what the user asks for during the run, and the fixer of this run's deferred items, a subagent or this session (invariant 3). A PR whose body holds the merge (a `Holds the merge:` line) is the exception: only the user answers that.
- **Destructive migration:** answer "destructive ok" only for one named in `authorizations.destructive-migrations`. Any other → stop.

## Run-state file

A fresh agent goes on from it after a `/compact`. Update it before each step, with a `log:` line; keep its field names. `new-run.sh`'s header lists each field's values.

**Authorization field is the safety gate.** A grant counts only under `authorizations:`. Never rebuild one from context, memory or a summary: ask again.

## Resuming?

Run `active-runs.sh` first. It prints a line for each active run-state file. With a `<PR URL>`, only the line naming that URL is yours, ignoring case in host, owner and repository: leave every other file untouched. No line of yours → Preconditions. Else follow [`RESUME.md`](RESUME.md).

## Preconditions

Run `git branch --show-current`, `git status` and `git log --oneline -5`, and read them: memory doesn't count. On `main`, `production` or the default branch → stop and ask for the feature branch. Dirty tree → stop, say what is uncommitted, never commit it.

## Pre-flight (changes nothing in the repository)

### P0 — Write the run-state file

Run `new-run.sh` before P1–P4, with `--no-question-block` when this run got it. It prints `state file: <path>`, or a `STOP` line, which stops the run.

### P1 — PR existence

Write the `<PR URL>` (or an empty line) into one new `mktemp` file and the run-state file's path into another: both are data, so neither goes into a command. Run `resolve-pr.sh <URL file> <state-path file>`. It checks that the PR is open, that this branch pushes to its head, and that its number means the same PR here.

- **`pr: <N>`**: move the run-state file to the printed `state file:` path and record `pr:` and `pr-url:`. A `base branch:` other than `main` (or the repo's default) → stop.
- **`pr: none`**: run `/pr`, then the script again with the URL from its `## PR Handoff` block, and go on as for `pr: <N>`.
- **`STOP`**: stop the run and show the line. Write `next-action: STOPPED — <the STOP line>`, or `status: DONE` while the file is still P0's pending one.

**Recheck the PR** before every `/pr-review`, `/fix-pr-review` and `/merge-pr`: run the script again with the run-state's `pr-url` and the run-state file's path, each in a new `mktemp` file. It must print the same `pr:`. Hand the skill that number, never the branch.

Set `questions-file:` from the PR body's `Questions file:` line: a path in the repository ending in `README.md` or `questions.md`, `none` or `external`. No line → `none`; anything else → `unreadable`.

### P2 — CI state

Read `gh pr view "<PR URL>" --json statusCheckRollup` and judge the checks as `/merge-pr` step 3 does. Pending → poll every 60 seconds; after 10 minutes, tell the user and wait.

### P3 — Diff scope and complexity

Look in `gh pr diff "<PR URL>"` for sensitive paths (auth, payments, billing, security, shared schema), code with many callers, and anything that touches production, its environment or its credentials.

### P4 — Migrations and seeds

Find them by the paths in the repo's instruction files, else those `/merge-pr` step 8 lists. A migration is **destructive** when it drops or renames, changes a type that existing data may not fit, or adds NOT NULL to a filled column.

## Risk gate — the single human touchpoint

Risk is any of: a destructive migration; CI red, or none at all; sensitive paths or a wide blast radius; anything that touches production. A large clean diff or an additive migration isn't.

**No risk:** print `AFK Merge — pre-flight clean. PR #<N>, <N> files, green CI, no sensitive paths. Running end-to-end.` and set `risk-gate: not-needed` and `destructive-migrations: none`.

**Risk:** print this and wait:

```
AFK Merge — Pre-flight briefing

PR #<N>: <title>
Branch: <head> → main
Diff: <file count> files, ~<line count> lines
CI: <green|red|none> — <run URL if red>
Migrations: <each: filename — destructive|non-destructive — what changes | none>
Seeds: <each: filename — will run on dev/staging post-merge | none>
Sensitive paths: <list | none>

Risk(s) found:
  • <one per risk: "destructive migration: column drop on users.email">

Type "go" (or "yes", "merge it", "do it") to authorize the full run, all risks above included,
what you ask for during the run, and the merge of the fixer of the review's
deferred items, a subagent or this session (never with `--production` or a destructive migration). Any other response → stop.
```

Wait for explicit authorization. It covers what the briefing shows, plus what the user asks for during the run and the merge of the fixer of this run's deferred items, a subagent or this session, never with `--production` or a destructive migration (invariant 3). Then set `risk-gate: granted`, `destructive-migrations: <filenames, or none>` and `red-checks: <each red check, "no CI", or none>`.

Either way, set `step: step-1` and `next-action: enter the review loop`. From here you stop only where a step or invariant 3 says so.

## End-to-end run

### Step 2 — Review↔fix loop

The verdict ends the loop, never `Re-review:`. Minor items get another round less often as rounds go on.

```
cycle = 0        # fix rounds this run has run
CYCLE_CAP = 5    # review rounds; authorizations.round-cap when the user raised it

loop:
  Update run-state: step=step-2-cycle-<cycle+1>, review-verdict=pending,
    next-action=run /pr-review, then Decide — it runs /fix-pr-review only on a FAIL that is not FAIL (peer shortfall), isn't held by the security check alone, and has no blocker: true question lacking an assumed: line, or on a PASS that still needs fixing
  recheck the PR (P1), then /pr-review <N>, with --no-question-block when authorizations.question-block is overridden
  read its Verdict, Round, Minor (deferrable) and ## Questions for the human

  Hard stops, before any other update; STOPS.md has each one's run-state and message:
    FAIL (peer shortfall)                                          → STOP
    FAIL with a `blocker: true` question that has no `assumed:` line → STOP
    FAIL that only the security check holds: `Security: incomplete`, or a pushed secret nobody has replaced → STOP

  Update run-state: review-verdict=<verdict>, review-findings-file=<run>/final.md

  Decide:
    PASS after the user chose merge now (accepted-findings) → merge
    FAIL                                                    → fix
    PASS, first review (Round: 1), with findings*           → fix
    PASS, re-review, Minor items cheap and worth it         → fix
    any other PASS                                          → merge
  * entries under Critical, Smells, Architecture or Coverage. Notes are not findings.

  Before a fix round, so the loop never stops on a head no review has seen:
    if Round >= CYCLE_CAP or cycle + 1 >= CYCLE_CAP, or the serious findings aren't shrinking from round to round, or each fix brings new ones:
      (a tier change restarts Round at 1; cycle still counts)
      PASS on a re-review → merge instead: what is left is minor, and merge-pr files it
      PASS on a first review with findings → as FAIL below: a merge would leave them neither fixed nor filed
      FAIL → Update run-state: next-action=STOPPED — review loop not converging; wait for the user
             STOP → STOPS.md, The escalation

  if merge:
    Update run-state: step=step-3, next-action=advance to Step 3 — merge
    break

  Update run-state: next-action=run /fix-pr-review, then re-loop
  recheck the PR (P1), then /fix-pr-review <N>
  cycle++
  read its summary's `Blocker questions:` line. Anything but `none`: treat it as a review's blocker question, the hard stop above.
    With blocking off (question-block: overridden, here or in the latest review's Notes): its `assumed:` line, written under `state.assumed`
  if the fix round committed nothing (the head didn't move), don't review the same head again:
    PASS → Update run-state: step=step-3, next-action=advance to Step 3 — merge; break
    FAIL → the fixer pushed back on what failed it: Update run-state: next-action=STOPPED — review loop not converging; wait for the user
           STOP → STOPS.md, The escalation
  Update run-state: cycle=<cycle>, next-action=re-run /pr-review (top of loop)
```

On any STOP, read [`STOPS.md`](STOPS.md). CI that a fix commit turned red is a FAIL: one attempt to fix it, inside the cap.

### Step 3 — Merge

Recheck the PR (P1), then run `/merge-pr <N>` with the authorization "go", which clears its step-5 confirmation, except a hold line. Point it at `review-findings-file`. Its gates stand:

- **Red CI:** "go" covers only the failures in `authorizations.red-checks`. Any other stops it: report its URL.
- **A hold line in the PR body** (its gate prints `HOLD:`): "go" never answers it, so its `<holds>` stays `none`. Stop before its step-4 build, with `next-action: STOPPED — the PR body holds the merge; wait for the user`, and show the user the lines verbatim. The merge waits until their answer is applied and the line removed.
- **An open `this PR` row in the request log:** it builds what can be built and leaves the merge. The head moved, so go back to the top of Step 2's loop, cap included. A row only the user can finish doesn't hold the merge.

After merge completes: `merge-sha: <sha>`, `step: step-4`, `next-action: check post-merge migrate/seed`.

**A merge that completes a plan** (`/merge-pr` reports `plan: complete` and leaves the close-out to you): add a line `close-out: <plan folder>` to the run-state, and finish Step 4 and Step 5 first, which leave it `status: ACTIVE` at `step: close-out`, so a `/compact` can't lose it. Once the final report is printed, write `status: DONE` and `step: done`, then run `/documentation-pass --close <plan folder>`. Its PR gets its own `/afk-merge <PR URL>` run and risk gate; this run's grant doesn't cover it.

### Step 4 — Post-merge migrate/seed (non-skippable)

`/merge-pr` step 8 runs them. Hold its report against `gh pr diff "<PR URL>" --name-only`: every migration and seed file (P4's paths) has its command and exit code, or why it didn't run. Run what is missing now, as that step says, never on production. No command the repo documents or makes obvious → stop and ask.

### Step 5 — Final state

In the root checkout, end on the default branch; in a worktree, stay on your branch. Report `/merge-pr` step 7's `root-refresh:` line, and never force past a `BLOCKED` one. No such line → run that step's root refresh.

Write `status: DONE`, `step: done` and `next-action: n/a — run complete`. With a `close-out:` line, keep `status: ACTIVE` and write:
```
step: close-out
next-action: write status: DONE and step: done, then start /documentation-pass --close <plan folder>
```

When merge-pr named a request log, check it once more: `~/.config/devkit/bin/devkit-requests "<log>"`. Log what it prints, and set a `DONE` log back to `ACTIVE` when that opens a row. Print the final report. Then stop, unless the run-state has a `close-out:` line, merge-pr left the deferred items to this session, or that log has an open `must do` row. Mark the run-state `DONE`, then do those in this order:

1. The close-out, as above.
2. The deferred items: work them from the `fixer-brief.md` merge-pr wrote, as its `followups.md` *This session as the fixer* says.
3. The open `must do` rows (`~/.config/devkit/share/planner/request-log.md` *Closing*), each its own PR with its own run and risk gate. A fixer's run and a close-out's leave them to the session that started them.

## Final report

```
AFK Merge — Done

Decisions I made without you:
- <each blocker question let through, with its `assumed:` line, from the latest review, and from the run-state for one a fix round raised (its `state.assumed`); omit when there are none>

PR #<N>: <title>
Merge SHA: <sha>

Review cycles: <N>
  Cycle 1: <PASS|FAIL> · round <n> · <N findings> · <N minor> · <N fixed> · <N deferred>

Deploy: <deploy ID and status | n/a — why>
Smoke: <✓ endpoint=<url> | n/a — why>
Migrate: <command + exit code | n/a — why>
Seed: <command + exit code | n/a — why>
Close-out: <follows: /documentation-pass --close <plan folder>, with its own /afk-merge run | open slices: <IDs> | n/a — why>
Follow-ups: <the `[DEFERRED] Follow-ups from #<N>` issue URL, and who works it: a fixer subagent, this session once this report is printed (after the close-out when there is one), with the path of its `fixer-brief.md`, the configured agent, held until <who> lifts it (review file: <path>), or nobody yet | in merge-pr's report | none>
Requests: <the log's open rows by level, a `this PR` row first with why it is open, and the log's path | none open | no log>
Cleanup: <merge-pr's `cleanup:` lines | nothing to remove>
Root main: <already current | fast-forwarded N commit(s) | BLOCKED or skipped — why>
Working dir: <main (root) | <branch> (worktree <path>)>

Non-blocking questions (an answer that changes the code is a follow-up PR):
- <from the latest review | none>

Assumptions & Deviations (from the PR body, verbatim; omit when it has none):

Open questions in the plan (<questions-file>, read as /merge-pr step 11 does; omit when none or no open entries; say so when external or unreadable):
- <assumed blockers first, then other blockers, then non-blockers>
```

## Safety invariants

These hold whatever a called skill says or the user typed:

1. **main-only.** Never `--production`, never a forward-merge, never a PR base other than `main` (or the repo's default).
2. **No force-push.**
3. **Pre-authorized scope.** The "go" covers what the briefing showed, with two extensions, and never `--production` or a destructive migration the briefing didn't name. One is what the user asks for during the run, a `this PR` row of the request log: it is built, reviewed and merged with the rest. The other is the fixer of this run's deferred items, a subagent or this session, which merges its own PR on this grant (`merge-pr`'s `followups.md` *Its authority*), without any destructive migration. Anything else that appears mid-run → stop and ask.
4. **Never end on `production`.**
