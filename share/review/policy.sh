#!/usr/bin/env bash
# Captures the review policy a PR is judged by, and its hash, into <dir>/POLICY. /review:pr runs it before the review and /merge-pr again before the merge: a different hash voids the review. Prints a STOP line and exits 1 on anything it can't read.
# Arguments: <PR number> <dir> <checkout that resolves the config> <base commit, already fetched>
#
# Writes to <dir>:
# - body           the PR body;
# - policy-rules, policy-docs   review-rules and docs as the base commit has them, with the local
#                  layers (workflow.local.md) of the checkout;
# - tiers          the value of each `Tier:` line in the body, lowercased, one per line;
# - selectors      what picks the active slice: the body's `Slice:`, `Design:` and `Questions file:`
#                  lines with each value as written, a `Part of <ref>` line, the closing issues by
#                  URL (a number is the same in every repository) in LC_ALL=C order, then one
#                  `issue body: <ref> <digest | not read>` line for each line of refs;
# - refs, issue-<k>   the closing and `Part of` references, and the body of the k-th.
#
# A line counts after any indent, list marker, `>` or bold. Markup after the colon is dropped only
# when it is the delimiter that opened before the key: `**Design:** _x` keeps `_x`, `_Design:_x`
# gives `x`. Only an issue in the PR's own repository is read. The PR's author chose the others, and
# gh would read them with the reviewer's credentials and hand them to every peer.
#
# The hash leaves out each section's `# source:` line, which names the base commit, so an unrelated
# commit to the base keeps a review standing.
N="$1"; P="$2"; WT="$3"; BASE_OID="$4"; CFG=~/.config/devkit/bin/devkit-config; ok=1
stop() { ok=; echo "STOP: $1"; }
gh pr view "$N" --json body -q .body > "$P/body" || { rm -f "$P/body"; stop "cannot read the PR body"; exit 1; }
REPO=$(gh pr view "$N" --json url -q .url | sed 's#/pull/[0-9]*$##'); [ -n "$REPO" ] || stop "cannot read the PR's URL"
(cd "$WT" && "$CFG" review-rules --project-ref "$BASE_OID" > "$P/policy-rules" && "$CFG" docs --project-ref "$BASE_OID" > "$P/policy-docs") || stop "cannot resolve the base's review policy"
tr -d '\r' < "$P/body" | tr 'A-Z' 'a-z' | grep -E '^[[:space:]>*_#+-]*([0-9]+[.)][[:space:]]*)?[*_]*tier[*_]*:' | sed -E 's/^[[:space:]>*_#+-]*([0-9]+[.)][[:space:]]*)?[*_]*tier[*_]*:[[:space:]*_]*//; s/[[:space:]*_.]*$//' > "$P/tiers"
gh pr view "$N" --json closingIssuesReferences -q '.closingIssuesReferences[].url' > "$P/issues" || stop "cannot read the PR's closing issues"
{
  for k in slice design 'questions file'; do
    tr -d '\r' < "$P/body" | grep -i -E "^[[:space:]>*_#+-]*([0-9]+[.)][[:space:]]*)?[*_]*${k}[*_]*:" | sed -E "s/^([^:]*[^*_:])?\*\*[^*_:[:space:]][^*_:]*:\*\*[[:space:]]*/${k}: /; s/^([^:]*[^*_:])?__[^*_:[:space:]][^*_:]*:__[[:space:]]*/${k}: /; s/^([^:]*[^*_:])?\*[^*_:[:space:]][^*_:]*:\*[[:space:]]*/${k}: /; s/^([^:]*[^*_:])?_[^*_:[:space:]][^*_:]*:_[[:space:]]*/${k}: /; s/^[^:]*:[[:space:]]*/${k}: /; s/[[:space:]]*\$//"
  done
  tr -d '\r' < "$P/body" | grep -i -E '^[[:space:]>*_#+-]*([0-9]+[.)][[:space:]]*)?[*_]*part of[*_]*[[:space:]]+(#[0-9]+|https?://[^[:space:]]+)[[:space:]]*$' | sed -E 's/^.*[[:space:]]([^[:space:]]+)[[:space:]]*$/part of: \1/'
  LC_ALL=C sort -u "$P/issues" | sed -n 's/^\([^[:space:]][^[:space:]]*\)$/issue: \1/p'
} > "$P/selectors"
{ sed -n 's/^issue: //p' "$P/selectors"; sed -n 's/^part of: //p' "$P/selectors"; } > "$P/refs"
i=0
while IFS= read -r r; do
  i=$((i + 1))
  case $r in "#"*) n=${r#?} ;; "$REPO/issues/"*) n=${r#"$REPO/issues/"} ;; *) n= ;; esac
  case $n in ''|*[!0-9]*) printf 'issue body: %s not read\n' "$r" >> "$P/selectors"; continue ;; esac
  gh issue view "$REPO/issues/$n" --json body -q .body < /dev/null > "$P/issue-$i" || { stop "cannot read issue $r"; continue; }
  printf 'issue body: %s %s\n' "$r" "$(GIT_DIR=/dev/null git hash-object --no-filters --stdin < "$P/issue-$i")" >> "$P/selectors"
done < "$P/refs"
{ sed 1d "$P/policy-rules"; echo '-- docs'; sed 1d "$P/policy-docs"; echo '-- tier'; cat "$P/tiers"; echo '-- slice'; cat "$P/selectors"; } | git -C "$WT" hash-object --stdin > "$P/POLICY" || stop "cannot hash the policy"
[ -n "$ok" ]
