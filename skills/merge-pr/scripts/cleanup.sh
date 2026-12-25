#!/usr/bin/env bash
# Removes worktrees and local branches whose PR has merged. Prints one `cleanup:` line for each thing removed or kept, else `cleanup: nothing to remove`; always exits 0.
# Arguments: <number of the PR just merged> <its repository, [HOST/]OWNER/NAME>
#
# A worktree goes only when all of these hold:
# - it isn't the main checkout (or bare repository), the one this runs from, locked or detached;
# - it has no uncommitted, staged or untracked file;
# - its branch's tip is the head commit of a merged PR, which makes deleting a squash-merged branch
#   safe where `git branch -d` would refuse;
# - that PR is the one just merged, or merged over an hour ago: a fresher one may belong to a
#   session still in its post-merge steps;
# - its branch isn't the default branch and no PR targets it (kept when the host can't say);
# - it holds no *.local.md, *.map.md or discussion doc (.md under a discussions/ folder) git ignores.
# A local branch no worktree holds goes on the same tests, and only while it still points at the
# commit that was checked, so a commit landing meanwhile is never lost. No remote branch is touched
# and no removal is forced.
#
# Not protected: other ignored files (node_modules, a .env kept only there), and a long-lived branch
# that is only ever a PR's head. PRs older than the last 1000 merged, and hosts with a port, get no
# cleanup. A branch being rebased or bisected isn't listed as held by its worktree.
N="$1"; R="$2"; T=$(mktemp -d) && trap 'rm -rf "$T"' EXIT || T=""
case $R in *[!A-Za-z0-9._/-]*|-*|/*|*/|*//*|*/*/*/*) R="" ;; */*) ;; *) R="" ;; esac
phys() { [ -n "$1" ] && [ -d "$1" ] && (cd "$1" 2>/dev/null && pwd -P); }
SAID=; say() { SAID=1; f=$1; shift; printf "cleanup: $f\n" "$@"; }
HERE=$(phys "$(git rev-parse --show-toplevel 2>/dev/null)")
DEFAULT=$(git symbolic-ref --quiet --short refs/remotes/origin/HEAD 2>/dev/null | sed 's|^origin/||'); DEFAULT=${DEFAULT:-main}
merged_at() {
  TIP=$(git rev-parse -q --verify "refs/heads/$1^{commit}" 2>/dev/null) || return 1
  M=$(T_="$TIP" B_="$1" N_="$N" awk -F '\t' '($1 "") == (ENVIRON["T_"] "") && ($2 "") == (ENVIRON["B_"] "") { hit = 1; if (($3 "") != (ENVIRON["N_"] "") && $4 == "fresh") fresh = 1 } END { if (!hit) exit 1; print fresh ? "fresh" : "settled" }' "$T/merged")
}
NL=$(printf '\nx'); NL=${NL%x}
held() { H=$(git worktree list --porcelain 2>/dev/null) || return 0; case "$NL$H$NL" in *"${NL}branch refs/heads/$1$NL"*) return 0 ;; esac; return 1; }
long_lived() {
  if [ "$1" = "$DEFAULT" ]; then WHY='the default branch'
  elif ! L=$(gh pr list -R "$R" --base "$1" --state all --limit 1 --json number -q '.[].number' 2>/dev/null < /dev/null); then WHY='the host did not say whether PRs merge into it'
  elif [ -n "$L" ]; then WHY='PRs merge into this branch'
  else return 1; fi
}
drop() { git update-ref -d "refs/heads/$1" "$TIP" 2>/dev/null || return 1; git config --remove-section "branch.$1" 2>/dev/null; return 0; }
judge() {
  P=$(phys "$W")
  if [ -z "$P" ]; then say 'kept %s: its directory is missing' "$W"
  elif [ "$P" = "$HERE" ]; then say "kept %s (%s): this session's own; a merge from another checkout removes it" "$W" "${B:-detached}"
  elif [ -n "$LOCKED" ]; then say 'kept %s: locked' "$W"
  elif [ -z "$B" ]; then say 'kept %s: detached HEAD' "$W"
  elif ! S=$(git -C "$W" status --porcelain --untracked-files=all 2>/dev/null); then say 'kept %s (%s): cannot read its status' "$W" "$B"
  elif [ -n "$S" ]; then say 'kept %s (%s): uncommitted or untracked files' "$W" "$B"
  elif ! merged_at "$B"; then say 'kept %s (%s): no merged PR at its commit' "$W" "$B"
  elif [ "$M" = fresh ]; then say 'kept %s (%s): its PR merged within the hour, and another session may still be finishing there' "$W" "$B"
  elif long_lived "$B"; then say 'kept %s (%s): %s' "$W" "$B" "$WHY"
  elif ! K=$(git -C "$W" --no-literal-pathspecs ls-files --others --ignored --exclude-standard -- ':(glob)**/*.local.md' ':(glob)**/*.map.md' ':(glob)**/discussions/**/*.md' ':(exclude,glob)**/node_modules/**' 2>/dev/null) || [ -n "$K" ]; then say 'kept %s (%s): holds local files git ignores (*.local.md, *.map.md, discussion docs); move them out and it goes' "$W" "$B"
  elif [ "$(git -C "$W" symbolic-ref -q HEAD 2>/dev/null)" != "refs/heads/$B" ] || [ "$(git -C "$W" rev-parse -q --verify HEAD 2>/dev/null)" != "$TIP" ]; then say 'kept %s (%s): its checkout changed while this ran' "$W" "$B"
  elif ! git worktree remove "$W" 2>/dev/null; then say 'kept %s (%s): git refused to remove it' "$W" "$B"
  elif held "$B"; then say 'removed %s; kept its branch %s: another worktree holds it' "$W" "$B"
  elif drop "$B"; then say 'removed %s (%s)' "$W" "$B"
  else say 'removed %s; kept its branch %s: its tip moved, or git refused' "$W" "$B"
  fi
}
if [ -z "$T" ]; then say 'skipped: no scratch directory'
elif [ -z "$R" ]; then say "skipped: the merged PR's repository was not given as [HOST/]OWNER/NAME"
elif ! git worktree list --porcelain -z > "$T/raw" 2>/dev/null; then say 'skipped: cannot list the worktrees'
elif [ "$(tr -cd '\n' < "$T/raw" | wc -c | tr -d ' ')" != 0 ]; then say 'skipped: a worktree path or lock reason holds a newline'
elif ! gh pr list -R "$R" --state merged --limit 1000 --json headRefOid,headRefName,number,mergedAt -q '.[] | [.headRefOid, .headRefName, (.number | tostring), (if (.mergedAt | fromdateiso8601) > (now - 3600) then "fresh" else "old" end)] | @tsv' > "$T/merged" 2>/dev/null < /dev/null; then say 'skipped: the host did not say which PRs merged'
else
  { tr '\0' '\n' < "$T/raw"; echo; } > "$T/list"
  I=0; W=""; B=""; LOCKED=""
  while IFS= read -r line <&3; do
    case $line in
      "worktree "*) W=${line#worktree } ;;
      "branch refs/heads/"*) B=${line#branch refs/heads/} ;;
      locked|"locked "*) LOCKED=1 ;;
      "") if [ -n "$W" ]; then I=$((I + 1)); [ "$I" = 1 ] || judge; fi; W=""; B=""; LOCKED="" ;;
    esac
  done 3< "$T/list"
  git for-each-ref --format='%(refname)' refs/heads > "$T/branches" 2>/dev/null
  while IFS= read -r B <&3; do
    B=${B#refs/heads/}
    if held "$B" || ! merged_at "$B" || [ "$M" = fresh ] || long_lived "$B" || held "$B"; then continue; fi
    if drop "$B"; then say 'removed branch %s (no worktree held it)' "$B"; fi
  done 3< "$T/branches"
fi
[ -n "$SAID" ] || say 'nothing to remove'
