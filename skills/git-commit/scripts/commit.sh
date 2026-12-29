#!/bin/sh
# Commits exactly the files in <list> with the message in <msg>, or prints one STOP line and commits nothing.
# usage: commit.sh <list> <msg> [<branch>]   (two files; <list> holds one path per line, from the repository root)
# <branch> is the protected branch the user explicitly told you to make this commit on, and nothing else.
#
# The checks fail closed: an answer git can't give stops it. The remote is asked for its default
# branch last, so that a local stop never waits on the network, and because the cached
# refs/remotes/<remote>/HEAD can still name the old default. Both are protected.
LIB=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd -P)/../../../share/shell/git.sh
[ -f "$LIB" ] || LIB=$HOME/.config/devkit/share/shell/git.sh
[ -f "$LIB" ] || { echo "STOP: share/shell/git.sh is missing: re-run devkit's installer"; exit 1; }
. "$LIB"
LIST=${1}; MSG=${2}; NAMED=${3}
W=$(mktemp -d) && trap 'rm -rf "$W"' EXIT || W=""
[ -z "$W" ] || ( umask 077; for f in staged changed nl known unknown dirs head paths0; do : > "$W/$f" || exit 1; done ) || { rm -rf "$W"; W=""; }
AI='claude|anthropic|codex|openai|chatgpt|gemini|antigravity|copilot|cursor|\[bot\]'
ROOT=$(git rev-parse --show-toplevel 2>/dev/null) && cd "$ROOT" || ROOT=""
BRANCH=$(git symbolic-ref --quiet HEAD 2>/dev/null) || BRANCH=""
BRANCH=${BRANCH#refs/heads/}
ALLOWED=""; [ -z "$NAMED" ] || [ "$NAMED" != "$BRANCH" ] || ALLOWED=1
REMOTE=$(git config --get "branch.$BRANCH.remote" 2>/dev/null) || REMOTE=""
[ "$REMOTE" != . ] || REMOTE=""
if [ -z "$REMOTE" ]; then
  if [ "$(git remote | wc -l)" -eq 1 ]; then REMOTE=$(git remote)
  elif git remote get-url origin >/dev/null 2>&1; then REMOTE=origin
  fi
fi
CACHED=""; ADV=""
if [ -n "$REMOTE" ]; then
  CACHED=$(git symbolic-ref --quiet "refs/remotes/$REMOTE/HEAD" 2>/dev/null) || CACHED=""
  CACHED=${CACHED#"refs/remotes/$REMOTE/"}
fi
OP=""; [ -z "$ROOT" ] || OP=$(in_progress)
if [ -z "$W" ]; then echo "STOP: cannot make a private scratch directory"
elif [ -z "$ROOT" ]; then echo "STOP: not inside a git work tree"
elif [ -z "$BRANCH" ]; then echo "STOP: detached HEAD, not on a branch"
elif [ -n "$NAMED" ] && [ -z "$ALLOWED" ]; then printf 'STOP: this is %s, not the branch the user named (%s)\n' "$BRANCH" "$NAMED"
elif [ -z "$ALLOWED" ] && { [ "$BRANCH" = main ] || [ "$BRANCH" = master ] || [ "$BRANCH" = demo ] || [ "$BRANCH" = production ] || [ "$BRANCH" = "$CACHED" ]; }; then
  printf 'STOP: %s is protected; switch to a feature branch\n' "$BRANCH"
elif [ -z "$ALLOWED" ] && [ -z "$REMOTE" ] && [ -n "$(git remote)" ]; then printf "STOP: the remote's default branch is unknown (remote: %s)\n" "none chosen among several"
elif [ -n "$OP" ]; then printf 'STOP: a git operation is in progress (%s); finish or abort it first\n' "${OP# }"
elif ! git diff --cached --name-only > "$W/staged"; then echo "STOP: cannot read what is staged"
elif [ -s "$W/staged" ]; then echo "STOP: something else is already staged:"; cat "$W/staged"
elif [ ! -s "$MSG" ]; then echo "STOP: the message is empty"
elif grep -qiE "^co-authored-by:.*($AI)|^[^a-z]*generated (with|by) .*($AI)" "$MSG"; then
  echo "STOP: the message carries an AI attribution; remove it"
elif [ ! -s "$LIST" ]; then echo "nothing to commit"
elif ! git ls-files -z --modified --deleted --others --exclude-standard > "$W/changed"; then echo "STOP: cannot list the changed paths"
elif ! { LC_ALL=C tr -cd '\n' < "$W/changed" > "$W/nl" && NLS=$(LC_ALL=C wc -c < "$W/nl"); }; then echo "STOP: cannot scan the changed paths' names"
elif ! [ "$NLS" -eq 0 ]; then
  echo "STOP: a changed path has a newline in its name, which the list can't hold; ask the user"
elif ! { LC_ALL=C tr '\0' '\n' < "$W/changed" > "$W/known" && { LC_ALL=C grep -vxFf "$W/known" "$LIST" > "$W/unknown"; [ $? -le 1 ]; }; }; then
  echo "STOP: cannot check the list against the changed paths"
elif [ -s "$W/unknown" ]; then
  echo "STOP: these listed paths are not changed files; copy each file's path, unquoted, from the listing:"; cat "$W/unknown"
elif ! while IFS= read -r p || [ -n "$p" ]; do
       if [ -d "$p" ] && [ ! -L "$p" ] && ! GIT_LITERAL_PATHSPECS=1 git ls-files -s -- "$p" | awk '$(1) == "160000"' | grep -q .; then printf '%s\n' "$p"; fi
     done < "$LIST" > "$W/dirs"; then echo "STOP: cannot check the listed paths for directories"
elif [ -s "$W/dirs" ]; then
  echo "STOP: these listed paths are directories (an untracked nested checkout would be committed as an empty gitlink); list their files instead, which for a folder that replaced a file also commits that file's deletion, or ask the user:"; cat "$W/dirs"
elif [ -z "$ALLOWED" ] && [ -n "$REMOTE" ] && { ! bounded "$W/head" git ls-remote --symref "$REMOTE" HEAD || ADV=$(awk '$(1) == "ref:" && $(3) == "HEAD" { sub("^refs/heads/", "", $(2)); print $(2) }' "$W/head"); [ "$BRANCH" = "$ADV" ]; }; then
  printf 'STOP: %s is protected; switch to a feature branch\n' "$BRANCH"
elif [ -z "$ALLOWED" ] && [ -n "$REMOTE" ] && [ -z "$ADV" ] && [ -z "$CACHED" ]; then printf "STOP: the remote's default branch is unknown (remote: %s)\n" "$REMOTE"
elif ! tr '\n' '\0' < "$LIST" > "$W/paths0"; then echo "STOP: cannot write the NUL-separated list"
elif GIT_LITERAL_PATHSPECS=1 git add --pathspec-from-file="$W/paths0" --pathspec-file-nul &&
     GIT_LITERAL_PATHSPECS=1 git commit -q --pathspec-from-file="$W/paths0" --pathspec-file-nul -F "$MSG"; then
  git log --oneline -1
elif GIT_LITERAL_PATHSPECS=1 git reset -q --pathspec-from-file="$W/paths0" --pathspec-file-nul &&
     # Adding a file under a folder that replaced one also took the old file out of the index.
     git diff --cached --name-only --no-renames --diff-filter=D -z > "$W/paths0" &&
     { [ ! -s "$W/paths0" ] || GIT_LITERAL_PATHSPECS=1 git reset -q --pathspec-from-file="$W/paths0" --pathspec-file-nul; }; then
  echo "STOP: git add or git commit failed; the listed paths are unstaged again"
else
  echo "STOP: git add or git commit failed, and so did unstaging the listed paths; see git status"
fi
