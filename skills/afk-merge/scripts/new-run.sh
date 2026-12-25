#!/bin/sh
# Creates this run's run-state file, under a name no other run has, with every field at its start value.
# Arguments: [--no-question-block], when the user passed it. Prints "state file: <path>", or "STOP: <why>".
#
# The file is how a fresh agent goes on after a compaction. Its field names and values are read by the
# resume checks (active-runs.sh, claude/CLAUDE.md) and by pr-review and merge-pr: don't rename them.
#   status: ACTIVE | DONE          worktree: only in a linked worktree
#   pr, pr-url: pending, until resolve-pr.sh names the PR
#   close-out: <plan folder>       added only when the merge completed a plan
#   risk-gate: not-needed | granted   added at the risk gate; a file without it holds no grant
#   destructive-migrations: none | <comma-separated filenames>
#   red-checks: none | no CI (the user accepted a merge on local checks) | <each check the briefing showed red, one per line: name, what failed, run URL>
#   question-block: blocking | overridden (--no-question-block)
#   round-cap: 5 | <n> (the user raised it at an escalation)
#   accepted-findings: none | <each finding the user accepted by name, one per line: file:line — finding>
#   step: preflight | step-1 | step-2-cycle-<N> | step-3 | step-4 | step-5 | close-out | done
#   review-verdict: pending | PASS | FAIL | FAIL (peer shortfall)
#   questions-file: pending | none | external | unreadable | <repository-relative path>
#   assumed: none | <each blocker question a fix round raised with blocking off, one per line: the question — assumed: <the option taken>>
WORKTREE=$(git rev-parse --show-toplevel)
# The repository's name comes from the remote: a worktree's folder is named for something else.
REPO=$(git remote get-url origin 2>/dev/null | sed 's|.*/||;s|\.git$||'); [ -n "$REPO" ] || REPO=$(basename "$WORKTREE")
REPO=$(printf '%s' "$REPO" | tr -c 'A-Za-z0-9._-' '_')   # the state-file path is pasted into later commands
QB=blocking; [ "${1:-}" != --no-question-block ] || QB="overridden (--no-question-block)"
STATE=$(mktemp "/tmp/afk-merge-${REPO}-pending.XXXXXX") || STATE=""   # new and unique to this run
[ -z "$STATE" ] || {
  printf '%s\n' '<!-- afk-merge run-state -->' 'status: ACTIVE' 'procedure: afk-merge' 'pr: pending' 'pr-url: pending'
  printf 'branch: %s\nrepo: %s\n' "$(git branch --show-current)" "$REPO"
  [ ! -f "$WORKTREE/.git" ] || printf 'worktree: %s\n' "$WORKTREE"
  printf '\nnext-action: complete pre-flight and reach risk gate\n\nauthorizations:\n  destructive-migrations: none\n  red-checks: none\n  question-block: %s\n' "$QB"
  printf '%s\n' '  round-cap: 5' '  accepted-findings: none' '' 'state:' '  step: preflight' '  cycle: 0' '  review-verdict: pending' \
    '  review-findings-file: pending' '  questions-file: pending' '  merge-sha: pending' '  migrations: pending' '  seeds: pending' '  assumed: none' '' \
    'log:' '<!-- one line per transition, newest last, max 10 lines -->'
} > "$STATE" || STATE=""
if [ -n "$STATE" ]; then printf 'state file: %s\n' "$STATE"; else echo "STOP: can't create the run-state file"; fi
