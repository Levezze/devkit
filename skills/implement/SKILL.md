---
name: "build:implement"
description: "Build a designed slice of a plan, or a small change with no plan, up to an open PR, then go on to /pr-review: load the slice contract (design doc, US-n, D-n, walkthrough), hand the coding to /tdd or /delegate-build, record blocker questions, and with --afk hand off to /afk-merge. Use when asked to implement, build or ship a planned slice. Also typed /implement."
---

# Implement

The builder at the bottom of the planning ladder. It turns a contract into commits and an open PR, and leaves no decision silent: every open choice becomes a question in the plan, and the PR body says how the change meets the user's intent. The coding itself belongs to `/tdd` and `/delegate-build`; this skill orders the work, keeps the questions, and hands the open PR on to the review.

Invocations:

- `/implement <plan> S<n>`: build one slice of a plan. `<plan>` is a slug or a plan folder path.
- `/implement <change>`: a small change with no plan (the plan-less path). `/build:chore`, `/build:fix` and `/build:refactor` run on this path and bring their own way of working in place of §3: take the one that fits, or stay with §3 when it isn't installed.
- `--afk` on either: an unattended run. AFK is only ever this argument, never inferred, because it ends in an unattended merge.

Two hard lines, in every mode:

- **Frozen scope is never built** (D-10).
- **This skill never merges** (D-15). Interactive runs go on from the open PR to `/pr-review`, and `/merge-pr` owns the merge and its confirmation; AFK runs hand the PR to `/afk-merge`, which owns the merge.

**Clean handoffs.** The tree is committed clean (`git status --porcelain` prints nothing) before every `/delegate-build`, `/pr` and `/afk-merge`: each of them reads committed state, and pr-review stops on a dirty tracked file.

Every `../` path is relative to this skill's **real** directory: resolve it with `realpath` first, since an installed skill is a symlink into the devkit checkout.

## 0. Start

Check the live branch state before anything else (`git branch --show-current`, `git status`, `git log --oneline -5`, `git worktree list`). Work on a feature branch off the default branch, in your own worktree when the tree is dirty or another branch is checked out: `feat/S<n>-<name>` for a slice, `fix/<slug>` for a fix. A slice already `in progress` continues on its open branch; after a partial PR merged, on a fresh branch (§1 *Already built*).

**Request log.** Open or continue this work's log as [`../../share/planner/request-log.md`](../../share/planner/request-log.md) says, in every mode and size. From here to the end of the run, a message from the user goes into the log before you reply to it or act on it. The log is what survives a compaction; your memory of the chat isn't.

## 1. Load the contract

**Find the plan.**

```
Run: ~/.config/devkit/bin/devkit-config docs
- If it prints instructions, follow them exactly to find where plans live; they replace the default below.
- If it prints `# source: default` and nothing else, a path is used as given; a slug is found with the detection in ../../share/planner/plan-folder.md *Where it lives*, asking when two folders match.
- If the body is `none`, there is no plan folder: take the contract the user supplies (in the conversation or a hosted doc).
- If it fails (exit 2), stop and show the error.
```

Read README §0.1–§0.6, `prd.md` (the `US-n` this slice carries), the slice's `slice.md`, `design.md`, and `walkthrough.md` when the design header links one. The layout and IDs are in [`../../share/planner/plan-folder.md`](../../share/planner/plan-folder.md) and [`numbering.md`](../../share/planner/numbering.md). The design doc's §3.n.9 units, in dependency order, are the work; the `D-n` in README §0.5 bind it. Read other plans as [`plan-folder.md`](../../share/planner/plan-folder.md) *Reading a plan* says: anything under an `_archive/` folder is history, not current, so check it against the code before taking it as fact. Every plan-file edit below also sets that section's `*updated YYYY-MM-DD*` line and the document's `Updated:` line to today, when the document has them ([`numbering.md`](../../share/planner/numbering.md) *Dated*). Which plan-file edits this skill makes depends on the kind of plan:

- **A planner plan**: a local folder whose `README.md` has the §0 sections `plan-feature` and `plan-implementation` write. Every edit below applies.
- **A local plan without a planner README**: a local folder with the slice's `design.md` but no `README.md`, or a README without those sections. Read what the folder has; a section it lacks binds nothing. The design doc's `Built:` line, the plan line and `<plan>/questions.md` are still written; the README edits (§0.1, §0.3) go in the close report instead.
- **No plan files here** (`docs: none`, a hosted plan): read the same sections where they live, and make none of this skill's plan-file edits: list them in the close report instead. Built units go in a run-local `Built:` record (§1 *Already built*).

**Eligible.** The slice's §0.3 row is in the **Now** bucket, its status is `designed` or `in progress`, and every slice in its *Blocked by* is `done`. A `designed` slice in Next or Later → stop and report the promotion it needs ([`../../share/planner/resume.md`](../../share/planner/resume.md) step 6). `planned`, `needs redesign (D-n)` or no `design.md` → stop and recommend `/plan-implementation <plan> S<n>`. A plan with no §0.3 (a local plan without a planner README) has no bucket, status or *Blocked by* to check: the slice the user named is eligible when its `design.md` exists. `done` on the default branch and `dropped` are final: new work there is a follow-up slice. `done` only on an unmerged feature branch means the closing commit was made but not delivered: resume at §5 push and PR, building nothing.

**Frozen scope (D-10).** A local plan with no `README.md` file has no §0.4: nothing is frozen, so skip the check. Otherwise run this in the plan folder; a README without the planner's table prints `no frozen-scope table`. With no plan files here, first write the §0.4 section you were given into `README.md` in a new `mktemp -d` folder with your file tool, and run it there. It reads only the planner's table (header `| ID | Not before | Why |` under `## §0.4`), prints each row whose *Not before* date is still ahead, and treats an unreadable or impossible date as frozen. `IMPLEMENT_TODAY` (`YYYY-MM-DD`), when set, replaces today's date; it exists for tests, so never set it in a real run:

