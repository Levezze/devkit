#!/usr/bin/env bash
# Pins what a review reads: the checkout that holds the PR's head, the head, the base and the merge base, the changed-file list. Saves each under <run>/pr/ and prints STOP lines for what is wrong. Then starts <run>/main.md, the audit the review writes into as it goes.
# Arguments: <PR number> <run directory>
#
# Run from the checkout of the PR's head, or from any checkout of the repository when a worktree of
# it holds the head. The base comes from the PR's own repository, which in a contributor's clone is
# often not origin. A tracked or staged local edit stops it: reviewers would read other code or other
# rules. Untracked files don't count. `changed` is NUL-separated. When these scripts lie in a checkout
# of the PR's own head, it stops: the PR's author would write the review's rules.
HERE=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd -P); SHARE=$HERE/../../../share/review; [ -d "$SHARE" ] || SHARE=~/.config/devkit/share/review
N="$1"; RUN="$2"; STOPPED=; stop() { echo "STOP: $1"; STOPPED=1; }
case $N in ''|*[!0-9]*) echo "STOP: not a PR number"; exit 1 ;; esac
[ -f "$SHARE/pr-remote.sh" ] || { echo "STOP: devkit's share/review is not installed: re-run its installer"; exit 1; }
HEAD_OID=$(gh pr view "$N" --json headRefOid -q .headRefOid)
[ -z "$HEAD_OID" ] || [ "$(git -C "$HERE" rev-parse HEAD 2>/dev/null)" != "$HEAD_OID" ] || { echo "STOP: this PR would be judged by its own scripts: $HERE holds its head. Give the PR a worktree of its own and put that checkout back on the base branch"; exit 1; }
mkdir -p "$RUN/pr" || { echo "STOP: cannot write the run directory"; exit 1; }
BASE=$(gh pr view "$N" --json baseRefName -q .baseRefName)
BASE_OID=$(gh pr view "$N" --json baseRefOid -q .baseRefOid)
REPO=$(gh pr view "$N" --json url -q .url | sed 's#/pull/[0-9]*$##')
CROSS=$(gh pr view "$N" --json isCrossRepository -q .isCrossRepository)
WT=$(git rev-parse --show-toplevel) || stop "not in a checkout of the repo"
if [ "$(git -C "$WT" rev-parse HEAD)" != "$HEAD_OID" ]; then
  git -C "$WT" worktree list --porcelain > "$RUN/pr/worktrees"
  W=$(awk -v h="HEAD $HEAD_OID" '/^worktree /{w=substr($0, 10)} $0 == h {print w; exit}' "$RUN/pr/worktrees")
  [ -n "$W" ] && WT=$W
fi
SRC=$(bash "$SHARE/pr-remote.sh" "$WT" "$REPO") || stop "cannot list remotes"
git -C "$WT" fetch -q "$SRC" "$BASE_OID" || stop "cannot fetch the base"
[ "$(git -C "$WT" rev-parse HEAD)" = "$HEAD_OID" ] || stop "HEAD is not the PR head"
MERGE_BASE=$(git -C "$WT" merge-base "$BASE_OID" "$HEAD_OID") || stop "no merge base"
git -C "$WT" status --porcelain --untracked-files=no > "$RUN/pr/status" || stop "git status failed"
[ ! -s "$RUN/pr/status" ] || { sed 's/^/STOP: local edit: /' "$RUN/pr/status"; STOPPED=1; }
git -C "$WT" diff --name-only -z --no-renames "$MERGE_BASE" "$HEAD_OID" > "$RUN/pr/changed" || stop "cannot diff the PR"
save() { printf '%s\n' "$2" > "$RUN/pr/$1"; }
save N "$N"; save WT "$WT"; save BASE "$BASE"; save BASE_OID "$BASE_OID"; save HEAD_OID "$HEAD_OID"
save MERGE_BASE "$MERGE_BASE"; save CROSS "$CROSS"
[ -z "$STOPPED" ] || exit 1
[ ! -e "$RUN/main.md" ] || exit 0
TITLE=$(gh pr view "$N" --json title -q .title); BRANCH=$(gh pr view "$N" --json headRefName -q .headRefName)
{ printf '# Review of PR #%s: main audit\n\n' "$N"
  printf -- '- PR: %s\n' "$REPO/pull/$N: $TITLE"
  printf -- '- Branch: %s into %s\n- Reviewed head: %s\n- Round:\n- Base: %s @ %s\n- Run: %s\n' "$BRANCH" "$BASE" "$HEAD_OID" "$BASE" "$MERGE_BASE" "$RUN"
  printf '\n## %s\n' 'Intent sources' 'Tier and peers' 'Grep gates' 'Files reviewed' 'Findings (append as discovered)' 'Synthesis notes'
} > "$RUN/main.md" || { echo "STOP: cannot write main.md"; exit 1; }
