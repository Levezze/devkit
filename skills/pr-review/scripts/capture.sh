#!/usr/bin/env bash
# Captures the PR body, its issues and the base's review policy into <run>/pr/, once: every later step reads these copies and `Policy:` is their hash. Prints STOP lines. <run>/pr/CAPTURED appears last, and only when nothing stopped.
# Arguments: <run directory>
HERE=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd -P); SHARE=$HERE/../../../share/review; [ -d "$SHARE" ] || SHARE=~/.config/devkit/share/review
P="$1/pr"; L() { cat "$P/$1"; }; rm -f "$P/CAPTURED"
[ -f "$SHARE/policy.sh" ] || { echo "STOP: devkit's share/review is not installed: re-run its installer"; exit 1; }
bash "$SHARE/policy.sh" "$(L N)" "$P" "$(L WT)" "$(L BASE_OID)" || exit 1
: > "$P/CAPTURED" || { echo "STOP: cannot mark the capture complete"; exit 1; }
