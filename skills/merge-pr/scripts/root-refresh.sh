#!/usr/bin/env bash
# Fast-forwards the root checkout's default branch to origin's, from any worktree. Prints one `root-refresh:` line; always exits 0. It never merges, rebases or forces: what it can't do is `BLOCKED — <why>`.
# Arguments: none.
say() { printf 'root-refresh: %s\n' "$1"; exit 0; }
COMMON=$(git rev-parse --path-format=absolute --git-common-dir)
case $COMMON in */.git) ROOT=${COMMON%/.git} ;; *) say "skipped: this repository has no root checkout" ;; esac
DEFAULT=$(git -C "$ROOT" symbolic-ref --quiet --short refs/remotes/origin/HEAD 2>/dev/null | sed 's|^origin/||'); DEFAULT=${DEFAULT:-main}
git -C "$ROOT" fetch origin --quiet || say "BLOCKED — could not fetch origin, so nothing says whether $DEFAULT is current"
BEHIND=$(git -C "$ROOT" rev-list --count "$DEFAULT..origin/$DEFAULT") || say "BLOCKED — cannot compare $DEFAULT with origin/$DEFAULT"
[ "$BEHIND" != 0 ] || say "$ROOT $DEFAULT already current"
HOLDER=$(git -C "$ROOT" worktree list --porcelain | B="branch refs/heads/$DEFAULT" awk '/^worktree / { w = substr($0, 10) } $0 == ENVIRON["B"] { print w }')
[ "$HOLDER" = "$ROOT" ] || say "BLOCKED — $DEFAULT is $BEHIND behind but held by ${HOLDER:-no worktree}, not the root"
git -C "$ROOT" merge-base --is-ancestor "$DEFAULT" "origin/$DEFAULT" || say "BLOCKED — $DEFAULT diverged (local commits)"
git -C "$ROOT" merge --ff-only "origin/$DEFAULT" --quiet || say "BLOCKED — $DEFAULT is $BEHIND behind, and git refused the fast-forward (its reason is above)"
say "fast-forwarded $BEHIND commit(s)"
