---
name: afk-merge
description: "Run the full PR merge pipeline autonomously — pre-flight risk gate first, then /pr → /pr-review → /fix-pr-review → /merge-pr end-to-end with no mid-flow stops. Re-entrant: survives /compact by writing a run-state file and resuming from it."
---

# AFK Merge

No `model:` pin — this skill inherits the session model. See `docs/adr/0001-no-model-pin-in-skill-frontmatter.md` for why pinning a non-Opus model breaks in 1M-context sessions.

End-to-end orchestrator for the standard PR lifecycle. Instead of stopping at each sub-skill's confirmation point, it **front-loads all risk assessment into a single upfront pre-flight pass**. One approval if risk is found — or zero approvals when everything is clean — then the chain runs to completion.

```
pre-flight → (risk gate) → /pr (if needed) → /pr-review ↔ /fix-pr-review (loop) → /merge-pr → migrate/seed → main
```

This skill is `main`-only. It never passes `--production` to `/merge-pr`. For production promotions, run `/merge-pr --production` separately after this skill completes.

**`<PR URL>`** (`/afk-merge <PR URL>`) names the PR this run works on. `/implement --afk` always passes it. Without it, P1 looks the PR up by the current branch's name, which a same-named branch in another fork also matches. P1 records the URL in the run-state's `pr-url:`, and the run reads, checks and diffs the PR by that URL from then on.

**`--no-question-block`** (`/afk-merge --no-question-block`) sets `pr-review`'s no-block override for this run: blocker questions don't fail the review, the reviewer records the option it assumed under each, and the run merges. A line `Questions: do not block merge` in the plan's directive or the active slice's design doc does the same for every review of a same-repository PR; on a fork PR only the argument counts. Record the argument in `authorizations.question-block` at P0, and pass `--no-question-block` to every `/pr-review` call while it says `overridden`; the field is how the override survives a `/compact`. `pr-review` finds the plan line itself on every run, so it needs no field. `/implement --afk` writes the plan line before it hands a PR to this skill; for any other run it is added by hand.

## Authorization override — read this first

This skill is an orchestrator, and what it adds to the sub-skills is permission. The agent executing it holds the instructions of this skill and each sub-skill in the same context. The sub-skills already carry a change on from the open PR without ending the turn; this run supplies the one thing they would otherwise ask the user for. Each point is named so there is no ambiguity about which instruction governs:

- **`/pr-review`** ends at its findings only when it was asked for a review alone, and picks the next skill itself only in a run no skill orchestrates. Under `/afk-merge` it returns the verdict to this skill, and this skill's loop decides what runs next (Step 2): the orchestrator reads `Verdict`, `Round` and `Minor (deferrable)` programmatically from the output block and proceeds **without waiting for a human**. The sub-skill stays read-only (it writes nothing to the repo, only its run directory and one PR comment). Three of its outcomes do end this run (Step 2): `FAIL (peer shortfall)`, a FAIL that only the security check holds, and a FAIL with a blocker question the no-block override didn't cover.
- **`/fix-pr-review`** records a pushback and goes on; no fix is applied that the sub-skill itself flagged as questionable. It returns to this skill after its push, and when it committed nothing: this skill's loop decides the next step (Step 2), a failing review whose fix round committed nothing included. A blocker question it raises is on its summary's `Blocker questions:` line, plan folder or not: Step 2 reads that line after every fix round and treats a question there as it treats a review's blocker question.
- **`/merge-pr` step 5** asks "Merge PR #N to main?" where the session has no merge authority. This run is that authority, for non-destructive, non-production steps: it was obtained upfront at the risk gate. It also reaches what the user asks for during the run, and the fixer of this run's deferred items, a subagent or this session, which merges its own PR on it (invariant 3). A PR whose body holds the merge (a `Holds the merge:` line) is the exception: this run is no authority for it (merge-pr step 5, and the hold gate in Step 3 below).

The sub-skills' remaining hard gates are **NOT overridden** because they cannot be pre-authorized sight-unseen:
- **Destructive migration**: disclosed and pre-authorized via the risk gate. If merge-pr encounters a destructive migration prompt, pass "destructive ok" — but only for migrations that appeared in the pre-flight briefing. Any migration not in the briefing is new information → stop.
- **`--production`**: this skill never passes it. Main-only.

## Run-state file

This skill writes a run-state file so a fresh agent can resume after a `/compact` without losing position or re-asking for authorization.

