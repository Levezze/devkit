#!/usr/bin/env bash
# Reads a slice's row and the plan's state from a plan README's §0.3 table: `roadmap:`, `last:`, `open:` and `plan:` lines, or a STOP line.
# Arguments: <file with two lines: the README's path (empty when there is none), then the slice id S<n>>
#
# A status counts as done or dropped by its first word, in any case, ended by anything but a letter
# or digit: `dropped (D-4)` and `done.` count, `donemaybe` doesn't. Only the first table under §0.3
# whose header has Slice and Status columns is read.
ARGS="$1"; README=$(sed -n 1p "$ARGS"); SLICE=$(sed -n 2p "$ARGS")
if [ ! -f "$ARGS" ]; then printf 'STOP: no args file at %s\n' "$ARGS"
elif ! printf '%s\n' "$SLICE" | grep -qx 'S[0-9][0-9]*'; then echo "STOP: not a slice ID"
elif [ -z "$README" ]; then echo "roadmap: none (no plan README)"
elif [ ! -f "$README" ]; then printf 'STOP: no file at %s\n' "$README"
else
  S="$SLICE" awk '
    function trim(x) { gsub(/^[ \t`*]+|[ \t`*]+$/, "", x); return x }
    /^## / { sec = ($0 ~ /^## §0\.3([ \t]|$)/); sc = 0; st = 0; next }
    sec && sc && !/^\|/ { sec = 0; next }
    sec && /^\|/ {
      row = $0; gsub(/\\[|]/, "\001", row); n = split(row, c, "|")
      if (!sc) { for (i = 2; i < n; i++) { h = trim(c[i]); if (h == "Slice") a = i; if (h == "Status") b = i }
        if (a && b) { sc = a; st = b; table = 1 }; a = 0; b = 0; next }
      id = trim(c[sc])
      if (match(id, /S[0-9]+/)) {
        sid = substr(id, RSTART, RLENGTH); ss = trim(c[st]); ids[++ni] = sid; sts[ni] = tolower(ss)
        if (sid == ENVIRON["S"]) { found = 1; status = ss }
      }
    }
    END {
      if (!table) { print "roadmap: none (no §0.3 table)"; exit }
      if (!found) print "roadmap: " ENVIRON["S"] " has no row"
      else print "roadmap: " ENVIRON["S"] " " status
      last = ""; lastn = -1; open = ""
      for (i = 1; i <= ni; i++) {
        if (sts[i] ~ /^dropped([^a-z0-9]|$)/) continue
        n = substr(ids[i], 2) + 0; if (n > lastn) { lastn = n; last = ids[i] }
        if (sts[i] !~ /^done([^a-z0-9]|$)/) open = open (open == "" ? "" : " ") ids[i]
      }
      print "last: " (last == "" ? "none" : last)
      print "open: " (open == "" ? "none" : open)
      print "plan: " (open == "" && ni > 0 ? "complete" : "open")
    }' < "$README"
fi