```bash
[ -f README.md ] || echo "STOP: no README.md in this folder"
[ -f README.md ] && awk -v today="${IMPLEMENT_TODAY:-$(date +%F)}" '
  function trim(s) { gsub(/^[ \t]+|[ \t]+$/, "", s); return s }
  function real(d,   y, m, n, dim) {
    if (d !~ /^[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]$/) return 0
    y = substr(d, 1, 4) + 0; m = substr(d, 6, 2) + 0; n = substr(d, 9, 2) + 0
    if (m < 1 || m > 12 || n < 1) return 0
    dim = substr("312831303130313130313031", 2 * m - 1, 2) + 0
    if (m == 2 && y % 4 == 0 && (y % 100 != 0 || y % 400 == 0)) dim = 29
    return n <= dim
  }
  BEGIN { if (!real(today)) { print "STOP: today is not a real date: " today; bad = 1; exit 1 } }
  /^## / { s = ($(0) ~ /^## §0\.4 /); t = 0; next }
  s && /^\|/ {
    split($(0), c, "|"); id = trim(c[2]); d = trim(c[3])
    if (!t) { t = (id == "ID" && d == "Not before" && trim(c[4]) == "Why"); if (t) found = 1; next }
    if (id == "" || id ~ /^:?-+:?$/) next
    if (!real(d)) print "frozen: " id " (unreadable date: " d ")"
    else if (today < d) print "frozen: " id " until " d
  }
  END { if (bad) exit 1; if (!found) print "no frozen-scope table" }' README.md && echo "frozen check done"
```

`no frozen-scope table` means nothing is frozen; continue. This slice frozen → stop and say until when. A frozen `US-n` → every unit carrying it is skipped.

**Already built.** On an `in progress` slice, work out which units are already built before scheduling any, from the design doc's `Built:` line (§3 step 3) on the slice's branch, or on the default branch when a partial PR already merged. Skip them. After a partial merge, start the remaining work on a fresh branch off the updated default branch.

The block below reads that state. Run it from the repository root: first with no skips, to see what is built; again once *Buildable units* has decided the skips; and again before §5. Its inputs are data, never shell source: write them with your file tool into a new `mktemp` file (`<args>`), one per line:

1. the slice's design doc, repository-relative or absolute; with no local design doc, write the §3.n.9 section you were given into `design.md` in a new `mktemp -d` folder and give that path; on the plan-less path, an empty line;
2. the skipped unit IDs, space-separated, or an empty line;
3. with no plan files here, the run-local `Built:` record: the units this run built that the hosted plan doesn't record (§3 step 3); otherwise an empty line. Make the `<args>` file once per run and rewrite only lines 1 and 2 between runs of the block, so line 3 carries the record for the whole run.

