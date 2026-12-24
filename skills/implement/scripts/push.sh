#!/bin/sh
# Pushes the branch to the repository its PR comes from, or prints a STOP and pushes nothing.
# usage: push.sh <args>   (a file with the values state.sh printed: line 1 remote, line 2 push remote, line 3 base branch)
#
# It sets the upstream (-u) only when the push remote is the branch's own, so that a branch that
# pushes to a fork keeps tracking what it tracks. git pushes to every push URL a remote has, and the
# head was read from the first, so several of them stop it.
ARGS=${1}
REMOTE=$(sed -n 1p "$ARGS"); PUSH=$(sed -n 2p "$ARGS"); BASEBRANCH=$(sed -n 3p "$ARGS")
NP=0; [ -z "$PUSH" ] || [ "$PUSH" = . ] || NP=$(git remote get-url --push --all "$PUSH" 2>/dev/null | awk 'NF { n++ } END { print n + 0 }')
if [ "$BASEBRANCH" = production ]; then echo "STOP: the PR would merge into production; ask the user to confirm this PR first"
elif [ "$PUSH" = . ]; then echo "STOP: the branch pushes to this repository (push remote .); ask the user which hosted remote to push to"
elif [ -z "$PUSH" ]; then echo "STOP: no remote to push to"
elif [ "$NP" -gt 1 ]; then printf 'STOP: push remote %s has several push URLs; ask the user which repository to push to\n' "$PUSH"
elif [ "$NP" -eq 0 ]; then printf 'STOP: push remote %s has no push URL\n' "$PUSH"
elif [ "$PUSH" = "$REMOTE" ]; then git push -u "$PUSH" HEAD
else git push "$PUSH" HEAD
fi
