#!/bin/sh
# Removes the worktrees and branches of finished attempts.
# usage: cleanup.sh <run> "refs/heads/delegate/<slug>/<pattern>"   (quote it: c<N>-* for one chunk, * for the whole run)
#
# It takes only this run's branches, and never runs git worktree prune, which would also drop another
# worker's worktree on a disk that isn't there right now.
RUN=${1}; PAT=${2}
TOP=$(sed -n 's/^manager-toplevel //p' "$RUN/ledger")
if [ -z "$TOP" ] || ! cd "$TOP"; then echo "STOP: no checkout recorded in $RUN/ledger"
elif case $PAT in "refs/heads/delegate/${RUN##*/delegate-}/"*) false ;; *) true ;; esac; then echo "STOP: $PAT is not under this run's branches"
else
  git for-each-ref --format='%(refname:short)' "$PAT" | while IFS= read -r BR; do
    WT=$(git worktree list --porcelain | awk -v b="branch refs/heads/$BR" '/^worktree /{ w = substr($(0), 10) } $(0) == b { print w }')
    if [ -n "$WT" ]; then git worktree unlock "$WT" 2>/dev/null; git worktree remove --force "$WT" || { echo "STOP: could not remove $WT"; continue; }; fi
    git branch -q -D "$BR" && echo "removed $BR"
  done
fi
