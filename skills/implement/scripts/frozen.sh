#!/bin/sh
# Prints each row of a plan's frozen-scope table (README §0.4) whose Not before date is still ahead.
# usage: frozen.sh <plan folder>
#
# A date it can't read counts as frozen. It reads only the planner's own table (ID | Not before | Why).
# IMPLEMENT_TODAY replaces today's date in the tests; never set it in a real run.
{ [ -n "${1}" ] && CDPATH= cd -- "${1}"; } || { echo "STOP: no such plan folder"; exit 1; }
[ -f README.md ] || echo "STOP: no README.md in this folder"
[ -f README.md ] && awk -v today="${IMPLEMENT_TODAY:-$(date +%F)}" '
  function trim(s) { gsub(/^[ \t]+|[ \t]+$/, "", s); return s }
  function real(d,   y, m, n, dim) {
    if (d !~ /^[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]$/) return 0
    y = substr(d, 1, 4) + 0; m = substr(d, 6, 2) + 0; n = substr(d, 9, 2) + 0
    if (m < 1 || m > 12 || n < 1) return 0
    dim = substr("312831303130313130313031", 2 * m - 1, 2) + 0
    if (m == 2 && y % 4 == 0 && (y % 100 != 0 || y % 400 == 0)) dim = 29
    return n <= dim
  }
  BEGIN { if (!real(today)) { print "STOP: today is not a real date: " today; bad = 1; exit 1 } }
  /^## / { s = ($(0) ~ /^## §0\.4 /); t = 0; next }
  s && /^\|/ {
    split($(0), c, "|"); id = trim(c[2]); d = trim(c[3])
    if (!t) { t = (id == "ID" && d == "Not before" && trim(c[4]) == "Why"); if (t) found = 1; next }
    if (id == "" || id ~ /^:?-+:?$/) next
    if (!real(d)) print "frozen: " id " (unreadable date: " d ")"
    else if (today < d) print "frozen: " id " until " d
  }
  END { if (bad) exit 1; if (!found) print "no frozen-scope table" }' README.md && echo "frozen check done"
