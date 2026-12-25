#!/usr/bin/env bash
# Copies each regular file the PR touches, as it is at the PR's head, into <run>/head/, so no reviewer opens a path from the PR or puts one in a command. Prints `from the diff only` for a symlink or submodule, and STOP lines. <run>/head/COPIED appears last, and only when nothing stopped.
# Arguments: <run directory>
#
# <run>/head/index holds one line per copy: the copy (<run>/head/file-<n>), a tab, its path. A name
# with a newline could forge a line, so it is refused.
RUN="$1"
L() { cat "$RUN/pr/$1"; }; WT=$(L WT); HEAD_OID=$(L HEAD_OID); OUT="$RUN/head"; i=0; TAB=$(printf '\t'); NL=$(printf '\nx'); NL=${NL%x}; ok=1
stop() { ok=; echo "STOP: $1"; }
mkdir -p "$OUT" && rm -f "$OUT/COPIED" && : > "$OUT/index" || stop "cannot write the index"
[ -f "$RUN/pr/changed" ] && [ -r "$RUN/pr/changed" ] || stop "cannot read the changed-file list $RUN/pr/changed"
while IFS= read -r -d '' p; do
  case "$p" in *"$NL"*) stop "a touched file's name holds a newline, which the index can't name"; continue ;; esac
  GIT_LITERAL_PATHSPECS=1 git -C "$WT" ls-tree -z --full-tree "$HEAD_OID" -- "$p" > "$RUN/pr/tree" || { stop "cannot list a touched path"; continue; }
  [ -s "$RUN/pr/tree" ] || continue   # deleted: the diff is all there is
  while IFS= read -r -d '' e; do
    meta=${e%%"$TAB"*}; rel=${e#*"$TAB"}; mode=${meta%% *}; oid=${meta##* }
    case "$mode" in
      100644|100755) i=$((i + 1)); { git -C "$WT" cat-file blob "$oid" > "$OUT/file-$i" && printf '%s\t%s\n' "$OUT/file-$i" "$rel" >> "$OUT/index"; } || stop "cannot copy a touched file" ;;
      *) printf 'from the diff only (mode %s): %s\n' "$mode" "$rel" ;;
    esac
  done < "$RUN/pr/tree"
done < "$RUN/pr/changed"
[ -z "$ok" ] || : > "$OUT/COPIED" || echo "STOP: cannot mark the copy complete"
