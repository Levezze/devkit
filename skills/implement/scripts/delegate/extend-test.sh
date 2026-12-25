#!/bin/sh
# Moves a frozen test's baseline to a new chunk base, after the manager extended that test in a commit of its own.
# usage: extend-test.sh <run> <that commit> <new chunk base>   (the test's path stands alone on one line in <run>/rebaseline-path)
#
# It stops unless the file was unchanged from its old baseline up to that commit, and after it.
RUN=${1}; P=""; IFS= read -r P < "$RUN/rebaseline-path"
MB=$(sed -n 's/^manager-branch //p' "$RUN/ledger"); TOP=$(sed -n 's/^manager-toplevel //p' "$RUN/ledger")
CUR=$(git symbolic-ref --quiet --short HEAD 2>/dev/null) || CUR=""
NOW=$(git rev-parse --show-toplevel 2>/dev/null) || NOW=""
EXT=$(git rev-parse --verify --quiet "${2}^{commit}") || EXT=""
NEW=$(git rev-parse --verify --quiet "${3}^{commit}") || NEW=""
OLD=$(P="$P" awk '{ i = index($(0), " "); if (substr($(0), i + 1) == ENVIRON["P"]) print substr($(0), 1, i - 1) }' "$RUN/frozen")
if [ -z "$TOP" ] || [ "$NOW" != "$TOP" ] || [ "$CUR" != "$MB" ] || ! cd "$TOP"; then echo "STOP: this is $CUR in $NOW; the ledger says $MB in $TOP: ask the user"
elif [ -z "$P" ] || [ -z "$EXT" ] || [ -z "$NEW" ] || [ -z "$OLD" ] || [ "$OLD" != "${OLD%%[!0-9a-f]*}" ]; then echo "STOP: $P has no single baseline, or a commit is missing"
elif ! git merge-base --is-ancestor "$OLD" "$EXT" || ! git merge-base --is-ancestor "$EXT" "$NEW"; then echo "STOP: the extension is not between the old baseline and the new chunk base"
elif ! git diff --quiet "$OLD" "$EXT^" -- ":(literal)$P"; then echo "STOP: $P changed after its baseline and before your extension: show the user git diff $OLD $EXT^ -- $P"
elif ! git diff --quiet "$EXT" "$NEW" -- ":(literal)$P"; then echo "STOP: $P changed after your extension"
else P="$P" N="$NEW" awk '{ i = index($(0), " "); if (substr($(0), i + 1) == ENVIRON["P"]) print ENVIRON["N"] " " ENVIRON["P"]; else print }' "$RUN/frozen" > "$RUN/frozen.new" && mv "$RUN/frozen.new" "$RUN/frozen" && echo "baseline of $P is $NEW"; fi
