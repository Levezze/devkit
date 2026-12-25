#!/bin/sh
# Records an attempt in the ledger before its coder starts.
# usage: attempt.sh <run> <branch> <chunk base> <start>   (the last two are commits; the start descends from the base)
RUN=${1}; BR=${2}
BASE=$(git rev-parse --verify --quiet "${3}^{commit}") || BASE=""
FROM=$(git rev-parse --verify --quiet "${4}^{commit}") || FROM=""
if [ -z "$BASE" ] || [ -z "$FROM" ]; then echo "STOP: the chunk base or the attempt start is not a commit"
elif ! git merge-base --is-ancestor "$BASE" "$FROM"; then echo "STOP: the attempt start does not descend from the chunk base"
elif grep -q "^attempt $BR " "$RUN/ledger"; then echo "STOP: $BR is already in the ledger: use the next attempt number"
else printf 'attempt %s base=%s from=%s\n' "$BR" "$BASE" "$FROM" >> "$RUN/ledger" && echo "attempt $BR from=$FROM"; fi
