#!/bin/sh
# Prints where the branch stands: its remotes, base, open PR and unshipped commits, and a slice's built and remaining units.
# usage: state.sh <args>   (a file: line 1 the design doc or empty, line 2 skipped unit IDs, line 3 units built that the doc doesn't record)
#
# It only reads, and every remote and gh call ends after about 10 seconds: what doesn't answer is
# printed as unknown, and the rest still prints. Run it from the repository root.
#
# The remote is the branch's own, else the only one, else origin; its default branch is the one it
# advertises now, else the cached one. When gh names the base repository and one of the remotes
# points at it (same host, owner and name), that remote's copy of the base branch is fetched and
# counted against instead, since that is where the PR merges. A push remote of `.` (git's name for
# this repository) is kept and never replaced by a hosted one. The head is the repository git pushes
# to; it is unknown for a filesystem remote, for `.`, and on another host than the base. An open PR
# counts only when its head owner, repository and branch are this branch's: a branch of the same name
# in another fork never matches.
LIB=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd -P)/../../../share/shell/git.sh
[ -f "$LIB" ] || LIB=$HOME/.config/devkit/share/shell/git.sh
[ -f "$LIB" ] || { echo "STOP: share/shell/git.sh is missing: re-run devkit's installer"; exit 1; }
. "$LIB"
ARGS=${1}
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
