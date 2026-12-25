#!/usr/bin/env bash
# Writes <run>/delta.diff: what changed in the PR's own files since the previous review, whose head is in <run>/pr/PREV_HEAD. Prints a STOP line when it can't.
# Arguments: <run directory>
#
# The PR's own files are two lists together: what its first-parent commits in the range touched, and
# the files of the PR's whole diff, so a branch merged into the PR counts wherever its commits sit.
# For a merge commit, --remerge-diff lists what the merge itself changed; it needs git 2.36, so it is
# asked for only when the range holds a merge.
RUN="$1"
L() { cat "$RUN/pr/$1"; }; PREV=$(L PREV_HEAD); M=
case $PREV in *[!0-9a-f]*|'') echo "STOP: PREV_HEAD is not a commit id" ;; *)
  [ -z "$(git -C "$(L WT)" rev-list --first-parent --merges "$PREV..$(L HEAD_OID)" 2>&1)" ] || M=--remerge-diff
  git -C "$(L WT)" log --first-parent $M --no-renames --name-only -z --format= "$PREV..$(L HEAD_OID)" > "$RUN/pr/delta-paths" &&
  LC_ALL=C sort -z -u "$RUN/pr/delta-paths" "$RUN/pr/changed" > "$RUN/pr/delta-all" &&
  xargs -0 sh -c '[ $# -gt 3 ] || exit 0; w=$1 a=$2 b=$3; shift 3; GIT_LITERAL_PATHSPECS=1 git -C "$w" diff --no-renames "$a" "$b" -- "$@"' sh "$(L WT)" "$PREV" "$(L HEAD_OID)" < "$RUN/pr/delta-all" > "$RUN/delta.diff" || echo "STOP: cannot diff the re-review range" ;;
esac
