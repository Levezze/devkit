#!/bin/sh
# Starts a delegated run: checks that the checkout is clean and reserves /tmp/delegate-<slug>, printed as RUN=.
# usage: reserve.sh <slug>   (lowercase letters, digits and hyphens)
#
# mkdir either succeeds or fails, so two runs never share a folder or the delegate/<slug>/ branches.
# Registered worktrees inside the checkout don't make it dirty. The ledger it writes names the
# manager's branch and checkout, so that a later script can tell when it runs somewhere else.
SLUG=${1}; RUN="/tmp/delegate-$SLUG"
TOP=$(git rev-parse --show-toplevel 2>/dev/null) || TOP=""
BR=$(git symbolic-ref --quiet --short HEAD 2>/dev/null) || BR=""
case $SLUG in ""|*[!a-z0-9-]*) SLUG="" ;; esac
if [ -z "$SLUG" ]; then echo "STOP: the slug must be lowercase letters, digits and hyphens"
elif [ -z "$TOP" ] || [ -z "$BR" ] || ! cd "$TOP"; then echo "STOP: not on a branch in a git checkout"
else
  ST=$(git diff --cached --name-only && git -c core.quotePath=false status --porcelain=v1 -uall --no-renames) || ST="git status failed"
  DIRTY=$(printf '%s\n' "$ST" | while IFS= read -r l; do [ -n "$l" ] || continue
    p=${l#???}; case $l in ("?? "*/) git worktree list --porcelain | grep -Fxq "worktree $TOP/${p%/}" && continue ;; esac; printf '%s\n' "$l"; done)
  if [ -n "$DIRTY" ]; then printf 'STOP: the checkout is not clean:\n%s\n' "$DIRTY"
  elif ! ( umask 077; mkdir "$RUN" && { chmod 700 "$RUN" || :; } ) 2>/dev/null; then echo "STOP: $RUN exists: another run holds this slug"
  elif [ -n "$(git for-each-ref --format=x "refs/heads/delegate/$SLUG")" ]; then rmdir "$RUN"; echo "STOP: branches under delegate/$SLUG exist"
  else printf 'manager-branch %s\nmanager-toplevel %s\n' "$BR" "$TOP" > "$RUN/ledger" && : > "$RUN/frozen" && echo "RUN=$RUN"; fi
fi
