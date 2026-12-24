#!/usr/bin/env bash
# Runs codex's review of the PR's head in a checkout of its own, with its transcript in <output file> and `devkit-exit: <status>` as the last line.
# Arguments: <run directory> <output file> <snapshot> <rubric> <intent paths> <touched-file index> [<model>]
#
# - codex reviews a checkout, not a commit, so it gets a detached worktree of the head at <snapshot>:
#   a branch switch in the checkout under review can't change what it reads. `cd` and -C both name
#   it, since codex otherwise resolves its directory to the root repository.
# - Making it runs no hook (core.hooksPath) and no filter (nofilter.sh), since either can come from
#   the PR's head. Every file is then its raw blob.
# - --base takes a commit id. On a re-review it is the range's start (<run>/pr/PREV_HEAD), so codex's
#   own range is the delta, unless the range holds a merge: that diff would carry the merged side's
#   changes, and the rubric's paragraph already points at delta.diff.
# - The rubric goes in developer_instructions, because `codex review --base` refuses a prompt.
#   -C, -m and -c are global flags, so they come before `review`.
# - codex-live.sh removes the worktree. After a review that stopped before it, `git worktree prune`
#   clears the entry once /tmp is cleaned.
RUN="$1"; O="$2"; S="$3"; HERE="$(cd "$(dirname "$0")" > /dev/null && pwd -P)"
L() { cat "$RUN/pr/$1"; }; WT=$(L WT); BASE_OID=$(L BASE_OID); HEAD_OID=$(L HEAD_OID); rm -f "$O.live"
B="$BASE_OID"; P=$(L PREV_HEAD 2> /dev/null); case $P in ''|*[!0-9a-f]*) ;; *) [ -n "$(git -C "$WT" rev-list --first-parent --merges "$P..$HEAD_OID" 2>&1)" ] || B=$P ;; esac
{ E=$(git -C "$WT" hash-object -t tree /dev/null) && \
  { bash "$HERE/nofilter.sh" "$WT" "$HEAD_OID" || { echo "refused: info/attributes can select a filter"; false; }; } && \
  GIT_ATTR_NOSYSTEM=1 git -c core.hooksPath=/dev/null -c core.attributesFile=/dev/null --attr-source="$E" -C "$WT" worktree add -q --detach "$S" "$HEAD_OID" && cd "$S" && codex -C "$S" ${7:+-m "$7"} \
  -c developer_instructions="Review per the rubric in $4. Intent sources: $5. Touched files: $6. Write no files." \
  review --base "$B"; } > "$O" 2>&1; printf '\ndevkit-exit: %s\n' "$?" >> "$O"
