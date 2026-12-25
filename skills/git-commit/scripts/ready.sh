#!/bin/sh
# Says whether a commit can start: prints "ready to commit", or STOP when git is in the middle of something or files are staged.
# usage: ready.sh   (no arguments; run it in the checkout)
LIB=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd -P)/../../../share/shell/git.sh
[ -f "$LIB" ] || LIB=$HOME/.config/devkit/share/shell/git.sh
[ -f "$LIB" ] || { echo "STOP: share/shell/git.sh is missing: re-run devkit's installer"; exit 1; }
. "$LIB"
OP=$(in_progress)
if [ -n "$OP" ]; then printf 'STOP: a git operation is in progress (%s); finish or abort it first\n' "${OP# }"
elif [ -n "$(git diff --cached --name-only)" ]; then echo "STOP: something else is already staged:"; git diff --cached --name-only
else echo "ready to commit"
fi
