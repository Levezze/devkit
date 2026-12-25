#!/bin/sh
# Runs one peer's line, ends it after 15 minutes, and leaves a record either way.
# Arguments: <host> <run>. The line comes on stdin; it finds the session directory in $D, and must write
# its CLI's exit status to "$D/<run>.exit" when the CLI ends. For a one-off directory as <host>, the line starts in
# its empty folder, a configured peer's line included, so the peer finds no project around it.
#
# <run>.timeout is written when the line outlives the deadline or this script is stopped first (TERM, INT,
# HUP: a tool call that reaches the harness's limit, a stopped background task). That run is dead from
# then on, so everything it started is killed at once: nothing it writes later can count.
#
# The line gets a process group of its own, through perl or else setsid, and the whole group is killed. With
# neither, the process tree is listed each second and killed by pid. Only then can something escape: a
# process that left the tree, or one started after the last whole listing. A signal that comes through
# this script's own group also ends the line's shell, so what it started can no longer be listed from it: the
# last two listings are kept, two because the signal can cut one short. No pgrep either: only the
# line's own shell is ended.
#
# Neither file is left when this script is killed outright, or when setsid forks because its caller leads a
# process group: the caller counts such a run dead.
R=${2:-}
case $R in ''|-*|*[!A-Za-z0-9-]*) echo "STOP: the run is not letters, digits and -" >&2; exit 2 ;; esac
D=$(sh "$(dirname "$0")/session-dir.sh" "${1:-}") || exit
L=$(cat)
case $D in "${1:-}") cd "$D/empty" || exit; unset OLDPWD ;; esac
S0=$(date +%s); G=; T=; T0=
if command -v perl > /dev/null 2>&1; then G=perl; elif command -v setsid > /dev/null 2>&1; then G=setsid; fi
dl_kin() { printf '%s\n' "$1"; for c in $(pgrep -P "$1" 2> /dev/null); do dl_kin "$c"; done; }
dl_reap() { [ -f "$D/$R.exit" ] || : > "$D/$R.timeout"
  if [ -n "$G" ]; then kill -s KILL -- "-$P" 2> /dev/null
  else T="$T0 $T $(dl_kin "$P")"; kill -STOP $(printf '%s\n' "$T") 2> /dev/null; kill -KILL $(printf '%s\n' "$T") 2> /dev/null; fi; }
case $G in
  perl) D=$D perl -e 'setpgrp(0, 0); exec @ARGV or exit 127' -- sh -c "$L" & ;;
  setsid) D=$D setsid sh -c "$L" & ;;
  *) D=$D sh -c "$L" & ;;
esac; P=$!; trap 'dl_reap; exit 143' TERM INT HUP
# Waiting on the sleep, not running it, lets a signal be handled at once.
while [ ! -f "$D/$R.exit" ] && kill -0 "$P" 2> /dev/null; do
  if [ $(( $(date +%s) - S0 )) -ge 900 ]; then dl_reap; break; fi
  [ -n "$G" ] || { T0=$T; T=$(dl_kin "$P"); }
  sleep 1 & wait "$!"
done; wait "$P" 2> /dev/null; trap - TERM INT HUP
