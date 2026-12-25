#!/usr/bin/env bash
# Stops a PR to devkit itself from being judged by its own scripts: prints a STOP line and fails when the checkout those scripts lie in is at a commit of the PR, its head or an earlier one in its history (one a rebase dropped is not seen). It catches a mistake, not an attack: a PR can change this file too, so a stranger's never goes into the installed checkout.
# Arguments: <the running script's folder> <PR head> <PR base commit> <a checkout that has the PR's commits>
# The two can be separate clones: the first says where it is, the second whose commit that is.
A=$(git -C "$1" rev-parse HEAD 2>/dev/null) || exit 0
git -C "$4" merge-base --is-ancestor "$A" "$2" 2>/dev/null || exit 0
git -C "$4" merge-base --is-ancestor "$A" "$3" 2>/dev/null
case $? in
  0) exit 0 ;;
  1) ;;
  *) echo "STOP: cannot tell whether $1 is at a commit of this PR, since the base $3 is not in $4"; exit 1 ;;
esac
echo "STOP: this PR would be judged by its own scripts: $1 is at one of its commits. Put that checkout back on the base (git fetch, then git checkout --detach $3), give the PR a worktree of its own (git worktree add <a new folder> <its branch>), and start again"
exit 1
