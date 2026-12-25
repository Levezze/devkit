#!/usr/bin/env bash
# The review gate: does this PASS cover the exact commit that would merge? Prints a STOP line for each reason it doesn't, else `accepted head: <sha>`; always the body's hold lines as `HOLD: <line>` and `holds: none | <digest> | unread`. With `merge`, it then merges that head in the same call.
# Arguments: <PR number> <the review's final.md> [merge <none, or the digest the user said yes to> [squash | merge | rebase]]
#
# It rechecks everything at merge time, because the base can gain a review rule, or the body can
# raise its tier, while a build runs or the user is asked, and --match-head-commit sees neither. The
# seconds between its reads and the merge stay open: branch-protection.md, beside the skill.
#
# The local config layers (workflow.local.md) are resolved in the checkout the review ran in, which
# its run directory records; when that is no longer a checkout of this repository, in this one.
N="$1"; F="$2"; MODE="${3:-}"; H="${4:-}"; STRATEGY="${5:-squash}"
HERE=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd -P); SHARE=$HERE/../../../share/review; [ -d "$SHARE" ] || SHARE=~/.config/devkit/share/review
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT; G=$(git rev-parse --show-toplevel); STOPPED=
stop() { echo "STOP: $*"; STOPPED=1; }
field() { grep -m1 "^$1: " "$F" | sed "s/^$1: //"; }
case $N in ''|*[!0-9]*) echo "STOP: not a PR number"; exit 1 ;; esac
case $MODE in ''|merge) ;; *) echo "STOP: the third argument is merge or nothing"; exit 1 ;; esac
case $STRATEGY in squash|merge|rebase) ;; *) echo "STOP: the strategy is squash, merge or rebase"; exit 1 ;; esac
[ -f "$SHARE/policy.sh" ] || { echo "STOP: devkit's share/review is not installed: re-run its installer"; exit 1; }
[ -n "$G" ] || { echo "STOP: not in a checkout of the repository"; exit 1; }
HEAD_OID=$(gh pr view "$N" --json headRefOid -q .headRefOid)
[ -z "$HEAD_OID" ] || [ "$(git -C "$HERE" rev-parse HEAD 2>/dev/null)" != "$HEAD_OID" ] || { echo "STOP: this PR would be judged by its own scripts: $HERE holds its head. Give the PR a worktree of its own and put that checkout back on the base branch"; exit 1; }

[ "$(grep -m1 '^Verdict: ' "$F")" = "Verdict: PASS" ] || stop "the review's verdict is not PASS"
[ "$(field 'Security')" = pass ] || stop "the review has no passing security check"
R=$(field 'Reviewed head'); BASE_LINE=$(field 'Base')
[ -n "$R" ] && [ -n "$BASE_LINE" ] || stop "the review has no Reviewed head or Base line"
URL=$(gh pr view "$N" --json url -q .url)
[ -n "$URL" ] && [ "$(field 'PR')" = "$URL" ] || stop "the review is of another PR"

# The head and the base are those of the PR's own repository. The base gaining commits is fine; a
# new merge base or another base branch isn't.
BASE=$(gh pr view "$N" --json baseRefName -q .baseRefName)
BASE_OID=$(gh pr view "$N" --json baseRefOid -q .baseRefOid)
REPO=$(printf '%s\n' "$URL" | sed 's#/pull/[0-9]*$##')
SRC=$(bash "$SHARE/pr-remote.sh" "$G" "$REPO") || stop "cannot list remotes"
{ git -C "$G" fetch -q "$SRC" "pull/$N/head" && [ "$(git -C "$G" rev-parse FETCH_HEAD)" = "$HEAD_OID" ]; } || stop "could not fetch the PR head, or it moved"
git -C "$G" fetch -q "$SRC" "$BASE_OID" || stop "could not fetch the base"
[ "$R" = "$HEAD_OID" ] || stop "the code changed after the review"
MB=$(git -C "$G" merge-base "$BASE_OID" "$HEAD_OID") && [ "$BASE @ $MB" = "$BASE_LINE" ] || stop "the base changed after the review"

POLICY=$(field 'Policy'); [ -n "$POLICY" ] || stop "the review has no Policy line"
RWT=$(cat "$(dirname "$F")/pr/WT" 2>/dev/null); CO=$G; common() { git -C "$1" rev-parse --path-format=absolute --git-common-dir 2>/dev/null; }
[ -n "$RWT" ] && [ -d "$RWT" ] && [ "$(common "$RWT")" = "$(common "$G")" ] && CO=$RWT
READ=1; bash "$SHARE/policy.sh" "$N" "$T" "$CO" "$BASE_OID" || { READ=; STOPPED=1; }
if [ -f "$T/body" ]; then
  tr -d '\r' < "$T/body" | grep -i -E '^[[:space:]>*_#+-]*([0-9]+[.)][[:space:]]*)?(\[[ xX]\][[:space:]]*)?[*_]*holds the merge[*_]*:' > "$T/holds"
  [ $? -le 1 ] && HOLDS=none && { [ ! -s "$T/holds" ] || HOLDS=$(git -C "$G" hash-object --stdin < "$T/holds"); } && [ -n "$HOLDS" ] || { HOLDS=; stop "cannot read the PR body's hold lines"; }
else HOLDS=; fi
[ -z "$HOLDS" ] || sed 's/^/HOLD: /' "$T/holds"; echo "holds: ${HOLDS:-unread}"
if [ -z "$READ" ] || [ "$POLICY" = "$(cat "$T/POLICY")" ]; then :
elif [ -n "$RWT" ] && [ "$CO" != "$RWT" ]; then stop "the review resolved its local policy in $RWT, which is no longer a checkout of this repository, and the policy resolved in $G differs: run the merge from a checkout with the reviewed workflow.local.md, or a fresh /pr-review"
else stop "the base's review policy changed after the review"; fi

HOST=${REPO#*://}; HOST=${HOST%%/*}; OWNER=${REPO%/*}; OWNER=${OWNER##*/}; NAME=${REPO##*/}
Q=$(gh api --hostname "$HOST" graphql -F n="$N" -f o="$OWNER" -f r="$NAME" -f query='query($o:String!,$r:String!,$n:Int!){repository(owner:$o,name:$r){pullRequest(number:$n){isMergeQueueEnabled}}}' -q .data.repository.pullRequest.isMergeQueueEnabled)
[ "$Q" = false ] || stop "the base branch uses a merge queue, or gh can't say whether it does: a queued merge lands later, so the policy can't be rechecked at merge time"
[ -z "$STOPPED" ] && echo "accepted head: $HEAD_OID"
[ -n "$MODE" ] || { [ -z "$STOPPED" ]; exit; }

case $H in none) ;; ''|*[!0-9a-f]*) H=; stop "the holds value is neither none nor a digest" ;; esac
[ -z "$H" ] || [ -z "$HOLDS" ] || [ "$HOLDS" = none ] || [ "$HOLDS" = "$H" ] || stop "the PR body holds the merge with lines step 5 did not put to the user"
[ -z "$STOPPED" ] && [ -n "$HEAD_OID" ] && gh pr merge "$N" "--$STRATEGY" --match-head-commit "$HEAD_OID"
