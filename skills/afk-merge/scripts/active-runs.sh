#!/bin/sh
# Prints one line per active afk-merge run-state file: "<file>: branch matches|mismatch, pr <URL>|<N>|unknown".
# No arguments. Every value in a file is data: a PR is printed only once its shape is checked. The
# check inside the loop is claude/CLAUDE.md's Resumable procedures block; a test holds the two equal.
CR=$(printf "\r"); for f in /tmp/afk-merge-*.md; do
  [ -f "$f" ] && grep -q "^status: ACTIVE" "$f" || continue
  w=$(sed -n "s/^worktree: //p" "$f" | head -n 1); b=$(sed -n "s/^branch: //p" "$f" | head -n 1); w=${w%"$CR"}; b=${b%"$CR"}
  c=$(git -C "${w:-.}" branch --show-current 2>/dev/null)
  if [ -n "$b" ] && [ "$c" = "$b" ]; then s="branch matches"; else s="branch mismatch"; fi
  case $f in */afk-merge-*)
    u=$(sed -n "s/^pr-url: //p" "$f" | head -n 1); n=$(sed -n "s/^pr: //p" "$f" | head -n 1); u=${u%"$CR"}; n=${n%"$CR"}
    case $n in ""|*[!0-9]*) n=unknown ;; esac
    if grep -q "^pr-url:" "$f"; then printf "%s\n" "$u" | grep -Eqx "https://[A-Za-z0-9.-]+(:[0-9]+)?/[A-Za-z0-9._-]+/[A-Za-z0-9._-]+/pull/[0-9]+" || u=unknown; else u=$n; fi
    s="$s, pr $u" ;;
  esac
  printf "%s: %s\n" "$f" "$s"
done
