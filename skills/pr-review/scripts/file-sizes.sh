#!/usr/bin/env bash
# Prints each file the PR pushes across 1000 lines, and each one already over that it grows. A file it shrinks is never listed, and a moved one is measured against its old path.
# Arguments: <run directory>
RUN="$1"
L() { cat "$RUN/pr/$1"; }; WT=$(L WT); MB=$(L MERGE_BASE); H=$(L HEAD_OID)
git -C "$WT" diff -z --name-status -M "$MB" "$H" > "$RUN/pr/moves" || echo "STOP: cannot diff the PR"
while IFS= read -r -d '' st; do
  IFS= read -r -d '' f; old=$f
  case "$st" in R*|C*) IFS= read -r -d '' f ;; D) continue ;; esac   # a move names its old path first
  before=$(git -C "$WT" cat-file blob "$MB:$old" 2>/dev/null | wc -l | tr -d ' ')
  after=$(git -C "$WT" cat-file blob "$H:$f" 2>/dev/null | wc -l | tr -d ' ')
  msg=$(awk -v b="${before:-0}" -v a="${after:-0}" 'BEGIN{ if (a>1000 && a>b) printf "%d -> %d%s", b, a, (b<=1000?"  <-- CROSSED 1k":"") }')
  [ -z "$msg" ] || printf '%s: %s\n' "$f" "$msg"
done < "$RUN/pr/moves"
