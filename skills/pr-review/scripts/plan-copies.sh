#!/usr/bin/env bash
# Copies the plan files named in <run>/pr/PLAN from the PR's head into <run>/intent/, never from the checkout, where a tracked symlink could point anywhere. Prints what it skipped, the no-block plan line, and STOP lines; without a PLAN file, that there is no plan.
# Arguments: <run directory>
#
# <run>/intent/index holds one line per copy: the copy (<run>/intent/plan-<n>), a tab, its path. A
# name with a newline could forge a line, so it is refused. The plan line counts only in a file
# named in <run>/pr/DIRECTIVES, on a PR that isn't from a fork; it is checked in the copy itself.
RUN="$1"
L() { cat "$RUN/pr/$1"; }; WT=$(L WT); HEAD_OID=$(L HEAD_OID); OUT="$RUN/intent"; i=0; TAB=$(printf '\t'); NL=$(printf '\nx'); NL=${NL%x}
mkdir -p "$OUT" && : > "$OUT/index" || echo "STOP: cannot write the plan index"
[ -e "$RUN/pr/PLAN" ] || { echo "no plan in the repository: intent.md is the whole intent, with what you copied into $OUT"; exit 0; }
while IFS= read -r p || [ -n "$p" ]; do
  [ -n "$p" ] || continue
  GIT_LITERAL_PATHSPECS=1 git -C "$WT" ls-tree -r -z --full-tree "$HEAD_OID" -- "$p" > "$RUN/pr/tree" || { echo "STOP: cannot list a plan path"; continue; }
  [ -s "$RUN/pr/tree" ] || printf 'not at the PR head: %s\n' "$p"
  while IFS= read -r -d '' e; do
    meta=${e%%"$TAB"*}; rel=${e#*"$TAB"}; mode=${meta%% *}; oid=${meta##* }
    case "$mode" in
      100644|100755) ;;
      *) printf 'skipped (mode %s): %s\n' "$mode" "$rel"; continue ;;
    esac
    case "$rel" in *"$NL"*) echo "STOP: a plan file's name holds a newline, which the index can't name"; continue ;; esac
    i=$((i + 1)); c="$OUT/plan-$i"
    { git -C "$WT" cat-file blob "$oid" > "$c" && printf '%s\t%s\n' "$c" "$rel" >> "$OUT/index"; } || { echo "STOP: cannot copy a plan file"; continue; }
    grep -q -x -F -e "$rel" "$RUN/pr/DIRECTIVES" 2>/dev/null && grep -q -x -F -e 'Questions: do not block merge' -- "$c" || continue
    if [ "$(L CROSS)" = false ]; then printf 'no-block override: plan line in %s\n' "$rel"
    else printf 'plan line ignored (not a same-repository PR): %s\n' "$rel"; fi
  done < "$RUN/pr/tree"
done < "$RUN/pr/PLAN"
