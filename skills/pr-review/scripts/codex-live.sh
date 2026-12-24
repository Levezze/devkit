#!/usr/bin/env bash
# Judges a codex review and removes its snapshot. Prints nothing when the run is live, a `dead: <why>` line for each check it fails, and a note on stderr when the snapshot stays.
# Arguments: <run directory> <output file> <snapshot>
#
# Live means all of: exit 0; the snapshot still holds the head, with nothing changed or added in it;
# the transcript's `workdir:` is the snapshot (compared by real path, since macOS /tmp is a link);
# and a final message after the last line that is exactly `codex`, which isn't "Review was
# interrupted". Older codex releases exit 0 on failures, so the exit line alone proves nothing.
#
# - The index is compared first, with diff-index, which runs no filter: a path staged there but not
#   in the head would escape nofilter.sh. That is asked again, since both can change while codex works.
# - The result goes into <output file>.live before the snapshot goes, under the transcript's digest.
#   A resumed review that checks again reads it, and only while the transcript is the same. The
#   digest is taken outside any repository, so it doesn't depend on where the check runs.
# - The snapshot is removed through its own git directory, so also when the checkout is gone.
f="$2"; S="$3"; HERE="$(cd "$(dirname "$0")" > /dev/null && pwd -P)"; H=$(cat "$1/pr/HEAD_OID")
D=$(GIT_DIR=/dev/null git hash-object --no-filters --stdin < "$f" 2>/dev/null)
if [ ! -f "$f.live" ]; then {
  printf 'transcript %s\n' "$D"
  [ "$(tail -n 1 "$f")" = "devkit-exit: 0" ] || echo "dead: $(tail -n 1 "$f")"
  if [ "$(git -C "$S" rev-parse HEAD 2>/dev/null)" != "$H" ]; then echo "dead: the snapshot is not at $H"
  elif ! git -C "$S" diff-index --cached --quiet "$H" --; then echo "dead: cannot read the snapshot's status: its index differs from $H, or can't be read"
  elif ! bash "$HERE/nofilter.sh" "$S" "$H"; then echo "dead: cannot read the snapshot's status: info/attributes can select a filter, a filter driver is named unset or unspecified, or git's attribute lookup failed"
  elif ! E=$(git -C "$S" hash-object -t tree /dev/null) || ! st=$(GIT_ATTR_NOSYSTEM=1 git -c core.attributesFile=/dev/null --attr-source="$E" -C "$S" status --porcelain --untracked-files=all 2>/dev/null); then echo "dead: cannot read the snapshot's status"
  elif [ -n "$st" ]; then echo "dead: the snapshot was changed"; fi
  wd=$(sed -n 's/^workdir: //p' "$f" | head -1)
  [ -n "$wd" ] && [ -d "$S" ] && [ "$(realpath "$wd")" = "$(realpath "$S")" ] || echo "dead: wrong or missing workdir"
  review=$(awk '/^codex$/{n=NR} {l[NR]=$0} END{if(n) for(i=n+1;i<NR;i++) print l[i]}' "$f" | sed '/[^[:space:]]/,$!d')
  [ -n "$review" ] || echo "dead: no final message after the last codex line"
  case "$review" in "Review was interrupted"*) echo "dead: interrupted";; esac
} > "$f.live.tmp" && mv "$f.live.tmp" "$f.live"; fi
if [ -n "$D" ] && [ "$(head -n 1 "$f.live" 2>/dev/null)" = "transcript $D" ]; then sed 1d "$f.live"
else echo "dead: no liveness record for this transcript"; fi
C=$(git -C "$S" rev-parse --path-format=absolute --git-common-dir 2>/dev/null)
[ ! -d "$S" ] || { [ -n "$C" ] && git --git-dir="$C" worktree remove --force "$S" > /dev/null 2>&1; } || echo "note: could not remove the snapshot $S" >&2
