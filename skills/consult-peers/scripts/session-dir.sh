#!/bin/sh
# Makes the directory a consult keeps its files in, owner-only before it holds a word of the user's, and prints its path.
# Arguments: <host>, the chat's key: letters, digits and "-"; or --once, for a one-off consult. Run it inside the repository.
#
# A chat's directory sits under the git common dir: every worktree sees it, it outlives a worktree, and git never commits it.
# A one-off's is a new temporary directory, in no repository, with the empty folder its peers start in. Its path then
# stands for <host> in the other scripts, and here, where it is only checked.
case ${1:-} in
  --once) D=$(mktemp -d "${TMPDIR:-/tmp}/consult.XXXXXX") && mkdir "$D/empty" && printf '%s\n' "$D"; exit ;;
  /*/consult.*) [ -O "$1" ] && [ -d "$1/empty" ] && printf '%s\n' "$1" && exit; echo "STOP: that is no one-off directory" >&2; exit 2 ;;
  ''|-*|*[!A-Za-z0-9-]*) echo "STOP: the host key is not letters, digits and -" >&2; exit 2 ;;
esac
D=$(git rev-parse --path-format=absolute --git-common-dir) && D="$D/devkit/consult-peers/${1}" && mkdir -p "$D" && chmod 700 "$D" && printf '%s\n' "$D"
