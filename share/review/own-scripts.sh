#!/usr/bin/env bash
# Stops a PR to devkit itself from being judged by its own scripts: prints a STOP line and fails when the checkout those scripts lie in is at a commit of the PR, its head or an earlier one. It catches a mistake, not an attack: a PR can change this file too, so a stranger's never goes into the installed checkout.
# Arguments: <the running script's folder> <PR head> <PR base commit>
A=$(git -C "$1" rev-parse HEAD 2>/dev/null) || exit 0
[ "$A" = "$2" ] || {
  git -C "$1" merge-base --is-ancestor "$A" "$2" 2>/dev/null || exit 0
  git -C "$1" merge-base --is-ancestor "$A" "$3" 2>/dev/null; [ $? = 1 ] || exit 0
}
echo "STOP: this PR would be judged by its own scripts: $1 is at one of its commits. Judge it by the base: git worktree add --detach <a new folder> $3, then follow /pr-review and /merge-pr as they are written there, and remove it afterwards"
exit 1
