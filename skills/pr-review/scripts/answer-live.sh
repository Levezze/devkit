#!/usr/bin/env bash
# Judges a peer that prints only its answer (agy, claude). Prints nothing when the run is live, and a `dead: <why>` line for each check it fails.
# Arguments: <run directory> <output file>
#
# Live means all of: exit 0; the first `Reviewed HEAD:` line names the head, the only evidence of
# which commit it read; and a verdict line, `Verdict: PASS` or `Verdict: FAIL`, with emphasis or a
# heading allowed and at most a ` — <basis>` tail. The rubric's unfilled `PASS | FAIL` doesn't count.
f="$2"; H=$(cat "$1/pr/HEAD_OID")
[ "$(tail -n 1 "$f")" = "devkit-exit: 0" ] || echo "dead: $(tail -n 1 "$f")"
[ "$(sed -n 's/^[#*_ ]*Reviewed HEAD[*_]*:[*_ `]*\([0-9a-f]*\).*/\1/p' "$f" | head -1)" = "$H" ] || echo "dead: Reviewed HEAD is not $H"
grep -q -E '^[#*_ ]*Verdict[*_]*:[*_ `]*(PASS|FAIL)[*_ `.]*( +(—|-) .*)?$' "$f" || echo "dead: no verdict line"
