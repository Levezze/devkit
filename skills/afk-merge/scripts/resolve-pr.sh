#!/bin/sh
# Settles which PR this run works on, and stops when this checkout can't safely work on it.
# Arguments: <file holding the PR's URL, or an empty line> <file holding this run's run-state path>.
# Both values are data someone else can choose (the second is a /tmp file name), so they come in
# files, and the URL reaches gh only once it has a pull-request URL's shape.
#
# Prints "pr:", "pr url:", "base branch:" and "state file:", or "pr: none", or "STOP: <why>".
#
# With a URL it reads that PR. Without one it takes the only open PR from a branch of this name, and
# only when that PR's head is this checkout's HEAD: another fork can have a branch of the same name.
# Either way:
# - the PR is open;
# - this branch pushes to the PR's head, since fixes are pushed from here. The push remote is
#   branch.<name>.pushRemote, else remote.pushDefault, else the branch's remote, else the only one,
#   else origin, and every one of its push URLs must name the PR's repository, since git pushes to
#   each. An https URL's port counts; an SSH host is what ssh -G makes of it (on_host in share/shell/git.sh).
#   Where the push goes can't be told from a push refspec, push.default=matching, upstream without an
#   upstream, a mirror remote, a remote of "." or a local path, so each of those stops it;
# - gh reads the same PR by its number here: /pr-review and /merge-pr take a number, and gh resolves
#   one in its default repository, which may be another fork;
# - no other run's ACTIVE file sits at this PR's run-state path.
ARGS=${1}
CURF=${2}
CR=$(printf '\r')
LIB=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd -P)/../../../share/shell/git.sh
[ -f "$LIB" ] || LIB=$HOME/.config/devkit/share/shell/git.sh
[ -f "$LIB" ] || { echo "STOP: share/shell/git.sh is missing: re-run devkit's installer"; exit 1; }
. "$LIB"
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
