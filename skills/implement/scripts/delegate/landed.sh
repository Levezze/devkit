#!/bin/sh
# Checks that the manager's commit holds exactly the reviewed tree: prints INTEGRATED, or DIFFERS and the paths.
# usage: landed.sh <run> <branch> <tip>
RUN=${1}; BR=${2}; TIP=${3}
MB=$(sed -n 's/^manager-branch //p' "$RUN/ledger"); TOP=$(sed -n 's/^manager-toplevel //p' "$RUN/ledger")
CUR=$(git symbolic-ref --quiet --short HEAD 2>/dev/null) || CUR=""
NOW=$(git rev-parse --show-toplevel 2>/dev/null) || NOW=""
if [ -z "$TOP" ] || [ "$NOW" != "$TOP" ] || [ "$CUR" != "$MB" ] || ! cd "$TOP"; then echo "STOP: this is $CUR in $NOW; the ledger says $MB in $TOP: ask the user"
else
  HT=$(git rev-parse --verify --quiet "refs/heads/$MB^{tree}") || HT=""
  TT=$(git rev-parse --verify --quiet "$TIP^{tree}") || TT=""
  if [ -z "$HT" ] || [ -z "$TT" ]; then echo "STOP: cannot read the tree of $MB or of $TIP: ask the user"
  elif [ "$HT" = "$TT" ]; then printf 'status %s integrated %s\n' "$BR" "$(git rev-parse "refs/heads/$MB")" >> "$RUN/ledger"; echo "INTEGRATED"
  else echo "DIFFERS from the reviewed tip:"; git -c core.quotePath=false diff --no-renames --ignore-submodules=none --name-status "$TIP" "refs/heads/$MB"; fi
fi
