#!/bin/sh
# Writes a reviewed attempt into the manager's working tree, unstaged, and lists its paths in <run>/paths.
# usage: integrate.sh <run> <branch> <tip>   (the tip the last review.sh printed)
#
# It stops unless HEAD and the branch are exactly what that review saw, the checkout is clean, no
# submodule changes and no path has a newline. The patch doesn't depend on the user's diff settings.
RUN=${1}; BR=${2}; TIP=${3}
MB=$(sed -n 's/^manager-branch //p' "$RUN/ledger"); TOP=$(sed -n 's/^manager-toplevel //p' "$RUN/ledger")
LAST=$(awk -v b="$BR" '$(1) == "review" && $(2) == b { l = $(3) " " $(4) } END { print l }' "$RUN/ledger")
CUR=$(git symbolic-ref --quiet --short HEAD 2>/dev/null) || CUR=""
NOW=$(git rev-parse --show-toplevel 2>/dev/null) || NOW=""
if [ -z "$TOP" ] || [ "$NOW" != "$TOP" ] || [ "$CUR" != "$MB" ] || ! cd "$TOP"; then echo "STOP: this is $CUR in $NOW; the ledger says $MB in $TOP: ask the user"
else
  ST=$(git diff --cached --name-only && git -c core.quotePath=false status --porcelain=v1 -uall --no-renames) || ST="git status failed"
  DIRTY=$(printf '%s\n' "$ST" | while IFS= read -r l; do [ -n "$l" ] || continue
    p=${l#???}; case $l in ("?? "*/) git worktree list --porcelain | grep -Fxq "worktree $TOP/${p%/}" && continue ;; esac; printf '%s\n' "$l"; done)
  if [ "$LAST" != "onto=$(git rev-parse HEAD) tip=$TIP" ]; then echo "STOP: your HEAD or the tip is not what the last review of $BR saw: run the review block again"
  elif [ "$(git rev-parse --verify --quiet "refs/heads/$BR")" != "$TIP" ]; then echo "STOP: $BR is not at the reviewed tip: run the review block again"
  elif [ -n "$DIRTY" ]; then printf 'STOP: the checkout is not clean: ask the user:\n%s\n' "$DIRTY"
  elif git diff --no-color --no-renames --ignore-submodules=none --raw HEAD "$TIP" | grep -Eq '^:[0-7]+ 160000 |^:160000 '; then echo "STOP: the chunk changes a submodule: ask the user"
  elif git diff --quiet --ignore-submodules=none HEAD "$TIP"; then printf 'status %s empty\n' "$BR" >> "$RUN/ledger"; echo "EMPTY: nothing to integrate"
  elif ! git diff -z --no-renames --ignore-submodules=none --name-only HEAD "$TIP" > "$RUN/paths.z"; then echo "STOP: could not list the changed paths: ask the user"
  elif ! LC_ALL=C tr -d '\n' < "$RUN/paths.z" | cmp -s - "$RUN/paths.z"; then echo "STOP: a changed path has a newline in its name, or the scan failed: ask the user"
  elif ! LC_ALL=C tr '\0' '\n' < "$RUN/paths.z" > "$RUN/paths"; then echo "STOP: could not write $RUN/paths: ask the user"
  elif ! git diff --no-ext-diff --no-textconv --no-color --ignore-submodules=none -U3 --src-prefix=a/ --dst-prefix=b/ --binary HEAD "$TIP" | git apply --whitespace=nowarn; then echo "STOP: git apply failed and changed nothing: ask the user"
  else echo "APPLIED: commit the paths in $RUN/paths"; fi
fi
