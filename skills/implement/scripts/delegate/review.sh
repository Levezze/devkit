#!/bin/sh
# Gets an attempt ready to review and prints its worktree, base, onto, tip and changed paths.
# usage: review.sh <run> <branch>   (from the manager's checkout, which it never changes)
#
# It finds the branch's worktree, or attaches one again under <run>, commits what the coder left
# uncommitted, and merges the manager's branch in when something landed there since the chunk base, so
# that what is reviewed is what lands. Its commits skip the hooks: the coder's branch is transport.
RUN=${1}; BR=${2}
MB=$(sed -n 's/^manager-branch //p' "$RUN/ledger"); TOP=$(sed -n 's/^manager-toplevel //p' "$RUN/ledger")
BASE=$(awk -v b="$BR" '$(1) == "attempt" && $(2) == b { sub(/^base=/, "", $(3)); print $(3) }' "$RUN/ledger")
CUR=$(git symbolic-ref --quiet --short HEAD 2>/dev/null) || CUR=""
NOW=$(git rev-parse --show-toplevel 2>/dev/null) || NOW=""
if [ -z "$TOP" ] || [ "$NOW" != "$TOP" ] || [ "$CUR" != "$MB" ] || ! cd "$TOP"; then echo "STOP: this is $CUR in $NOW; the ledger says $MB in $TOP: ask the user"
elif [ -z "$BASE" ]; then echo "STOP: $BR has no attempt in $RUN/ledger"
elif ! git rev-parse --verify --quiet "refs/heads/$BR" >/dev/null; then echo "STOP: no branch $BR: the coder stopped before creating it; delegate the chunk again"
else
  WT=$(git worktree list --porcelain | awk -v b="branch refs/heads/$BR" '/^worktree /{ w = substr($(0), 10) } $(0) == b { print w }')
  if [ -n "$WT" ] && [ ! -d "$WT" ]; then git worktree unlock "$WT" 2>/dev/null; git worktree remove --force "$WT" && WT=""; fi
  [ -n "$WT" ] || { WT="$(mktemp -d "$RUN/wt.XXXXXX")/wt" && git worktree add -q "$WT" "$BR"; } || WT=""
  WTOP=$(cd "$(git -C "$WT" rev-parse --show-toplevel 2>/dev/null)" 2>/dev/null && pwd -P) || WTOP=""
  WREAL=$(cd "$WT" 2>/dev/null && pwd -P) || WREAL=""
  ONTO=$(git rev-parse HEAD)
  if [ -z "$WT" ] || [ -z "$WREAL" ] || [ "$WTOP" != "$WREAL" ] || [ "$(git -C "$WT" branch --show-current)" != "$BR" ]; then echo "STOP: no worktree of its own holds $BR (${WT:-none}): ask the user"
  elif git -C "$WT" rev-parse --verify --quiet MERGE_HEAD >/dev/null; then echo "STOP: a merge is in progress in $WT: resolve it, make a transport commit, run this again"
  elif ! LEFT=$(git -C "$WT" status --porcelain -uall); then echo "STOP: git status failed in $WT: ask the user"
  elif [ -n "$LEFT" ] && ! { git -C "$WT" add -A && git -C "$WT" -c core.hooksPath=/dev/null commit -q --no-verify --no-gpg-sign -m "wip: leftover"; }; then echo "STOP: could not commit the leftovers in $WT: ask the user"
  elif [ -n "$(git -C "$WT" status --porcelain -uall 2>&1)" ]; then echo "STOP: $WT still has uncommitted changes: ask the user"
  elif ! git merge-base --is-ancestor "$BASE" "$(git -C "$WT" rev-parse HEAD)"; then echo "STOP: $BR does not descend from its chunk base: discard the attempt"
  elif ! git merge-base --is-ancestor "$BASE" "$ONTO"; then echo "STOP: your branch no longer contains the chunk base: ask the user"
  elif ! git merge-base --is-ancestor "$ONTO" "$(git -C "$WT" rev-parse HEAD)" && ! git -C "$WT" -c core.hooksPath=/dev/null merge -q --no-ff --no-verify --no-gpg-sign --no-edit "$ONTO"; then
    if git -C "$WT" rev-parse --verify --quiet MERGE_HEAD >/dev/null; then echo "STOP: merging your branch into $BR conflicts: resolve it in $WT, make a transport commit, run this again"
    else echo "STOP: the merge into $BR did not start: fix the error above, run this again"; fi
  else
    TIP=$(git -C "$WT" rev-parse HEAD)
    printf 'review %s onto=%s tip=%s\n' "$BR" "$ONTO" "$TIP" >> "$RUN/ledger"
    printf 'worktree: %s\nbase: %s\nonto: %s\ntip: %s\n' "$WT" "$BASE" "$ONTO" "$TIP"
    git -c core.quotePath=false diff --no-renames --ignore-submodules=none --name-status "$ONTO" "$TIP"
    git diff --no-color --no-renames --ignore-submodules=none --raw "$ONTO" "$TIP" | grep -E '^:[0-7]+ 160000 |^:160000 ' | sed 's/^/SUBMODULE: /'
    while IFS= read -r L || [ -n "$L" ]; do P=${L#* }; [ "$P" = "$L" ] || git diff --quiet "${L%% *}" "$TIP" -- ":(literal)$P" || echo "FROZEN CHANGED: $P"; done < "$RUN/frozen"
  fi
fi
