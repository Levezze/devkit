#!/usr/bin/env bash
# Decides whether this is a first review or a re-review, from the previous review's final.md, whose path is in <run>/pr/PREV_REVIEW. Prints this review's `Round:` line, with a `why:` line on a first review, or a STOP line.
# Arguments: <run directory>
#
# On a re-review it writes the range's start to <run>/pr/PREV_HEAD and builds <run>/previous.md: the
# previous review, then under `## Pushed back` the pushbacks this PR's own fix commits recorded. On a
# first review or a stop it removes both, so nothing left over passes for a re-review.
# - another base branch or policy, or a head that isn't an ancestor (a rebase): a first review;
# - the same head: the same round run again, with the same range, from the review that one re-reviewed;
# - an ancestor: the next round, from that head. A head counts only as a full commit id.
RUN="$1"
L() { cat "$RUN/pr/$1"; }; F=$(L PREV_REVIEW); H=$(L HEAD_OID); WT=$(L WT); PREV=; OLD=; LINE=; T="$RUN/pr/previous.tmp"
field() { grep -m1 "^$1: " "$F" | sed "s/^$1: //"; }
full() { case $1 in *[!0-9a-f]*) return 1 ;; esac; [ "${#1}" = 40 ] || [ "${#1}" = 64 ]; }
first() { rm -f "$RUN/previous.md" "$RUN/pr/PREV_HEAD"; printf 'Round: 1 — first review\nwhy: %s\n' "$1"; }
stop() { rm -f "$RUN/previous.md" "$RUN/pr/PREV_HEAD"; echo "STOP: $1"; }
R=$(field 'Reviewed head'); ROUND=$(field Round); N=${ROUND%%[!0-9]*}; N=${N:-1}; B=$(field Base)
if ! full "$R"; then stop "the previous review names no reviewed head"
elif ! git -C "$WT" cat-file -e "$H^{commit}" 2> /dev/null; then stop "the PR head is not in this checkout"
elif [ "${B%% @ *}" != "$(L BASE)" ]; then first "the previous review was against another base branch"
elif [ "$(field Policy)" != "$(L POLICY)" ]; then first "the review policy changed since the previous review"
elif [ "$R" = "$H" ]; then
  PREV=$(printf '%s\n' "$ROUND" | sed -n 's/^[0-9][0-9]* — re-review since \([0-9a-f][0-9a-f]*\)[[:space:]]*$/\1/p'); OLD=$(dirname "$F")/previous.md
  if [ -z "$PREV" ]; then first "a first review run again"
  elif ! full "$PREV"; then PREV=; first "the review being run again names no full commit id for its range"
  elif [ ! -f "$OLD" ]; then PREV=; first "the review being run again has lost its previous.md"
  else LINE="Round: $N — re-review since $PREV"; fi
elif ! git -C "$WT" cat-file -e "$R^{commit}" 2> /dev/null; then first "the previous head is not in this repository"
else
  git -C "$WT" merge-base --is-ancestor "$R" "$H" 2> /dev/null
  case $? in
    0) PREV=$R; LINE="Round: $((N + 1)) — re-review since $R" ;;
    1) first "the previous head is not an ancestor of this one" ;;
    *) stop "cannot compare the two heads" ;;
  esac
fi
if [ -n "$PREV" ]; then
  { { if [ -n "$OLD" ]; then awk '{ l[NR] = $0 } /^## Pushed back$/ { cut = NR } END { n = cut ? cut - 1 : NR; if (cut && l[n] == "") n--; for (i = 1; i <= n; i++) print l[i] }' "$OLD"; else cat "$F"; fi; } &&
    printf '\n## Pushed back\n\n' && git -C "$WT" log --first-parent --format=%B "$PREV..$H" > "$RUN/pr/range-messages" &&
    { grep '^Pushed back: ' "$RUN/pr/range-messages" || echo none; }
  } > "$T" && mv "$T" "$RUN/previous.md" && printf '%s\n' "$PREV" > "$RUN/pr/PREV_HEAD" && echo "$LINE" ||
    { rm -f "$T" "$RUN/previous.md" "$RUN/pr/PREV_HEAD"; echo "STOP: cannot build previous.md"; }
fi
