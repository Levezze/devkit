#!/usr/bin/env bash
# Copies a README.md or questions.md the PR body names from the PR's merge commit, never from the checkout. Prints `plan file: <copy>`, `no plan file at the merge commit`, or a STOP line.
# Arguments: <PR number> <file whose only line is the repository-relative path>
HERE=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd -P); SHARE=$HERE/../../../share/review; [ -d "$SHARE" ] || SHARE=~/.config/devkit/share/review
N="$1"; P=$(cat "$2"); TAB=$(printf '\t')
SHA=$(gh pr view "$N" --json mergeCommit -q .mergeCommit.oid 2>/dev/null)
REPO=$(gh pr view "$N" --json url -q .url 2>/dev/null | sed 's#/pull/[0-9]*$##')
SRC=$(bash "$SHARE/pr-remote.sh" . "$REPO") || SRC="$REPO.git"
if [ -z "$SHA" ]; then echo "STOP: no merge commit for the PR"
elif [ "$(printf '%s' "$P" | wc -l | tr -d ' ')" != 0 ]; then echo "STOP: not a normalized repository-relative path"
elif case "$P" in README.md|*/README.md|questions.md|*/questions.md) false ;; *) true ;; esac; then echo "STOP: not a README.md or questions.md path"
elif case "/$P/" in *//*|*/../*|*/./*) true ;; *) false ;; esac; then echo "STOP: not a normalized repository-relative path"
elif ! { git cat-file -e "$SHA^{commit}" 2>/dev/null || git fetch -q "$SRC" "$SHA"; }; then echo "STOP: cannot fetch the merge commit"
else
  E=$(GIT_LITERAL_PATHSPECS=1 git ls-tree --full-tree "$SHA" -- "$P")
  meta=${E%%"$TAB"*}; mode=${meta%% *}; oid=${meta##* }
  case "$mode" in
    "") echo "no plan file at the merge commit" ;;
    100644|100755) OUT=$(mktemp) && git cat-file blob "$oid" > "$OUT" && echo "plan file: $OUT" ;;
    *) echo "STOP: not a regular file at the merge commit" ;;
  esac
fi
