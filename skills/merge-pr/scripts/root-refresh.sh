#!/usr/bin/env bash
# Fast-forwards the root checkout's default branch to origin's, from any worktree. Prints one `root-refresh:` line; always exits 0.
# Arguments: none.
ROOT=$(dirname "$(git rev-parse --path-format=absolute --git-common-dir)")
DEFAULT=$(git -C "$ROOT" symbolic-ref --quiet --short refs/remotes/origin/HEAD 2>/dev/null | sed 's|^origin/||'); DEFAULT=${DEFAULT:-main}
git -C "$ROOT" fetch origin --quiet
BEHIND=$(git -C "$ROOT" rev-list --count "$DEFAULT..origin/$DEFAULT" 2>/dev/null || echo 0)
HOLDER=$(git -C "$ROOT" worktree list | awk -v b="[$DEFAULT]" '$NF==b{print $1}')
if [ "$BEHIND" = "0" ]; then echo "root-refresh: $ROOT $DEFAULT already current"
elif [ "$HOLDER" != "$ROOT" ]; then echo "root-refresh: BLOCKED — $DEFAULT is $BEHIND behind but held by ${HOLDER:-no worktree}, not the root"
elif ! git -C "$ROOT" merge-base --is-ancestor "$DEFAULT" "origin/$DEFAULT"; then echo "root-refresh: BLOCKED — $DEFAULT diverged (local commits)"
else git -C "$ROOT" merge --ff-only "origin/$DEFAULT" --quiet && echo "root-refresh: fast-forwarded $BEHIND commit(s)"; fi
