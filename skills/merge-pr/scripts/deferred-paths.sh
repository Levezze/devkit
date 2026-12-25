#!/usr/bin/env bash
# Prints `tracked: <path>` for each path that is a file in the PR's merge commit, `no path is tracked` when none is, or one STOP line. The merge commit's id names its content, so any remote that has it will do.
# Arguments: <PR number> <file with one repository-relative path per line>
N="$1"; F="$2"; TAB=$(printf '\t')
SHA=$(gh pr view "$N" --json mergeCommit -q .mergeCommit.oid 2>/dev/null)
have() { git cat-file -e "$SHA^{commit}" 2>/dev/null; }
[ -z "$SHA" ] || have || git remote | while IFS= read -r rem; do git fetch -q "$rem" "$SHA" 2>/dev/null < /dev/null && break; done
if [ -z "$SHA" ]; then echo "STOP: no merge commit for the PR"
elif ! have; then echo "STOP: cannot fetch the merge commit from a remote of this checkout"
else
  ANY=
  while IFS= read -r P || [ -n "$P" ]; do
    E=$(GIT_LITERAL_PATHSPECS=1 git ls-tree -z --full-tree "$SHA" -- "$P" 2>/dev/null | tr '\0' '\n')
    case "$E" in "100644 blob "*"$TAB$P"|"100755 blob "*"$TAB$P"|"120000 blob "*"$TAB$P") ANY=1; printf 'tracked: %s\n' "$P" ;; esac
  done < "$F"
  [ -n "$ANY" ] || echo "no path is tracked"
fi