**Path:** `/tmp/afk-merge-<host>~<owner>~<repo>-PR<N>.md`, the `state file:` line P1's block prints: the PR URL's host (a port's `:` written `_`), owner and repository, lowercased, and its number, so `alice/web#7` and `bob/web#7` never share a file. P0 first creates it at a name unique to the run, `/tmp/afk-merge-<repo>-pending.<random>` (`<repo>` the repository name P0 computes: letters, digits, `.`, `_` and `-` only), and P1 moves it. Runs started before this naming use `/tmp/afk-merge-<repo>-PR<N>.md`; the resume guards read every `/tmp/afk-merge-*.md`, so they still find those.

**Written at:** P0 (before any mutation). Updated at each step. Marked `status: DONE` at Step 5, or, when a close-out follows the merge, as the close-out starts.

**Format:**
```
<!-- afk-merge run-state -->
status: ACTIVE
procedure: afk-merge
pr: <N>
pr-url: pending | <the PR's URL, from P1's block>
branch: <branch>
repo: <repo>
worktree: <absolute path to git worktree — omit if not in a worktree>

next-action: <terse one-liner — what a fresh agent should do next>
close-out: <plan folder>

authorizations:
  risk-gate: not-needed | granted
  destructive-migrations: none | <comma-separated filenames>
  question-block: blocking | overridden (--no-question-block)
  round-cap: 5 | <n> (the user raised it at an escalation)
  accepted-findings: none | <each finding the user accepted by name at an escalation, one per line: file:line — finding>

state:
  step: preflight | step-1 | step-2-cycle-<N> | step-3 | step-4 | step-5 | close-out | done
  cycle: <N>
  review-verdict: pending | PASS | FAIL | FAIL (peer shortfall)
  review-findings-file: <pr-review run directory>/final.md | pending
  questions-file: pending | none | external | unreadable | <the repository-relative path on the Questions file: line of the PR body>
  merge-sha: pending | <sha>
  migrations: pending | none | <list>
  seeds: pending | none | <list>
  assumed: none | <each blocker question a fix round raised with blocking off, one per line: the question — assumed: <the option taken>>

log:
<!-- one line per transition, newest last, max 10 lines -->
```

`close-out:` is written only once `/merge-pr` reports `plan: complete` (Step 3); a run with no close-out has no such line.

**Authorization field is the safety gate.** Never act on a destructive migration whose authorization is not recorded in `authorizations.destructive-migrations`. If the field says `none`, the migration was not disclosed at pre-flight — stop, surface, ask. If it says `not-needed`, risk gate was skipped (clean run). If it says `granted`, the user explicitly said "go" for this run.

## Resuming? — check before doing anything

Before running Preconditions or Pre-flight, check for an active run with this block, run as written. It prints one line per `status: ACTIVE` state file, and nothing when there is none. It pastes nothing in: each file's `worktree:`, `branch:`, `pr-url:` and `pr:` are read inside the shell and expanded only in double quotes, since a directory name or a branch name the contributor picked can hold shell syntax. Each line also names the file's PR: `pr <URL>` from its `pr-url:` when that is a pull-request URL (a trailing carriage return dropped); `pr <N>` from its `pr:` when the file has no `pr-url:` at all (written before it existed) and that is all digits; else `pr unknown`, a `pr-url:` that is there but isn't a pull-request URL included, since that is corrupt state; it prints a value only after checking its shape. It is the same per-file check as CLAUDE.md's Resumable procedures rule, limited to afk-merge files.

```bash
sh -c 'CR=$(printf "\r"); for f in /tmp/afk-merge-*.md; do
  [ -f "$f" ] && grep -q "^status: ACTIVE" "$f" || continue
  w=$(sed -n "s/^worktree: //p" "$f" | head -n 1); b=$(sed -n "s/^branch: //p" "$f" | head -n 1); w=${w%"$CR"}; b=${b%"$CR"}
  c=$(git -C "${w:-.}" branch --show-current 2>/dev/null)
  if [ -n "$b" ] && [ "$c" = "$b" ]; then s="branch matches"; else s="branch mismatch"; fi
  case $f in */afk-merge-*)
    u=$(sed -n "s/^pr-url: //p" "$f" | head -n 1); n=$(sed -n "s/^pr: //p" "$f" | head -n 1); u=${u%"$CR"}; n=${n%"$CR"}
    case $n in ""|*[!0-9]*) n=unknown ;; esac
    if grep -q "^pr-url:" "$f"; then printf "%s\n" "$u" | grep -Eqx "https://[A-Za-z0-9.-]+(:[0-9]+)?/[A-Za-z0-9._-]+/[A-Za-z0-9._-]+/pull/[0-9]+" || u=unknown; else u=$n; fi
    s="$s, pr $u" ;;
  esac
  printf "%s: %s\n" "$f" "$s"
done'
```

**A file named by number** (its line says `pr <N>`: it was written before `pr-url:` existed). After its guard passes, and before `next-action`, pin the number to a URL: in the file's worktree, read `gh pr view <N> --json url -q .url`, then run P1's block with that URL and this file's path in `<state args>`. It must print `pr: <N>` and no `STOP`. Write its `pr url:` into the file as `pr-url:`, leave the file where it is, and go on. Anything else stops the run with `next-action: STOPPED — <the reason>`: never look the PR up by branch for it.

**Invoked with a `<PR URL>`**, this run is about that PR alone. A file whose printed `pr` is that URL, ignoring case in its host, owner and repository and exactly in the rest, is this run's: run the liveness guard on it as below. Leave every other file untouched: don't resume it, and don't mark it `DONE` when its guard would fail, since it may be a live run for another PR in another session. With no file for the URL, proceed fresh from Preconditions.

For each line it prints (with a `<PR URL>`, only that URL's line), read that file and run the **liveness guard**:
1. The line says `branch matches`: `git -C <worktree> branch --show-current` (the current checkout when the file has no `worktree:`) equals the file's `branch:`.
2. The PR is open: `gh pr view "<PR>" --json state -q .state` returns `OPEN`, with `<PR>` the `pr` the block printed for the file. `pr unknown` fails this step.

**If both pass:** you are resuming. Do NOT re-run pre-flight. Do NOT re-present review findings. Jump directly to `next-action` in the file. Honor only authorizations in the `authorizations:` block — never re-derive a "go" from context, memory, or summary. Every sub-skill's stop-and-wait default is VOID for this run.

**One exception: the user reruns `/afk-merge --no-question-block` on a run stopped for blocker questions** (`next-action` starts `STOPPED — blocker questions`). That rerun is the user lifting the stop, stated in this invocation. Set `authorizations.question-block: overridden (--no-question-block)`, set `next-action: re-run /pr-review (top of loop)` and `step: step-2-cycle-<cycle+1>`, keep every other grant as it is, then resume from Step 2. The argument on any other resumed run changes nothing.

**A file at `step: close-out`** is a run whose PR merged and whose close-out hasn't started, so its branch may be gone and its PR is no longer open. Check it this way instead of the guard's two steps, and retire it only on an answer, never on a failed check:
1. Its line says `pr <URL>`. A `pr <N>` or `pr unknown` line: leave the file untouched.
2. This checkout is the PR's repository: `gh repo view --json url -q .url` equals the PR's current URL, `gh pr view "<PR>" --json url -q .url` (which follows a rename or transfer), without its `/pull/<n>`, ignoring case in the host, owner and repository. In another repository, outside a repository, or when `gh` fails, leave the file untouched: it belongs to a session elsewhere.
3. `gh pr view "<PR>" --json state -q .state` returns `MERGED`. Any other state is an answer: write `status: DONE`. A failed call: leave the file untouched.

When all three pass, never follow its `next-action` as free text: run the close-out from its `close-out:` value. The value is valid when it is non-empty, uses only letters, digits, `.`, `_`, `/` and `-`, has no leading `/` or `-` and no `.` or `..` segment, and names a folder with a `README.md` on the default branch as freshly fetched from the PR's repository; a fetch that fails leaves the file untouched. An invalid value, or no such folder (a plan already archived, say), is an answer: write `status: DONE` and `step: done`, report the value, and carry on with what this session was asked to do. With a valid value, write `status: DONE` and `step: done`, run `/documentation-pass --close <that value>` as *A merge that completes a plan* says, which hands its PR to its own `/afk-merge <PR URL>` run, and then carry on with what this session was asked to do. Two sessions that both start it are safe: documentation-pass stops on an archived plan or an open `docs/close-<slug>` PR.

**If the guard fails** (a file at `step: close-out` follows its own check above): write `status: DONE` into the file and proceed fresh from Preconditions.

**If the block printed nothing:** proceed fresh from Preconditions.

## Preconditions

Run these before anything else, every fresh invocation (not on resume — the run-state file already verified state at its last update).

```bash
git branch --show-current
git status
git log --oneline -5
```

- **On a protected branch** (`main`, `production`, or repo's default): stop immediately. Report the branch; ask the user to switch to the feature branch.
- **Dirty tree** (uncommitted changes): stop. Report what is uncommitted. afk-merge drives a merge pipeline — it does not commit work-in-progress.

## Pre-flight (always runs, no mutations)

Gather information without changing anything. Run steps P1–P4 in parallel where possible.

### P0 — Write the run-state file

**First action after Preconditions, before P1–P4.** Compute the repo slug and worktree path:

```bash
WORKTREE=$(git rev-parse --show-toplevel)
# In a git worktree, --show-toplevel returns the worktree path (not the main repo root) — correct behavior
# Use remote URL to get the canonical repo name (worktree basename would be the worktree dir name, not the repo)
REPO=$(git remote get-url origin 2>/dev/null | sed 's|.*/||;s|\.git$||'); [ -n "$REPO" ] || REPO=$(basename "$WORKTREE")
REPO=$(printf '%s' "$REPO" | tr -c 'A-Za-z0-9._-' '_')   # the state-file path is pasted into later commands
STATE=$(mktemp "/tmp/afk-merge-${REPO}-pending.XXXXXX") || STATE=""   # new and unique to this run
if [ -n "$STATE" ]; then printf 'state file: %s\n' "$STATE"; else echo "STOP: can't create the run-state file"; fi
```

Write the file with `status: ACTIVE`, `step: preflight`, `next-action: complete pre-flight and reach risk gate`. Include `worktree: <WORKTREE>` if running inside a git worktree (i.e. `.git` is a file, not a directory: `test -f "$WORKTREE/.git"`). You don't have the PR yet: write `pr: pending` and `pr-url: pending`, and fill both in after P1 resolves. The block creates the file empty, with a name no other run has, and prints it as `state file:`; write into that file, and keep its path as this run's run-state file until P1 moves it. (The resume guards don't list a pending file: it names no PR to resume.) This file now exists; a crash anywhere from here forward leaves an ACTIVE file for resume.

### P1 — PR existence

Write the `<PR URL>` argument, or an empty line when there is none, with your file tool into a new `mktemp` file (`<args>`), write this run's run-state file path (the one P0 created, or the one P1 named once the file moved) the same way into a second new `mktemp` file (`<state args>`), and run this as one call. That path is data too: on a resume it comes from a `/tmp` file name, which anyone can choose. The URL is data and never goes into the block itself: it reaches `gh` only after it matches a pull-request URL's shape. With a URL, the block reads that PR; without one, it lists the open PRs from a branch of this name and takes the only one, provided its head commit is this checkout's `HEAD`. Either way it checks the PR is open and that this branch pushes to the PR's head, since fixes are pushed from here: the push remote (`branch.<branch>.pushRemote`, else `remote.pushDefault`, else the branch's remote, else the only remote, else `origin`) has the PR's host, owner and repository in every one of its push URLs, since git pushes to each, and the branch it pushes to (this one, or its upstream under `push.default=upstream`) is the PR's head branch. Hosts are compared as `/implement` compares them: lowercased, without a user, `ssh.github.com` read as `github.com`. An https push URL's port counts, `:443` read as none, so the same hostname on another port is another host. An SSH push URL is matched by the hostname your ssh configuration resolves it to (`ssh -G` given the URL's user and host, ended after about 10 seconds, never given a user or host that starts with `-`), so an alias for the PR's host is the PR's host; its port is not compared, since it is not the web port. When that can't be established (a push remote of `.`, a local path, an SSH host ssh can't resolve to one hostname, a `core.sshCommand`, `GIT_SSH_COMMAND` or `GIT_SSH` that isn't ssh, a scratch file it can't make, a `remote.<name>.push` refspec, `push.default=matching`, a `push.default=upstream` branch with no upstream, a `remote.<name>.mirror` remote), it stops and says the push destination needs fixing. A same-named branch in another fork fails these checks. It then checks that `gh pr view <number>` in this checkout reads the same PR: `/pr-review` and `/merge-pr` take a number, and `gh` resolves a number in its default repository, which may be another fork. Last, it stops when the run-state path for this PR holds an `ACTIVE` file other than the one in `<state args>`: another run's, even for this PR. It prints `pr:`, `pr url:`, `base branch:` and `state file:`, or `pr: none`:

```bash
ARGS="<args>"
CURF="<state args>"
CR=$(printf '\r')
repo_of() {
  RP=""
  case ${1} in
    [Ff][Ii][Ll][Ee]://*) ;;
    *://*) RP=${1#*://}; case $RP in */*) RP=${RP#*/} ;; *) RP="" ;; esac ;;
    /*|.*|~*) ;;
    *:*) case ${1%%:*} in */*) ;; *) RP=${1#*:} ;; esac ;;
  esac
  printf '%s\n' "$RP" | awk '{ sub(/\/+$/, ""); sub(/\.git$/, ""); n = split($(0), p, "/"); if (n >= 2 && p[n - 1] != "" && p[n] != "") print p[n - 1] "/" p[n] }'
}
host_of() {
  HO=""
  case ${1} in
    [Ff][Ii][Ll][Ee]://*) ;;
    *://*) HO=${1#*://}; HO=${HO%%/*} ;;
    /*|.*|~*) ;;
    *:*) case ${1%%:*} in */*) ;; *) HO=${1%%:*} ;; esac ;;
  esac
  printf '%s\n' "${HO##*@}" | awk 'NF { print tolower($(0)) }'
}
sshx() {
  BS=${GIT_SSH_COMMAND:-$(git config --get core.sshCommand 2>/dev/null)}
  BX=""
  [ -n "$BS" ] || [ -z "${GIT_SSH:-}" ] || return 0
  BS=${BS:-ssh}; BW=${BS%%[[:space:]]*}
  case ${BW##*/} in
    ssh) BX="$BW -o BatchMode=yes -o ConnectTimeout=10 -o ServerAliveInterval=5 -o ServerAliveCountMax=2${BS#"$BW"}" ;;
    *) return 1 ;;
  esac
}
bounded() {
  BO=${1}; shift
  BX=""
  [ "${1}" != git ] || sshx || { : > "$BO"; return 1; }
  BG=""
  if command -v setsid > /dev/null 2>&1; then BG=setsid
  elif command -v perl > /dev/null 2>&1; then BG=perl
  fi
  ( [ -z "$BX" ] || { GIT_SSH_COMMAND=$BX; export GIT_SSH_COMMAND; }
    GIT_TERMINAL_PROMPT=0 GCM_INTERACTIVE=never GIT_ASKPASS=false SSH_ASKPASS=false SSH_ASKPASS_REQUIRE=never
    GIT_HTTP_LOW_SPEED_LIMIT=1000 GIT_HTTP_LOW_SPEED_TIME=10
    export GIT_TERMINAL_PROMPT GCM_INTERACTIVE GIT_ASKPASS SSH_ASKPASS SSH_ASKPASS_REQUIRE GIT_HTTP_LOW_SPEED_LIMIT GIT_HTTP_LOW_SPEED_TIME
    case $BG in
      setsid) exec setsid "$@" > "$BO" 2>/dev/null ;;
      perl) exec perl -e 'setpgrp(0, 0); exec @ARGV or exit 127' -- "$@" > "$BO" 2>/dev/null ;;
      *) exec "$@" > "$BO" 2>/dev/null ;;
    esac ) &
  BP=$!
  ( trap 'kill "$BZ" 2>/dev/null; exit 0' TERM
    sleep 10 & BZ=$!
    wait "$BZ"
    trap '' TERM
    [ -n "$BG" ] || BL=$(ps -A -o pid= -o ppid= | awk -v r="$BP" '{ k[$(1)] = $(2) } END { t[r] = 1; do { c = 0; for (p in k) if (!(p in t) && (k[p] in t)) { t[p] = 1; c = 1 } } while (c); for (p in t) if (p != r) print p; print r }')
    for s in TERM KILL; do
      if [ -n "$BG" ]; then kill -"$s" -- -"$BP"; kill -CONT -- -"$BP"
      else printf '%s\n' "$BL" | while read -r p; do kill -"$s" "$p"; kill -CONT "$p"; done
      fi
      [ "$s" = KILL ] || sleep 1
    done ) > /dev/null 2>&1 &
  BK=$!
  wait "$BP" 2>/dev/null; BRC=$?
  kill "$BK" 2>/dev/null; wait "$BK" 2>/dev/null
  return "$BRC"
}
canon() { printf '%s\n' "${1}" | awk '{ h = tolower($(0)); if (h == "ssh.github.com") h = "github.com"; print h }'; }
hostport() { HP=""; case ${1} in *:*) HP=${1#*:} ;; esac; [ "$HP" != 443 ] || HP=""; printf '%s%s\n' "$(canon "${1%%:*}")" "${HP:+:$HP}"; }
on_host() {
  OH=""; OS=""
  case ${1} in
    [Ff][Ii][Ll][Ee]://*) return 1 ;;
    [Ss][Ss][Hh]://*|[Gg][Ii][Tt]+[Ss][Ss][Hh]://*|[Ss][Ss][Hh]+[Gg][Ii][Tt]://*) OS=1; OH=${1#*://}; OH=${OH%%/*} ;;
    *://*) OH=${1#*://}; OH=${OH%%/*} ;;
    /*|.*|~*) return 1 ;;
    *:*) case ${1%%:*} in */*) return 1 ;; esac; OS=1; OH=${1%%:*} ;;
    *) return 1 ;;
  esac
  OU=""; case $OH in *@*) OU=${OH%@*}; OU=${OU%%:*}; OH=${OH##*@} ;; esac
  OW=$OH; OH=${OH%%:*}; OD=${OU:+$OU@}$OH
  case $OU in -*) return 1 ;; esac
  case $OH in ''|-*) return 1 ;; esac
  [ -n "$OS" ] || { [ "$(hostport "$OW")" = "${2}" ]; return; }
  [ -n "$F" ] && sshx || return 1
  if [ -n "$BX" ]; then bounded "$F" sh -c "$BX -G \"\${1}\"" sh "$OD" < /dev/null || return 1
  else case ${GIT_SSH##*/} in ssh) bounded "$F" "$GIT_SSH" -G "$OD" < /dev/null || return 1 ;; *) return 1 ;; esac
  fi
  OH=$(awk '$(1) == "hostname" { n++; h = $(2) } END { if (n == 1) print h }' "$F")
  [ -n "$OH" ] && [ "$(canon "$OH")" = "${2%%:*}" ]
}
is_pr_url() { printf '%s\n' "${1}" | awk '!/^https:\/\/[A-Za-z0-9.-]+(:[0-9]+)?\/[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+\/pull\/[0-9]+$/ || NR > 1 { bad = 1 } END { exit bad }'; }
p1() {
  [ -n "$F" ] || { echo "STOP: cannot make a scratch file"; return; }
  [ -f "$ARGS" ] || { printf 'STOP: no args file at %s\n' "$ARGS"; return; }
  U=$(cat "$ARGS"); U=${U%"$CR"}
  [ -f "$CURF" ] || { printf 'STOP: no state args file at %s\n' "$CURF"; return; }
  CUR=$(cat "$CURF"); CUR=${CUR%"$CR"}
  B=$(git symbolic-ref --quiet HEAD 2>/dev/null) || { echo "STOP: HEAD is detached"; return; }
  B=${B#refs/heads/}
  H=$(git rev-parse --verify -q HEAD) || { echo "STOP: no HEAD commit"; return; }
  BYHEAD=""
  if [ -z "$U" ]; then
    BYHEAD=1
    L=$(gh pr list --head "$B" --state open --json url -q '.[].url' 2>/dev/null) || { echo "STOP: gh can't list this branch's open PRs"; return; }
    case $(printf '%s\n' "$L" | awk 'NF { n++ } END { print n + 0 }') in
      0) echo "pr: none"; return ;;
      1) U=$(printf '%s\n' "$L" | awk 'NF { print; exit }') ;;
      *) printf 'STOP: more than one open PR from a branch of this name; rerun with the PR URL: %s\n' "$(printf '%s\n' "$L" | awk 'NF { printf "%s%s", (n++ ? " " : ""), $(0) }')"; return ;;
    esac
  fi
  is_pr_url "$U" || { echo "STOP: not a pull request URL"; return; }
  V=$(gh pr view "$U" --json number,url,state,headRefName,baseRefName,headRefOid,headRepositoryOwner,headRepository -q '[.number, .url, .state, .headRefName, .baseRefName, .headRefOid, .headRepositoryOwner.login, .headRepository.name] | @tsv' 2>/dev/null) || { echo "STOP: gh can't read the PR"; return; }
  f() { printf '%s\n' "$V" | awk -F '\t' -v i="${1}" 'NR == 1 { print $i }'; }
  N=$(f 1); PU=$(f 2)
  case $N in ''|*[!0-9]*) echo "STOP: gh gave no PR number"; return ;; esac
  is_pr_url "$PU" || { printf 'STOP: gh gave no pull request URL for PR #%s\n' "$N"; return; }
  [ "$(f 3)" = OPEN ] || { printf 'STOP: PR #%s is not open (%s)\n' "$N" "$(f 3)"; return; }
  [ -z "$BYHEAD" ] || [ "$(f 6)" = "$H" ] || { printf "STOP: PR #%s's head is not this checkout's HEAD; push the branch, or rerun with the PR URL\n" "$N"; return; }
  P=$(git config --get "branch.$B.pushRemote" 2>/dev/null) || P=$(git config --get remote.pushDefault 2>/dev/null) || P=$(git config --get "branch.$B.remote" 2>/dev/null) || P=""
  if [ -z "$P" ]; then P=$(git remote); [ "$(printf '%s\n' "$P" | awk 'NF { n++ } END { print n + 0 }')" = 1 ] || P=origin; fi
  D=$B; FIX="fix this branch's push destination, or ask the user"
  case $(git config --get push.default 2>/dev/null) in
    upstream|tracking) D=$(git config --get "branch.$B.merge" 2>/dev/null) || D=""; D=${D#refs/heads/} ;;
    matching) D="" ;;
  esac
  PURLS=""; [ "$P" = . ] || PURLS=$(git remote get-url --push --all "$P" 2>/dev/null) || PURLS=""
  if [ -z "$PURLS" ] || [ -z "$D" ] || git config --get-all "remote.$P.push" >/dev/null 2>&1 || [ "$(git config --type=bool --get "remote.$P.mirror" 2>/dev/null)" = true ]; then
    printf "STOP: can't tell where this branch pushes (push remote %s); %s\n" "$P" "$FIX"; return
  fi
  PH=${PU#*://}; PH=$(hostport "${PH%%/*}")
  WANT="$(f 7)/$(f 8)"; SSHNOTE=" (an SSH URL: ssh did not resolve its host to the PR's)"
  BAD=$(printf '%s\n' "$PURLS" | while IFS= read -r PURL; do
    [ -n "$PURL" ] || continue
    OS=""; ME=$(repo_of "$PURL"); MH=$(host_of "$PURL")
    [ -n "$ME" ] && printf '%s\n' "$ME" | M="$WANT" awk '{ exit tolower($(0)) != tolower(ENVIRON["M"]) }' && on_host "$PURL" "$PH" || { printf '%s\n' "${ME:-?} on ${MH:-?}${OS:+$SSHNOTE}"; break; }
  done)
  [ -z "$BAD" ] || { printf "STOP: PR #%s's head is %s/%s on %s, but this branch pushes to %s; %s\n" "$N" "$(f 7)" "$(f 8)" "$(host_of "$PU")" "$BAD" "$FIX"; return; }
  [ "$(f 4)" = "$D" ] || { printf 'STOP: the head branch of PR #%s is not where this branch pushes (%s); %s\n' "$N" "$D" "$FIX"; return; }
  R=$(gh pr view "$N" --json url -q .url 2>/dev/null) || R=""
  [ "$R" = "$PU" ] || { printf 'STOP: #%s in this checkout is %s, not %s; run gh repo set-default for the PR'"'"'s repository\n' "$N" "${R:-unreadable}" "$PU"; return; }
  S=/tmp/afk-merge-$(printf '%s\n' "$PU" | awk -F / '{ h = tolower($(3)); gsub(/:/, "_", h); print h "~" tolower($(4)) "~" tolower($(5)) "-PR" $(7) }').md
  if [ "$S" != "$CUR" ] && [ -f "$S" ] && grep -q '^status: ACTIVE' "$S"; then
    printf "STOP: %s is an active run this run is not updating; if it is this run's file, give its path exactly as printed; else ask the user\n" "$S"; return
  fi
  printf 'pr: %s\npr url: %s\nbase branch: %s\nstate file: %s\n' "$N" "$PU" "$(f 5)" "$S"
}
F=$(mktemp) && trap 'rm -f "$F"' EXIT || F=""
p1
```

- **`pr: <N>`**: move the run-state file to the `state file:` path, unless it is already there, and record `pr: <N>` and `pr-url: <the pr url line>` in it. Verify the base branch is `main` (or repo default). Base is not `main` → stop; wrong target, PRs to non-default branches are forbidden.
- **`pr: none`** (no URL was given and the branch has no open PR): run `/pr` immediately to create one. (`/pr` commits nothing; it creates the PR description from existing commits.) Then run the block again with the URL from `/pr`'s `## PR Handoff` block, and handle its output as the `pr: <N>` case: move the file to its `state file:` path and record `pr:` and `pr-url:` there.
- **`STOP`**: stop and show it. A run handed the wrong number would review and merge another PR. When the run-state file is still P0's pending one, write `status: DONE` into it first, so it blocks no other run.

**Before every `/pr-review`, `/fix-pr-review` and `/merge-pr` call** in this run, run the block again with the run-state's `pr-url` as its argument and the run-state file's path in `<state args>`. It must print the run-state's `pr:`; pass that number explicitly to the sub-skill (`/pr-review <N>`, `/merge-pr <N>`), never let it resolve the PR from the branch. A `STOP` here is new information: stop the run, with `next-action: STOPPED — <the STOP line>`.

Then read the PR body (`gh pr view "<PR URL>" --json body -q .body`, with the run-state's `pr-url`) and set `questions-file:` in the run-state file from the `Questions file:` line of its `## Assumptions & Deviations` section (`/implement` writes it). The value is one of three: a repository-relative path ending in `README.md` or `questions.md`, `none`, or `external` (the plan lives outside this repository). No such line → `none`; any other value → `unreadable`. It is how the plan's questions reach the final report after a `/compact`.

### P2 — CI state

```bash
gh pr view "<PR URL>" --json headRefOid,statusCheckRollup
```

With the run-state's `pr-url`. Classify the PR's own checks, as `/merge-pr` step 3 reads them, never the latest workflow run for the branch name, which another fork's same-named branch shares:

- **green** — every check passed: a check run with conclusion `SUCCESS`, `NEUTRAL` or `SKIPPED`, a status context with state `SUCCESS`.
- **pending** — in progress. Poll every 60 seconds until resolved. If still pending after 10 minutes, surface to the user and wait for their call. Pending CI is not a risk flag on its own.
- **red** — one or more checks failed. This is a risk driver.
- **none** — `statusCheckRollup` is empty: no CI configured or no checks ran. This is a risk driver.

Resolve pending CI before computing the risk flag.

### P3 — Diff scope and complexity

```bash
gh pr diff "<PR URL>" --name-only
gh pr diff "<PR URL>"
```

- Count files changed and approximate lines changed.
- Flag **sensitive paths**: auth, payments, billing, security, shared DB schema, anything with a wide blast radius (many callers / many imports).
- File-size gate: any file the PR pushes across ~1000 lines, or any already-oversized file the PR grows further, is a complexity signal.

### P4 — Migrations and seeds

Map changed paths against the repo's detection table (from `CLAUDE.md` / `AGENTS.md` first; fall back to these defaults):

| Concern | Detection paths |
|---|---|
| Migrations | `prisma/migrations/`, `alembic/versions/`, `db/migrate/`, `drizzle/migrations/`, `internal/db/migrations/`, Rails `db/migrate/` |
| Seeds | `prisma/seed*.ts`, `prisma/data/`, `seeds/`, `make seed` target, `pnpm db:seed`, `rake db:seed`, Django fixtures |

For each migration file found, classify:
- **Destructive**: column drops, type changes that could fail on existing data, NOT NULL constraint added to a populated column, table renames.
- **Non-destructive**: additive changes — new nullable/defaulted columns, new tables, index additions.

## Risk gate — the single human touchpoint

Compute the **risk flag**. Risk is present if **any one** of the following holds:

1. A **destructive migration** is in the diff.
2. CI is **red** or **none/missing** (no CI configured at all).
3. The diff touches **sensitive paths** (auth/payments/billing/security) or has a **wide blast radius**.
4. Any **production implication** is detected (prod env references, prod credential files, etc.).

Pending CI (already resolved at P2), non-destructive migrations, and large-but-clean diffs with no sensitive paths are NOT risk drivers.

---

**Risk present → print the briefing and stop:**

```
AFK Merge — Pre-flight briefing

PR #<N>: <title>
Branch: <head> → main
Diff: <file count> files, ~<line count> lines

CI: <green|red|none> — <run URL if red>

Migrations:
  <filename> — <destructive|non-destructive> — <what changes>
  ...

Seeds:
  <filename> — will run on dev/staging post-merge
  (none)

Sensitive paths:
  <list, or "none">

Risk(s) found:
  • <one bullet per risk driver, e.g. "destructive migration: column drop on users.email">
  • <e.g. "CI red: <job name>, <run URL>">

Type "go" (or any equivalent: "yes", "merge it", "do it") to authorize the full end-to-end run,
including all disclosed risks above, what you ask for during the run, and the merge of the fixer of the review's
deferred items, a subagent or this session (never with `--production` or a destructive migration). Any other response → stop.
```

Wait for explicit authorization. Authorization covers everything disclosed in this briefing, plus what the user asks for during the run and the merge of the fixer of this run's deferred items, a subagent or this session, never with `--production` or a destructive migration (invariant 3). Once given:
1. **Immediately update the run-state file:**
   - `authorizations.risk-gate: granted`
   - `authorizations.destructive-migrations: <filenames, or "none" if no destructive migrations>`
   - `next-action: run Step 1 — create PR if needed, then enter review loop`
   - `step: step-1`
   - Append to log: `risk-gate granted, destructive-migrations: <filenames|none>`
2. Proceed with no further stops.

---

**No risk → proceed immediately:**

```
AFK Merge — pre-flight clean. PR #<N>, <N> files, green CI, no migrations, no sensitive paths. Running end-to-end.
```

**Update the run-state file:**
- `authorizations.risk-gate: not-needed`
- `authorizations.destructive-migrations: none`
- `next-action: run Step 1 — create PR if needed, then enter review loop`
- `step: step-1`
- Append to log: `risk-gate skipped — clean run`

No stop; no approval needed. Proceed immediately.

## End-to-end run

No stops from here unless a situation arises that was **not present in the pre-flight diff** (e.g. a new migration file that didn't exist at P4 → stop, new information). What the user asks for during the run is in scope (*Safety invariants* 3).

### Step 1 — Create PR (if needed)

If `/pr` was not yet run (no PR existed at P1): run it now. Capture the `## PR Handoff` block, run P1's block with its URL and the run-state file's path, and handle its output as P1's `pr: <N>` case: move the run-state file to its `state file:` path and record `pr:` and `pr-url:` there. If `/pr` was already run during P1, skip this step.

### Step 2 — Review↔fix loop

**Termination.** The loop ends on the verdict, never on `Re-review`. The first review of the PR is the full audit, and everything worth fixing gets fixed, small things included. Every later review is a re-review (`pr-review` **Re-reviews**): it re-checks the previous findings, reads only the range since, and fails only on serious issues. So a re-review PASS means merge. Its `Minor (deferrable):` items get one more fix round only when they are cheap and clearly worth fixing before work continues, and less often the more rounds have run. Otherwise the PR merges and `merge-pr` files them as one follow-up issue.

Before each `/pr-review` call, update the run-state file:
- `step: step-2-cycle-<N>`
- `review-verdict: pending`
- `next-action: run /pr-review, then Decide — it runs /fix-pr-review only on a FAIL that is not FAIL (peer shortfall), isn't held by the security check alone, and has no blocker: true question lacking an assumed: line, or on a PASS that still needs fixing; a first review's findings are fixed, unless the cap stops the loop first, which escalates`

```
cycle = 0                      # fix rounds run
CYCLE_CAP = 5                  # review rounds; authorizations.round-cap when the user raised it

loop:
  Update run-state: step=step-2-cycle-<cycle+1>, review-verdict=pending, next-action=<the line above: run /pr-review, then Decide; /fix-pr-review only on a FAIL that is not FAIL (peer shortfall), isn't held by the security check alone, and has no blocker: true question lacking an assumed: line, or a PASS that still needs fixing>
  run P1's block with pr-url and the run-state file's path (any STOP → stop the run), then /pr-review <N>, with --no-question-block when authorizations.question-block is overridden
  — read Verdict (PASS | FAIL | FAIL (peer shortfall)), Round, Minor (deferrable)
    and its ## Questions for the human section
  — the review is a step of this merge, not a review asked for on its own; do NOT pause for human input

  Hard stops, checked before anything else, the run-state update below included (no fix round, no merge):
    Verdict == FAIL (peer shortfall)
      → Update run-state: review-verdict=FAIL (peer shortfall), next-action=STOPPED — peer shortfall; do not run /fix-pr-review; wait for the user
        to repair a peer, configure review-peers or pick a tier, then re-run /pr-review
        (review-findings-file keeps the previous review: a shortfall judged nothing, and the next review rounds from that one)
      → STOP → hand back: "Review needs <required> peers, got <live>: <peer status lines>.
        Install or repair a peer, configure review-peers, or rerun at a lower tier.
        Findings so far: <summary>." A fix round cannot meet a peer count.
    Verdict == FAIL with a `blocker: true` question that has no `assumed:` line (the override was off)
      → Update run-state: review-verdict=FAIL, review-findings-file=<run>/final.md, next-action=STOPPED — blocker questions; wait for the user
        to answer them, or to rerun with --no-question-block
      → STOP → hand back: "The review raised questions only you can answer: <blocker questions>.
        Answer them (they go into the plan's open questions, README §0.6 or questions.md, or here with no plan folder), or rerun
        /afk-merge --no-question-block to let me pick and record my assumptions. Other findings: <summary>."
        A fix round can't answer them. Never pick an option yourself while blocking.
    Verdict == FAIL, and only the security check holds it: `Security: incomplete`, or a pushed secret nobody has replaced
      → No fix round clears that. Update run-state: review-verdict=FAIL, review-findings-file=<run>/final.md, next-action=STOPPED — security check; wait until <the missing check can run | the user says the secret was replaced>
      → STOP → hand back: "The security check holds the merge: <what is missing, or where the secret is>. Nothing was merged."
    These stops hold on a resumed run too: they are not a sub-skill's stop-and-wait. A resumed run
    whose next-action starts STOPPED does nothing until the user says the cause is fixed.

  No hard stop → update run-state: review-verdict=<verdict>, review-findings-file=<run>/final.md

  Decide:
    FAIL (not peer shortfall, no blocker question without an assumed: line) → fix: run /fix-pr-review
    PASS after the user chose merge now (accepted-findings) → merge
    PASS, first review (Round: 1), with findings*     → fix: the first review fixes everything worth fixing
    PASS, re-review, Minor items cheap and worth it   → fix (judgment; less often as rounds go on)
    any other PASS                                    → merge

  * "findings" = entries under Critical, Smells, Architecture, or Coverage. Notes alone are not findings.

  Before a fix round, check the cap and the stall, so the loop never stops on a head no review has seen:
    if Round >= CYCLE_CAP or cycle + 1 >= CYCLE_CAP, or the serious findings aren't shrinking from round to round, or each fix brings new ones:
      (cycle is the fix rounds this run has run. A Policy or tier change makes the next review Round: 1 again; that must not reset the cap.)
      PASS on a re-review → merge instead: what is left is minor, and merge-pr files it
      PASS on a first review with findings (a restart at Round: 1 gets here, through the cycle arm or a stall) → as FAIL below:
             its findings are on no Minor (deferrable) list, so a merge would leave them neither fixed nor filed
      FAIL → Update run-state: next-action=STOPPED — review loop not converging; wait for the user
             STOP → hand back the escalation below

  if merge:
    Update run-state: next-action=advance to Step 3 — merge; step=step-3
    break

  Update run-state: next-action=run /fix-pr-review, then re-loop
  run P1's block with pr-url and the run-state file's path (any STOP → stop the run), then /fix-pr-review <N>
  — it records each pushback and goes on; a pushed-back finding is left unapplied (safe)
  cycle++
  read the fix summary's `Blocker questions:` line. Anything but `none` is a blocker question the fix round raised:
    apply the rule for a review's blocker question above to it (the hard stop; or with blocking off, which is `authorizations.question-block: overridden` or `question block: overridden` in the latest review's Notes, its `assumed:` line, written under `state.assumed` in the run-state), before anything below
  if the fix round committed nothing (the head didn't move), the review still stands, so don't review the same head again:
    PASS → Update run-state: next-action=advance to Step 3 — merge; step=step-3; break
    FAIL → the fixer pushed back on what failed it: Update run-state: next-action=STOPPED — review loop not converging; wait for the user
           STOP → hand back the escalation below
  Update run-state: cycle=<cycle>, next-action=re-run /pr-review (top of loop)
  continue loop
```

**The escalation.** The loop is probably not working, so the user decides. Hand back one message:
- what keeps coming back, with the round each finding first appeared in;
- the options, each one the run can carry out:
  - **redesign the change:** the run ends (`status: DONE`) and the PR stays open for the user to replan;
  - **merge now and defer the rest:** the user accepts the open findings by name (the serious ones on a re-review; every finding listed on a restarted first review); write them under `authorizations.accepted-findings` and re-run `/pr-review` (top of the loop). It lists them under `Minor (deferrable):` as accepted, so it can pass, and `merge-pr` files them with the other leftovers;
  - **keep going for <n> more rounds:** write `round-cap: <rounds so far + n> (the user raised it at an escalation)` under `authorizations:`, where rounds so far is the larger of the review's `Round` and `cycle + 1`, the number the cap check reads, then resume at `Update run-state: next-action=run /fix-pr-review` above, P1 included, on the current review's findings; the stall check counts from this round. After a fix round that committed nothing, this also needs the user's direction on the pushed-back findings, or it only repeats the stop;
- your recommendation and why.

The user's answer to it lifts the STOPPED state for that option alone.

**CI red discovered mid-loop** (post-fix commits that broke CI, not present at pre-flight): treat as FAIL-equivalent. One fix attempt; cycle cap still applies. This is not a surprise stop — it's handled inside the loop.

### Step 3 — Merge

Update run-state: `step: step-3`, `next-action: run /merge-pr with auth "go"`.

Run P1's block with the run-state's `pr-url` and the run-state file's path in `<state args>` (any `STOP` → stop the run), then `/merge-pr <N>` with that number and invocation authorization "go" (clears its step-5 confirmation, except a hold line in the PR body, below). This skill never passes `--production`. Point it at the run-state's `review-findings-file`, so its review gate reads the latest review's `Verdict:`, `PR:`, `Reviewed head:`, `Base:` and `Policy:`. Every route here follows a PASS with no fix commit after it, so that gate holds. Non-blocking questions and overridden blockers ride along to the final report.

merge-pr's own hard gates apply without override:

- **Red CI at merge time**: if CI was green at pre-flight but went red after fix commits, merge-pr will stop. Report clearly with the run URL. This is legitimate — something changed.
- **A hold line in the PR body**: merge-pr's gate prints each `Holds the merge:` line as `HOLD:`, and "go" never answers it, so step 6's `<holds>` stays `none` and the merge stops. Stop the run as soon as the gate prints one, before merge-pr's step-4 build, with `next-action: STOPPED — the PR body holds the merge; wait for the user`, and put the `HOLD:` lines to the user, verbatim; the merge waits until their answer is applied and the line removed.
- **An open `this PR` row in the request log**: merge-pr's step 5 builds what this run can finish and leaves the merge. The head has moved, so set the run-state to `step: step-2-cycle-<N>` and `next-action: re-run /pr-review (top of loop)`, and go back to Step 2 with the next review, its round cap included. A row only the user can finish doesn't hold the merge; it goes first on the report's `Requests:` line.
- **Destructive migration prompt inside merge-pr**: pass "destructive ok" **only** for migrations listed in `authorizations.destructive-migrations` in the run-state file. Any migration not in that field → stop; it's new information, not pre-authorized. Never re-derive authorization from context.

After merge completes: update run-state `merge-sha: <sha>`, `step: step-4`, `next-action: run post-merge migrate/seed`.

**A merge that completes a plan.** When `/merge-pr` step 11 reports `plan: complete`, it doesn't start the close-out itself inside this run: record `close-out: <plan folder>` in the run-state file and carry on with Step 4 and Step 5. Step 5 leaves the run-state `status: ACTIVE` at `step: close-out`, with `next-action: write status: DONE and step: done, then start /documentation-pass --close <plan folder>`, so a `/compact` or a new session before the close-out starts still finds it (*Resuming?*, *A file at `step: close-out`*). Once the final report is printed, write `status: DONE` and `step: done`, then run `/documentation-pass --close <plan folder>`, which opens the close-out PR and hands it to its own `/afk-merge <PR URL>` run, with its own run-state file and pre-flight risk gate; this run's grant doesn't carry over to it. That run leaves this file alone, which is why it is `DONE` first. A second start does no harm: documentation-pass stops on a plan already archived or an open `docs/close-<slug>` PR. The final report's `Close-out:` line says the close-out follows, and the close-out's own run reports its PR.

### Step 4 — Post-merge migrate/seed (non-skippable)

This step is never optional. The failure mode is agents treating "merged" as "done" and silently dropping this step. This skill prevents that by making it explicit and required.

Update run-state: `step: step-4`, `next-action: run migrate/seed commands, then advance to Step 5`.

After merge completes, re-inspect the diff:

```bash
gh pr diff "<PR URL>" --name-only
```

Map paths to actions using the same detection table from P4:

**Migration files added/changed → run against dev/staging** (never production):
- Prisma: `pnpm prisma migrate deploy` or the repo's `migrate:deploy:dev` script.
- Alembic: `make migrate DEPLOY=1` or the repo's equivalent.
- Rails: `rake db:migrate RAILS_ENV=staging`.
- Others: read `CLAUDE.md` for the exact command. If not documented → stop and ask. Do not invent.

**Seed files edited → run against dev/staging**, but only if the seed re-applies on every deploy. Read `CLAUDE.md` or the seed script's docstring to determine this. Ambiguous → ask.

**No migration or seed files in diff → state "n/a" explicitly.** Do not omit; the final report requires a value for each field.

Run migrations before seeds. Follow any migration-ordering rule in `CLAUDE.md`. When in doubt: migrate first.

### Step 5 — Final state

Update run-state: `step: step-5`, `next-action: refresh root main, settle working dir, print report, mark DONE`.

**5a. Refresh the ROOT repo's default branch — non-skippable.** This is a different tree from the one you are standing in. `git rev-parse --show-toplevel` returns the *worktree*, so a plain `git checkout main && git pull` never touches the root — which is where subagents, shell tools, and greps all default to. A stale root `main` silently poisons every later branch (wrong base) and every absence claim made from it. Measured in a real repo: root `main` was **116 commits** behind, and a file merged and live on production read as missing.

Fetch + fast-forward only; exits 0 in every skip case so it can never fail the run:

```bash
ROOT=$(dirname "$(git rev-parse --path-format=absolute --git-common-dir)")
DEFAULT=$(git -C "$ROOT" symbolic-ref --quiet --short refs/remotes/origin/HEAD 2>/dev/null | sed 's|^origin/||'); DEFAULT=${DEFAULT:-main}
git -C "$ROOT" fetch origin --quiet
BEHIND=$(git -C "$ROOT" rev-list --count "$DEFAULT..origin/$DEFAULT" 2>/dev/null || echo 0)
HOLDER=$(git -C "$ROOT" worktree list | awk -v b="[$DEFAULT]" '$NF==b{print $(1)}')
if [ "$BEHIND" = "0" ]; then echo "root-refresh: $ROOT $DEFAULT already current"
elif [ "$HOLDER" != "$ROOT" ]; then echo "root-refresh: BLOCKED — $DEFAULT is $BEHIND behind but held by ${HOLDER:-no worktree}, not the root"
elif ! git -C "$ROOT" merge-base --is-ancestor "$DEFAULT" "origin/$DEFAULT"; then echo "root-refresh: BLOCKED — $DEFAULT diverged (local commits)"
else git -C "$ROOT" merge --ff-only "origin/$DEFAULT" --quiet && echo "root-refresh: fast-forwarded $BEHIND commit(s)"; fi
```

**Never force past BLOCKED** — report it. *Held by another worktree* means `main` cannot fast-forward from ANY vantage until that worktree is cleared; the usual cause is a worktree created without its branch (`git worktree add <path>` with no `-b`), which grabs `main`. The tell is a worktree whose directory name doesn't match its `[branch]`. *Diverged* means someone committed to root `main` directly — the user's call, never silently merged.

**5b. Settle the working directory.** Do NOT blindly `git checkout main` — **in a worktree that fails** (`fatal: 'main' is already used by worktree at …`), because a branch can be checked out once per repo and the root normally holds `main`. Branch on where you are:

```bash
if [ "$(git rev-parse --show-toplevel)" = "$ROOT" ]; then
  git checkout "$DEFAULT" && git pull --ff-only     # in the root: settle onto the default branch
else
  echo "in worktree $(git rev-parse --show-toplevel) — staying on $(git branch --show-current); root $DEFAULT is the canonical checkout"
fi
```

Staying on the feature branch inside your own worktree is correct and is NOT a violation of the always-finish-on-main rule — that rule exists to keep the working dir off `production`, which a feature worktree already satisfies. Verify no worktree sits on `production` (`git worktree list | grep '\[production\]'`) and report it.

**Mark the run-state file done:**
```
status: DONE
step: done
next-action: n/a — run complete
```

With a `close-out:` line, write this instead and keep `status: ACTIVE`; the file becomes `DONE` as the close-out starts:
```
step: close-out
next-action: write status: DONE and step: done, then start /documentation-pass --close <plan folder>
```

When merge-pr named a request log, run its check once more, even if merge-pr set it to `DONE`: `~/.config/devkit/bin/devkit-requests "<log>"`. Log what it prints, and set the log back to `ACTIVE` when that opens a row. Print the final report. Then stop, unless the run-state has a `close-out:` line, merge-pr left the deferred items to this session, or the request log merge-pr checked has an open `must do` row. Then do what there is, in this order, with the run-state marked `DONE` before the first:

1. The close-out, as *A merge that completes a plan* says.
2. When merge-pr left the deferred items to this session, mark the run-state `DONE` and work them from the `fixer-brief.md` merge-pr wrote and named in its report, as merge-pr's `followups.md` *This session as the fixer* says.
3. That log's open `must do` rows (*Closing* in `~/.config/devkit/share/planner/request-log.md`): each is its own PR, with its own run and pre-flight gate. A fixer's run and a close-out's leave them to the session that started them.

(CLAUDE.md's "always finish on `main`" is satisfied by 5b: on `main` when you are in the root, on your own feature branch when you are in a worktree — never on `production` either way.)

## Final report

```
AFK Merge — Done

Decisions I made without you:
- <each blocker question the no-block override let through, with its `assumed:` line, from the latest review, and from the run-state for one a fix round raised (its `state.assumed`); omit this section when there are none>

PR #<N>: <title>
Merge SHA: <sha>

Review cycles: <N>
  Cycle 1: <PASS|FAIL> · round <n> · <N findings> · <N minor> · <applied N fixes | deferred N | nothing to fix>
  Cycle 2: ...

Merge: ✓
Deploy: <deploy ID and status | n/a — no deploy infra detected>
Smoke: <✓ endpoint=<url> | n/a>

Migrate: <command run + exit code | n/a — no migration in diff>
Seed:    <command run + exit code | n/a — not in diff | skipped — not a re-apply-on-deploy seed>

Close-out:  <follows: /documentation-pass --close <plan folder>, then its own /afk-merge run | open slices reported: <IDs> | n/a — no plan, or the plan isn't finished>

Follow-ups: <the `[DEFERRED] Follow-ups from #<N>` issue URL, and who works it: a fixer subagent, this session once this report is printed (after the close-out when there is one), with the path of its `fixer-brief.md`, the configured agent, held until <who> lifts it (review file: <path>), or nobody yet | in merge-pr's report | none>

Requests:   <the request log's open rows by level, a `this PR` row first with why it is open, and the log's path | none open | no log>

Cleanup:     <merge-pr's `cleanup:` lines: what was removed, and each worktree kept and why | nothing to remove>
Root main:   <already current | fast-forwarded N commit(s) | BLOCKED — held by <path> / diverged>
Working dir: <main (root) | <branch> (worktree <path>) — root main is the canonical checkout>

Non-blocking questions (asked after the merge; an answer that changes the code is a follow-up PR):
- <each `blocker: false` question from the latest review, or "none">

Assumptions & Deviations (from the PR body; omit when it has none):
<the section, verbatim>

Open questions in the plan (<questions-file>; omit when it is none, or when the file has no open entries after you check it; print the bare word when it is external; when it is unreadable, say the PR body's Questions file: line could not be read):
- <assumed blockers first, then other blockers, then non-blockers, read from the merge commit as /merge-pr step 11 reads them>
```

If any step was skipped, state the specific reason. "Looks like it doesn't apply" is not a reason; "this repo has no `.github/workflows/`, so no CI gate" is.

## Safety invariants

These hold regardless of what any sub-skill's output says or what the user typed:

1. **main-only.** Never `--production`. Never forward-merge to `production`. Never set a PR base to anything other than `main` (or repo default).
2. **No force-push.** Not to `main`, not to the feature branch, not anywhere.
3. **Pre-authorized scope.** The single "go" at the risk gate authorizes what was in the pre-flight briefing, with two extensions. Neither covers `--production` or a destructive migration. One is what the user asks for during the run, a `this PR` row of the request log: it is built, reviewed and merged with the rest. The other is the fixer of this run's deferred items, a subagent or this session, which merges its own PR on this grant (`merge-pr`'s `followups.md` *Its authority*, D-36, D-37). Anything else that appears mid-run and was NOT in the briefing → stop, surface, ask.
4. **Dirty tree = stop.** If the tree is dirty at preconditions, stop. Do not commit work-in-progress as part of this run.
5. **Round cap = 5.** Never start a fix round after the fifth review round (or the `round-cap` the user set), counted by this run as well as by the review's `Round:`, which starts again at 1 when the Policy or tier changes, and stop sooner when serious findings aren't shrinking. The check runs before the fix round, on a reviewed head. A re-review's PASS then merges; a FAIL, or a restarted first review's PASS with findings, → hand back the escalation (Step 2): what keeps coming back, the options, a recommendation.
6. **Never end on `production`, and always leave root `main` current.** In the ROOT repo, `git checkout main` before stopping. In a WORKTREE, stay on your feature branch — `git checkout main` there fails outright (`already used by worktree`), and forcing it would either fail the run or steal `main` from the root. What is non-negotiable in both cases: the working dir is not on `production`, and Step 5a has left root `main` fast-forwarded (or reported BLOCKED).
7. **Run-state file is authoritative for authorizations.** Destructive-migration authorization lives only in `authorizations.destructive-migrations` in the run-state file. If the field is absent, `none`, or doesn't list a specific migration → stop and re-ask. Never reconstruct authorization from context, a conversation summary, or memory.

## Anti-patterns

- **Looping on small things.** A re-review PASS merges. Minor items get another round only when they are cheap and clearly worth it; otherwise they go to the follow-up issue. `Re-review: RECOMMENDED` never earns a cycle by itself.
- **Skipping post-merge migrate/seed.** Step 4 is non-skippable. "n/a" when it genuinely doesn't apply — never silently omit.
- **Treating the pre-flight "go" as unlimited authorization.** It authorizes what was disclosed. New risk mid-run is not pre-authorized. The only two extensions are what the user asks for during the run, and the fixer of a merge's deferred items, a subagent or this session (invariant 3).
- **Passing `--production`.** This skill never does this. Main-only.
- **Proceeding on a dirty tree.** Stop and report. afk-merge merges; it does not implement.
- **Skipping the branch-state check.** CLAUDE.md applies here. Never trust a conversation summary or memory about which branch you're on. Run `git branch --show-current` and read it.
- **Inventing migrate/seed commands.** If `CLAUDE.md` doesn't document the command and the repo structure doesn't make it obvious, stop and ask. Inventing a command and running it against a live DB is worse than pausing once.
- **Reconstructing authorization from context.** On a resume, if `authorizations.risk-gate` is not in the run-state file, the authorization was not captured — re-ask. If `authorizations.destructive-migrations` doesn't name a specific migration that merge-pr is now asking about — stop. The file is the source of truth; context and summaries are not.
- **Restarting pre-flight on resume.** Pre-flight is non-destructive but state-gathering. On resume, the run-state file already has the gathered state. Re-running pre-flight and overwriting `authorizations` would erase recorded grants — don't do it. Resume from `next-action`, verify live state from git/gh only.
