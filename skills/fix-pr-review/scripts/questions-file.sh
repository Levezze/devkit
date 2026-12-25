#!/bin/sh
# Says which file of a plan folder keeps its open questions: prints "questions file ok: README.md" or "... questions.md", or a STOP.
# usage: questions-file.sh <file>   (the file holds the plan folder on one line, relative to the repository root, no trailing slash)
#
# The PR names the folder, so it is read as data and has to be a real folder inside the checkout,
# reached through no symlink. A README.md that is a link or no regular file stops it even without a
# §0.6: the folder isn't plainly the plan's.
P=$(cat "${1}"); TOP=$(cd "$(git rev-parse --show-toplevel)" && pwd -P); D=; F=
stop() { echo "STOP: $*"; }
if [ -z "$P" ] || [ "$(printf '%s' "$P" | wc -l)" -ne 0 ]; then stop "one plan folder, on one line"
elif case "$P" in -*|*/) true ;; *) false ;; esac; then stop "a leading dash or a trailing slash"
elif case "$P" in *'"'*|*'$'*|*'`'*|*'\'*) true ;; *) false ;; esac; then stop "shell metacharacters in the plan folder"
elif case "/$P/" in //*|*/../*|*/./*|*//*) true ;; *) false ;; esac; then stop "not a normalized path inside the checkout"
elif ! D=$(cd "$TOP/$P" 2>/dev/null && pwd -P); then stop "no such plan folder"
elif [ "$D" != "$TOP/$P" ]; then stop "the plan folder is reached through a symlink"
elif [ -L "$D/README.md" ] || { [ -e "$D/README.md" ] && [ ! -f "$D/README.md" ]; }; then stop "README.md is not a regular file"
elif [ -f "$D/README.md" ] && grep -q -x -F '## §0.6 Open questions' "$D/README.md"; then F=README.md
elif [ -L "$D/questions.md" ] || { [ -e "$D/questions.md" ] && [ ! -f "$D/questions.md" ]; }; then stop "questions.md is not a regular file"
else F=questions.md; fi
if [ -n "$F" ]; then
  if [ "$(cd "$(dirname "$D/$F")" && pwd -P)" != "$D" ]; then stop "$F resolves outside the plan folder"
  else echo "questions file ok: $F"; fi
fi