It works against the branch's own remote (else the only remote, else `origin`) and its default branch: the one the remote advertises now, else the cached `refs/remotes/<remote>/HEAD` when the remote doesn't answer, the same resolution `/git-commit` uses. When `gh` names the base repository and one of your remotes points at it (the same host, owner and name), it fetches that remote's copy of the base's default branch instead, since that is where the PR merges. Remote calls run without prompts or askpass and end after about 10 seconds, the ssh or credential process they started included (SSH `BatchMode` and `ConnectTimeout` put ahead of your own `core.sshCommand` or `GIT_SSH_COMMAND` options, an HTTP low-speed limit, a watchdog that ends the call's process group), the same way `/git-commit` asks; when the remote doesn't answer, it isn't asked a second time, though a different remote holding the base branch still is. Its two `gh` calls are bounded the same way: one that doesn't answer leaves the base or the open PR `unknown`, and the rest of the state still prints. It prints that `remote`; the `push remote` the branch pushes to (`branch.<branch>.pushRemote`, else `remote.pushDefault`, else that same remote; `.` when the setting that applies is `.`, git's name for this repository, which is never replaced by a hosted remote, and that includes a `branch.<branch>.remote` of `.` when neither push setting is set); the `base` repository PRs merge into, looked up whether or not the head is known (`gh`'s resolved default, the one `gh repo set-default` names, so the parent in a fork layout) and its default branch (`base branch`); the `head` repository this branch lives in (`owner/name`, read from the URL git pushes to, `pushurl` and URL rewrites applied; `unknown` for a filesystem remote, a push remote of `.`, or a repository on another host than the base); the commits not yet on the base branch (`unshipped`, counted against the remote whose URL names the base repository, else against that remote's own default branch); and the `open PR`, with its `PR URL` when there is one. Hosts are compared lowercased, without a user, with `ssh.github.com` read as `github.com`. An https URL's port counts, `:443` read as none, so two servers on one hostname and different ports are two hosts; an SSH URL's port doesn't, since it is not the web port. An SSH host is always resolved through your ssh configuration (`ssh -G` given the URL's user and host, so `Match user` rules apply, bounded like the remote calls), even one that reads like the base's host, since an alias can send it elsewhere: an alias for the base's host matches it, and one ssh can't resolve to a single host, or a `core.sshCommand` or `GIT_SSH_COMMAND` that isn't ssh, matches nothing. With `GIT_SSH` alone set, the program it names is asked the same way when its file name is `ssh`, and matches nothing otherwise; an https host is compared as written, and a user or host that starts with `-` matches nothing without reaching ssh. When it can't make its scratch file, it stops. With a design doc, it then also prints the table's `units`, the `built` ones, the `skipped` ones, those left `to build` in table order, the `next` step, and whether the `slice` is `complete` (every unit built) or `partial`. The `open PR` is looked up in the `base` repository, and is the one whose head is this branch in the `head` repository (owner and name, so a same-named branch in a sibling repository or another fork never matches), into the `base branch`: `#<n>`, `none`, or `unknown` when `gh` can't say, HEAD is detached, or the `head` is `unknown`. The next unit to build is the first, in table order, whose `Depends on` units are all built; when units are left and none is ready, `next` says which unit waits on which:

```bash
ARGS="<args>"
DESIGN=$(sed -n 1p "$ARGS"); SKIPPED=$(sed -n 2p "$ARGS"); RUN_BUILT=$(sed -n 3p "$ARGS")
BRANCH=$(git symbolic-ref --quiet HEAD 2>/dev/null) || BRANCH=""
BRANCH=${BRANCH#refs/heads/}
REMOTE=$(git config --get "branch.$BRANCH.remote" 2>/dev/null) || REMOTE=""
BREMOTE=$REMOTE
[ "$REMOTE" != . ] || REMOTE=""
if [ -z "$REMOTE" ]; then
  if [ "$(git remote | wc -l)" -eq 1 ]; then REMOTE=$(git remote)
  elif git remote get-url origin >/dev/null 2>&1; then REMOTE=origin
  fi
fi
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
F=$(mktemp) && trap 'rm -f "$F"' EXIT || F=""
DEFAULT=""; ANSWERED=""
if [ -n "$REMOTE" ] && [ -n "$F" ]; then
  ! bounded "$F" git ls-remote --symref "$REMOTE" HEAD || { ANSWERED=1; DEFAULT=$(awk '$(1) == "ref:" && $(3) == "HEAD" { sub("^refs/heads/", "", $(2)); print $(2) }' "$F"); }
  if [ -z "$DEFAULT" ]; then
    DEFAULT=$(git symbolic-ref --quiet "refs/remotes/$REMOTE/HEAD" 2>/dev/null) || DEFAULT=""
    DEFAULT=${DEFAULT#"refs/remotes/$REMOTE/"}
  fi
fi
PUSH=""
[ -z "$BRANCH" ] || PUSH=$(git config --get "branch.$BRANCH.pushRemote" 2>/dev/null) || PUSH=""
[ -n "$PUSH" ] || PUSH=$(git config --get remote.pushDefault 2>/dev/null) || PUSH=""
[ -n "$PUSH" ] || [ "$BREMOTE" != . ] || PUSH=.
[ -n "$PUSH" ] || PUSH=$REMOTE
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
URL=""; [ "$PUSH" = . ] || URL=$(git remote get-url --push "$PUSH" 2>/dev/null) || URL=""
HEADREPO=$(repo_of "$URL")
BASEREPO=""; BASEDEF=""; BASEHOST=""; CMP=$REMOTE
if [ -n "$F" ] && [ -n "$BRANCH" ] && bounded "$F" gh repo view --json url,defaultBranchRef -q '[.url, .defaultBranchRef.name] | @tsv'; then
  BASEREPO=$(cat "$F")
  BASEDEF=$(printf '%s\n' "$BASEREPO" | awk -F '\t' 'NR == 1 { print $(2) }')
  BASEREPO=$(printf '%s\n' "$BASEREPO" | awk -F '\t' 'NR == 1 { sub(/^[^:\/]*:\/\//, "", $(1)); sub(/\/+$/, "", $(1)); print $(1) }')
  BASEHOST=${BASEREPO%%/*}; BASEHOST=$(hostport "${BASEHOST##*@}")
  [ -z "$HEADREPO" ] || on_host "$URL" "$BASEHOST" || HEADREPO=""
fi
OWNER=${HEADREPO%/*}; NAME=${HEADREPO#*/}
if [ -n "$BASEDEF" ]; then
  BR=$({ printf '%s\n' "$REMOTE"; git remote; } | while IFS= read -r r; do
    [ -n "$r" ] || continue
    U=$(git remote get-url "$r" 2>/dev/null) || continue
    if repo_of "$U" | B="${BASEREPO#*/}" awk '{ m = tolower($(0)) == tolower(ENVIRON["B"]) } END { exit !m }' && on_host "$U" "$BASEHOST"; then printf '%s\n' "$r"; break; fi
  done)
  [ -z "$BR" ] || { CMP=$BR; DEFAULT=$BASEDEF; }
fi
PRBASE=${BASEDEF:-$DEFAULT}
if [ ! -f "$ARGS" ]; then printf 'STOP: no args file at %s\n' "$ARGS"
elif [ -n "$DESIGN" ] && { [ ! -f "$DESIGN" ] || [ -L "$DESIGN" ]; }; then printf 'STOP: %s is not a regular file\n' "$DESIGN"
elif [ -z "$F" ]; then echo "STOP: cannot make a scratch file"
elif [ -z "$DEFAULT" ]; then printf "STOP: the remote's default branch is unknown (remote: %s)\n" "${REMOTE:-none}"
else
  if { [ -n "$ANSWERED" ] || [ "$CMP" != "$REMOTE" ]; } && bounded "$F" git fetch -q "$CMP" "refs/heads/$DEFAULT" && BASE=$(git rev-parse --verify -q FETCH_HEAD); then :
  else
    BASE="refs/remotes/$CMP/$DEFAULT"
    printf 'warning: fetch failed; counting against the last fetched %s/%s\n' "$CMP" "$DEFAULT"
  fi
  if ! UNSHIPPED=$(git rev-list --count "$BASE..HEAD" 2>/dev/null); then printf 'STOP: cannot compare HEAD with %s/%s\n' "$CMP" "$DEFAULT"
  else
    PR=unknown; PRURL=""
    if [ -n "$BASEREPO" ] && [ -n "$HEADREPO" ] && bounded "$F" gh pr list --repo "$BASEREPO" --head "$BRANCH" --base "$PRBASE" --state open --json number,headRepositoryOwner,headRefName,baseRefName,headRepository,url -q '.[] | [.number, .headRepositoryOwner.login, .headRefName, .baseRefName, .headRepository.name, .url] | @tsv'; then
      PRS=$(cat "$F")
      MATCH=$(printf '%s\n' "$PRS" | O="$OWNER" N="$NAME" B="$BRANCH" D="$PRBASE" awk -F '\t' 'tolower($(2)) == tolower(ENVIRON["O"]) && tolower($(5)) == tolower(ENVIRON["N"]) && $(3) == ENVIRON["B"] && $(4) == ENVIRON["D"] { print "#" $(1) "\t" $(6) }')
      PR=$(printf '%s\n' "$MATCH" | awk -F '\t' 'NF { printf "%s%s", (n++ ? " " : ""), $(1) }')
      PRURL=$(printf '%s\n' "$MATCH" | awk -F '\t' 'NF { print $(2); exit }')
    fi
    case $PR in
      *" "*) printf 'STOP: more than one open PR from %s:%s into %s: %s\n' "$HEADREPO" "$BRANCH" "$PRBASE" "$PR" ;;
      *) printf 'remote: %s\npush remote: %s\nbase: %s\nbase branch: %s\nhead: %s\nunshipped: %s\nopen PR: %s\n' "$REMOTE" "$PUSH" "${BASEREPO:-unknown}" "$PRBASE" "${HEADREPO:-unknown}" "$UNSHIPPED" "${PR:-none}"
      [ -z "$PRURL" ] || printf 'PR URL: %s\n' "$PRURL"
      [ -z "$DESIGN" ] || SKIPPED="$SKIPPED" RUN_BUILT="$RUN_BUILT" UNSHIPPED="$UNSHIPPED" awk '
      function list(a, n,   i, o) { o = ""; for (i = 1; i <= n; i++) o = o (i > 1 ? " " : "") a[i]; return n ? o : "none" }
      function record(text) {
        while (match(text, /U[0-9]+\.[0-9]+/)) {
          b = substr(text, RSTART, RLENGTH); text = substr(text, RSTART + RLENGTH)
          if (!(b in built)) { built[b] = 1; seen[++nb] = b }
        }
      }
      /^## / { sec = ($(0) ~ /^## §3\.[0-9n]+\.9([ \t]|$)/); next }
      sec && /^\|/ {
        row = $(0); gsub(/\\[|]/, "\001", row)
        nc = split(row, c, "|")
        for (i = 2; i < nc; i++) { h = c[i]; gsub(/^[ \t]+|[ \t]+$/, "", h); if (tolower(h) == "depends on") dcol = i }
        id = c[2]; gsub(/^[ \t]+|[ \t]+$/, "", id)
        if (id ~ /^U[0-9]+\.[0-9]+$/ && !(id in unit)) { unit[id] = 1; units[++nu] = id; deps[id] = dcol ? c[dcol] : "" }
        next
      }
      sec && /^Built:/ { record(substr($(0), 7)) }
      END {
        if (!nu) { print "STOP: §3.n.9 lists no units"; exit 1 }
        record(ENVIRON["RUN_BUILT"])
        n = split(ENVIRON["SKIPPED"], s, /[ \t,]+/)
        for (i = 1; i <= n; i++) if (s[i] ~ /^U[0-9]+\.[0-9]+$/) skip[s[i]] = 1
        for (i = 1; i <= nb; i++) if (!(seen[i] in unit)) print "unknown built unit: " seen[i]
        for (i = 1; i <= nu; i++) {
          u = units[i]
          if (u in built) bl[++a] = u
          else if (u in skip) sk[++k] = u
          else tb[++t] = u
        }
        ready = ""; waits = ""
        for (i = 1; i <= t; i++) {
          u = tb[i]; rest = deps[u]; blocker = ""
          while (match(rest, /U[0-9]+\.[0-9]+/)) {
            d = substr(rest, RSTART, RLENGTH); rest = substr(rest, RSTART + RLENGTH)
            if (!(d in built) && blocker == "") blocker = d
          }
          if (blocker == "" && ready == "") ready = u
          if (blocker != "") waits = waits (waits == "" ? "" : "; ") u " waits on " blocker
        }
        unshipped = ENVIRON["UNSHIPPED"]
        print "units: " list(units, nu)
        print "built: " list(bl, a)
        print "skipped: " list(sk, k)
        print "to build: " list(tb, t)
        print "next: " (ready != "" ? "build " ready : t ? "stop: no unit is ready: " waits : unshipped > 0 ? "deliver (§4, §5)" : "stop: nothing to build or ship")
        print "slice: " (a == nu ? "complete" : "partial")
      }' < "$DESIGN" ;;
    esac
  fi
fi
```

`unknown built unit` means the `Built:` line names a unit the table no longer lists: the design changed after it was built, which is a question (§2).

**Buildable units.** Decide every skip before any coder runs, among the units not already built. A unit is skipped when it carries a frozen story, or is HITL in an AFK run; every unit that depends on a skipped one is skipped too, transitively. An interactive run asks the user about each HITL unit now: do the human step, or skip it. Then run the *Already built* block. `next: build U<n>.<u>` → build from that unit. Nothing left to build (every remaining unit is already built, or skipped), and the branch has unshipped commits (`next: deliver (§4, §5)`) → go straight to §4 and §5, listing the skipped units. Take the no-PR exit only when there are no unshipped commits (`next: stop: nothing to build or ship`): stop before any status edit or PR, and report why. Units left but none ready (`next: stop: no unit is ready: …`, each waiting on one not built) → stop and report the chain: a skip the transitive rule missed, or a `Depends on` cycle, is a question (§2). `STOP: more than one open PR` → ask the user which one carries this slice.

**Status.** Set the slice's §0.3 status to `in progress` and README §0.1 to `build in progress`, next action `build U<n>.<u>`, and update tracking as [`../../share/planner/views.md`](../../share/planner/views.md)'s *each checkpoint and close* row says (it writes the *Tracker* cell). Commit all of it before the first unit. In AFK, a link no `links` rule matches stays in `links.local.md` without asking, and the close report lists it.

**The minimum.** Settle what this PR must hold, what must get done but can be its own PR, and what can wait, as [`request-log.md`](../../share/planner/request-log.md) *When* says: an interactive run asks once, before the first unit, in the same message as its other questions; a tiny fix asks nothing, since the fix is what the PR must hold; `--afk` posts its split and starts.

**Plan line.** `--afk` writes `Questions: do not block merge` under a marker line, so the line itself still matches exactly:

```markdown
<!-- written by implement --afk -->
Questions: do not block merge
```

The user opts into it per run. An interactive run removes a marked pair from the active slice's `design.md` in its status commit, or in the closing commit on a resume that goes straight to §4, and says so in the close report. An unmarked line is the user's: keep it, and say in the close report that question blocking stays off.

**Plan-less path (a small change).** No plan folder is created. Interactive: ask one round of one or two clarifying questions, each with your recommendation, then build. AFK: ask nothing; take the most reversible reading. The fix is one unit; its intent is what the user said. Before §5, run the *Already built* block with an empty first line: it prints only the `remote`, the `push remote`, the `base`, the `base branch`, the `head`, `unshipped` and the `open PR`, with its `PR URL` when there is one. If it turns out to need a plan (it outgrows one sitting, changes a contract, or nobody has decided how it should behave), recommend `/plan-implementation` (interactive), or finish the part that stands on its own and put the rest into the PR or the report with what you propose (AFK).

## 2. Questions

Every open choice the build meets is a question, marked as D-12 and [`../adversarial-reviewer/SKILL.md`](../adversarial-reviewer/SKILL.md) **Blocker questions** define it:

- `blocker: true`: without the answer you can't tell whether the change meets the user's intent, a user story or an acceptance criterion.
- `blocker: false`: everything else.

Record each one where the plan keeps its open questions, in exactly the place and format [`../fix-pr-review/SKILL.md`](../fix-pr-review/SKILL.md) **Open questions are not findings** uses: a row in README §0.6 with the next free `Q-<n>` in a planner plan, else `<plan>/questions.md`. Only the source changes: *Asked in* reads `implement, U<n>.<u>`; in `questions.md` the heading is `## From implement — S<n>, <date>`. Never answer a question on the user's behalf, and never reword or delete an entry. With no plan folder, questions go in the PR body only.

- **Interactive:** a blocker is asked before any code builds on it, and the work waits. The user's answer is recorded verbatim, exactly as fix-pr-review records one (the §0.6 Status cell, or under the entry in `questions.md`), and quoted back. Non-blockers are shown at the unit's checkpoint.
- **AFK:** never stop on a question. For a blocker, take the most reversible option and record under the question `assumed: <option> — <why>` (inside the §0.6 question cell, or as an indented line in `questions.md`, as fix-pr-review's format puts it). Non-blockers are recorded only.

## 3. Build each unit

For each buildable unit in order:

1. **Hand off the coding.** Default `/tdd`. Use `/delegate-build` only for a unit that is voluminous but mechanical (its own gate decides), and only in Claude Code; elsewhere use `/tdd`. With a plan, the design doc and walkthrough are tdd's approved plan (its step 1): interfaces from §3.n.3–§3.n.4, behaviours from §3.n.8 and the walkthrough's *Test cases*. Anything they leave open is a question (§2), not a new approval round. Skipping TDD for one of its exceptions (trivial, visual) is stated in one line.
2. **AFK stand-ins.** Neither sub-skill stops the run. Where `/tdd` asks for approval, the contract stands in. Where `/delegate-build`'s preconditions would ask (effort unknown, agent missing), use `/tdd` instead.
3. **Commit** through `/git-commit`, citing the unit and stories (`U2.3`, `US-4`); where the `git-master` agent can't be dispatched (Codex, Antigravity, an install without it), use its *Without git-master* fallback, which runs the same branch and staging checks. Before committing, add the unit's ID to the design doc's `Built:` line under §3.n.9 (`Built: U2.1, U2.3`; add the line if missing); with no plan files here, add it to the run-local `Built:` record instead (line 3 of the *Already built* block's `<args>`), never to the hosted plan, and list it in the close report. The design doc's line goes in the unit commit itself, so the record survives a squash merge. Set README §0.1's next action to the next unit, so the plan edits (§0.1, §0.3, §0.6, `questions.md`) land in the same commit when the plan lives in this repo. A plan in another repo is committed by that repo's workflow, and you tell the user. Then run the request log's check: `~/.config/devkit/bin/devkit-requests`.
4. **Checkpoint.** Interactive: show the unit's result, any deviation from the design doc, and the unit's new questions (blockers first), then go on to the next unit. Only a blocker question waits (§2). AFK: continue.

A deviation from the design doc (a changed signature, a moved file, a test the walkthrough didn't name) is recorded for the PR body. A deviation that changes a story or a `D-n` is a blocker question.

**A big decision made during the build.** When a blocker question's answer changes a D that already has an ADR (its `ADR` cell holds a path), this PR updates that ADR to match, and when the change is a new D that strikes the old one, it moves that path into the new D's `ADR` cell: it isn't frozen until the plan's close-out merges, so no second ADR is written. Otherwise, when the answer becomes a new or changed D-n, apply the ADR bar to it ([`../../share/planner/rounds.md`](../../share/planner/rounds.md) *ADRs*). One that meets it is asked about with the question: "this would be an ADR; write one?" A yes marks the D `ADR: yes`, and this PR writes the ADR, in the format of [`../domain-modeling/ADR-FORMAT.md`](../domain-modeling/ADR-FORMAT.md), and puts its path in the D's `ADR` cell. AFK: decide it yourself, write the ADR when the decision meets the bar, put its path in the D's `ADR` cell, and list it in the close report and the PR body, so the user sees every ADR the run wrote.

## 4. Docs impact

Before the PR, in every mode and size: find the docs whose claims this change makes stale (README, `CLAUDE.md` / `AGENTS.md`, ADRs, plan docs) by grepping for the commands, flags, files and behaviours it touched, and update them. A tiny fix usually finds nothing.

## 5. Open the PR

Run the request log's check first, and build every `this PR` row still open; one you can't finish goes as [`request-log.md`](../../share/planner/request-log.md) *Closing* says, which never stops `--afk`. Then one closing commit, then the PR, whose URL goes on the log's `pr:` line:

1. **The closing commit** holds the docs updates; in AFK, the marked plan line (§1 *Plan line*) in the active slice's `design.md` (once, when the plan lives in this repo: `pr-review` honours it only there or in the plan's README/PRD, from the PR head's tree); and, when every unit of the slice, in this run or an earlier one, is built (the *Already built* block, run again now, prints `slice: complete`), the slice's §0.3 status set to `done` with README §0.1's next action moved to the next eligible slice, so the status lands with the merge.

   The same completed slice gets its *As built* notes, so the plan stays current while it is built ([`../../share/planner/plan-folder.md`](../../share/planner/plan-folder.md) *Kept current*): under each §3.n.9 unit whose build differed from the design, one line, `*As built:* <what was built instead, and why>`, taken from the run's deviations. The design text above it stays as planned. A changed decision gets its own D-n, as §2 says. Then read the other rows of §0.3: when every other slice is `done` or `dropped`, this slice's merge completes the plan, and the PR body's `Close-out:` line and the close report say the close-out PR follows the merge (`merge-pr` starts it); otherwise they name the slices still open. The external tracker doesn't reach `done` here: set it to in review when it has that state, else leave it; `/merge-pr` step 11 sets `done` after the merge. A partial slice stays `in progress`.
2. **Push:** with a clean tree, in every mode, push to the repository the PR's head lives in. Write the values of the block's `remote:`, `push remote:` and `base branch:` lines, one per line, with your file tool into a new `mktemp` file (`<args>`): the value only, without its label, leaving line 1 empty when `remote:` is empty. Run this. It pushes to the push remote: with `-u` when that is the branch's own remote, and without it when the branch pushes elsewhere or has no remote of its own (`branch.<branch>.pushRemote` or `remote.pushDefault`, a fork in a triangular setup), so the branch keeps tracking what it tracks. When the base branch is `production` it stops before pushing: tell the user, and push, open or update nothing until they confirm a PR against `production` for this specific PR; then run the push yourself and continue:

   ```bash
   ARGS="<args>"
   REMOTE=$(sed -n 1p "$ARGS"); PUSH=$(sed -n 2p "$ARGS"); BASEBRANCH=$(sed -n 3p "$ARGS")
   NP=0; [ -z "$PUSH" ] || [ "$PUSH" = . ] || NP=$(git remote get-url --push --all "$PUSH" 2>/dev/null | awk 'NF { n++ } END { print n + 0 }')
   if [ "$BASEBRANCH" = production ]; then echo "STOP: the PR would merge into production; ask the user to confirm this PR first"
   elif [ "$PUSH" = . ]; then echo "STOP: the branch pushes to this repository (push remote .); ask the user which hosted remote to push to"
   elif [ -z "$PUSH" ]; then echo "STOP: no remote to push to"
   elif [ "$NP" -gt 1 ]; then printf 'STOP: push remote %s has several push URLs; ask the user which repository to push to\n' "$PUSH"
   elif [ "$NP" -eq 0 ]; then printf 'STOP: push remote %s has no push URL\n' "$PUSH"
   elif [ "$PUSH" = "$REMOTE" ]; then git push -u "$PUSH" HEAD
   else git push "$PUSH" HEAD
   fi
   ```

   `STOP: the branch pushes to this repository` means `branch.<branch>.pushRemote`, `remote.pushDefault`, or with neither set `branch.<branch>.remote`, is `.`: someone set the branch to push nowhere hosted, so it is never pushed to the fetch remote in its place. In every mode, push, open or update nothing: ask the user which hosted remote to push to (an AFK run stops here, as it does for `production`). Then push there yourself, and in step 3 take the head from that remote's push URL instead of the block's `head: unknown`. `STOP: push remote <name> has several push URLs` is the same in every mode: git would push to each of them, and the head was read from the first, so ask the user.

3. **Open it yourself.** If an open PR already exists for this head and base (the block's `open PR: #<n>` and `PR URL:`; on `unknown`, ask `gh pr list --repo <base> --head <branch> --base <base branch> --state open --json number,url,headRepositoryOwner,headRepository` yourself, with the block's `base:`, and keep only a PR whose head owner and repository name are the block's `head:`; when either is `unknown`, ask the user which repositories), update its body with `gh pr edit <PR URL> --body-file <file>`, by URL so it can't land on a same-numbered PR in another repository, and hand off that URL. Otherwise open it through `/pr` against the block's `base branch` in its `base` repository, never through `/afk-merge`'s bare `/pr`, with the body [`pr-body.md`](pr-body.md) describes. A partial slice with a published issue references it as `Part of`, which `/pr` keeps; one with none says `No slice issue` ([`pr-body.md`](pr-body.md) *Slice issue*).

## 6. Go on, or hand off

**Interactive.** Show the PR's URL, the body's `## Assumptions & Deviations` and `## Not built` sections, and the plan's open questions, blockers first, then go on to `/pr-review` in the same turn, for exactly this PR: `gh pr view <N> --json url -q .url` must print the URL §5 step 3 handed off, and when it prints another (a fork or a second remote resolves the number elsewhere) stop and show both. From there the review, fix and merge skills carry the change on, and `/merge-pr` asks before merging where the session has no merge authority. An open blocker question is the one thing that waits here: ask it before the review.

**AFK.** Read `gh pr view <PR URL> --json isCrossRepository -q .isCrossRepository`, with the URL §5 step 3 handed off, so it reads this PR and not a same-named branch's PR in `gh`'s default repository. Run `/afk-merge <PR URL> --no-question-block` when the plan line can't reach the review: no plan folder, a plan outside the PR's repository, or a fork PR (`true`, or no answer). Otherwise run `/afk-merge <PR URL>`. Always pass the URL: `/afk-merge` then works on exactly this PR, and never looks it up again by branch name, which a same-named branch in another fork also matches. It records the questions file from the PR body in its run-state and prints it in its final report.

**Close.** Before going on (interactive) or handing off (AFK), report the PR URL, the units built and not built, the request log's open rows by level (run its check first), every question with its id and status, the docs line, the `Close-out:` line, every ADR the run wrote, any link kept local, and README §0.1's next action (or, for a plan without a planner README, the plan edits it still needs).
