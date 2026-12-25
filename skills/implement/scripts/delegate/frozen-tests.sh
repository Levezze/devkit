#!/bin/sh
# Prints FROZEN CHANGED: for each of the manager's tests that differs from its baseline at HEAD.
# usage: frozen-tests.sh <run>
RUN=${1}
MB=$(sed -n 's/^manager-branch //p' "$RUN/ledger"); TOP=$(sed -n 's/^manager-toplevel //p' "$RUN/ledger")
CUR=$(git symbolic-ref --quiet --short HEAD 2>/dev/null) || CUR=""
NOW=$(git rev-parse --show-toplevel 2>/dev/null) || NOW=""
if [ -z "$TOP" ] || [ "$NOW" != "$TOP" ] || [ "$CUR" != "$MB" ] || ! cd "$TOP"; then echo "STOP: this is $CUR in $NOW; the ledger says $MB in $TOP: ask the user"
else while IFS= read -r L || [ -n "$L" ]; do P=${L#* }; [ "$P" = "$L" ] || git diff --quiet "${L%% *}" HEAD -- ":(literal)$P" || echo "FROZEN CHANGED: $P"; done < "$RUN/frozen"; echo "frozen check done"; fi
