#!/usr/bin/env bash
# Prints what to fetch a PR's repository from: the remote whose URL names it, whatever the transport, else its own URL. In a contributor's clone that remote is often not origin.
# Arguments: <checkout> <repository URL, https://HOST/OWNER/NAME>
norm() { printf '%s\n' "$1" | tr 'A-Z' 'a-z' | sed -E 's#^[a-z+]+://##; s#^[^@/]*@##; s#^([^/:]+):#\1/#; s#\.git/*$##; s#/+$##'; }
REMOTES=$(git -C "$1" remote) || { echo "STOP: cannot list remotes" >&2; exit 1; }
WANT=$(norm "$2")
while IFS= read -r rem; do
  [ -n "$rem" ] && [ "$(norm "$(git -C "$1" config --get "remote.$rem.url")")" = "$WANT" ] && { printf '%s\n' "$rem"; exit 0; }
done <<REMOTES
$REMOTES
REMOTES
printf '%s\n' "$2.git"
