# Functions the skills' scripts share for asking a git remote without ever hanging or prompting.
# Source it: . share/shell/git.sh. Written for sh (dash included), bash and zsh. No side effects.

# Sets BX to the user's own ssh command with batch mode and a connect timeout put in front: ssh keeps
# the first value an option gets, so a BatchMode=no of theirs can't undo it. Returns 1 for a command
# that isn't ssh (a wrapper can't take the options), and leaves BX empty when only GIT_SSH is set.
sshx() {
  BS=${GIT_SSH_COMMAND:-$(git config --get core.sshCommand 2>/dev/null)}
  BX=""
  [ -n "$BS" ] || [ -z "${GIT_SSH:-}" ] || return 0
  BS=${BS:-ssh}; BW=${BS%%[[:space:]]*}
  case ${BW##*/} in
    ssh) BX="$BW -o BatchMode=yes -o ConnectTimeout=10 -o ServerAliveInterval=5 -o ServerAliveCountMax=2${BS#"$BW"}" ;;
    *) return 1 ;;
  esac
}

# bounded <output file> <command...>: runs the command without prompts or askpass (a credential
# helper that answers quietly still works) and ends it after about 10 seconds, with the ssh or
# credential process it started: its whole process group (through setsid, else perl), or with
# neither the processes ps lists, children first. A git command isn't run at all when sshx says no.
bounded() {
  BO=${1}; shift
  BX=""
  [ "${1}" != git ] || sshx || { : > "$BO"; return 1; }
  BG=""
  if command -v setsid > /dev/null 2>&1; then BG=setsid
  elif command -v perl > /dev/null 2>&1; then BG=perl
  fi
  ( [ -z "$BX" ] || { GIT_SSH_COMMAND=$BX; export GIT_SSH_COMMAND; }
    GIT_TERMINAL_PROMPT=0 GCM_INTERACTIVE=never GIT_ASKPASS=false SSH_ASKPASS=false SSH_ASKPASS_REQUIRE=never
    GIT_HTTP_LOW_SPEED_LIMIT=1000 GIT_HTTP_LOW_SPEED_TIME=10
    export GIT_TERMINAL_PROMPT GCM_INTERACTIVE GIT_ASKPASS SSH_ASKPASS SSH_ASKPASS_REQUIRE GIT_HTTP_LOW_SPEED_LIMIT GIT_HTTP_LOW_SPEED_TIME
    case $BG in
      setsid) exec setsid "$@" > "$BO" 2>/dev/null ;;
      perl) exec perl -e 'setpgrp(0, 0); exec @ARGV or exit 127' -- "$@" > "$BO" 2>/dev/null ;;
      *) exec "$@" > "$BO" 2>/dev/null ;;
    esac ) &
  BP=$!
  ( trap 'kill "$BZ" 2>/dev/null; exit 0' TERM
    sleep 10 & BZ=$!
    wait "$BZ"
    trap '' TERM
    [ -n "$BG" ] || BL=$(ps -A -o pid= -o ppid= | awk -v r="$BP" '{ k[$(1)] = $(2) } END { t[r] = 1; do { c = 0; for (p in k) if (!(p in t) && (k[p] in t)) { t[p] = 1; c = 1 } } while (c); for (p in t) if (p != r) print p; print r }')
    for s in TERM KILL; do
      if [ -n "$BG" ]; then kill -s "$s" -- -"$BP"; kill -s CONT -- -"$BP"
      else printf '%s\n' "$BL" | while read -r p; do kill -"$s" "$p"; kill -CONT "$p"; done
      fi
      [ "$s" = KILL ] || sleep 1
    done ) > /dev/null 2>&1 &
  BK=$!
  wait "$BP" 2>/dev/null; BRC=$?
  kill "$BK" 2>/dev/null; wait "$BK" 2>/dev/null
  return "$BRC"
}

# repo_of <url>: prints owner/name, or nothing for a filesystem remote.
repo_of() {
  RP=""
  case ${1} in
    [Ff][Ii][Ll][Ee]://*) ;;
    *://*) RP=${1#*://}; case $RP in */*) RP=${RP#*/} ;; *) RP="" ;; esac ;;
    /*|.*|~*) ;;
    *:*) case ${1%%:*} in */*) ;; *) RP=${1#*:} ;; esac ;;
  esac
  printf '%s\n' "$RP" | awk '{ sub(/\/+$/, ""); sub(/\.git$/, ""); n = split($(0), p, "/"); if (n >= 2 && p[n - 1] != "" && p[n] != "") print p[n - 1] "/" p[n] }'
}

# canon <host>: lower case, with ssh.github.com read as github.com.
canon() { printf '%s\n' "${1}" | awk '{ h = tolower($(0)); if (h == "ssh.github.com") h = "github.com"; print h }'; }

# hostport <host[:port]>: canon, with the port kept unless it is 443: two servers on one name and
# different ports are two hosts.
hostport() { HP=""; case ${1} in *:*) HP=${1#*:} ;; esac; [ "$HP" != 443 ] || HP=""; printf '%s%s\n' "$(canon "${1%%:*}")" "${HP:+:$HP}"; }

# on_host <url> <host[:port]>: is the url on that host? An SSH host is always resolved with ssh -G,
# given the url's user so that Match rules apply: an alias can send any name elsewhere. Its port says
# nothing about the web port. What ssh can't resolve to one host, or a wrapper, matches nothing, and a
# user or host that starts with a dash never reaches ssh. Needs $F, a scratch file.
on_host() {
  OH=""; OS=""
  case ${1} in
    [Ff][Ii][Ll][Ee]://*) return 1 ;;
    [Ss][Ss][Hh]://*|[Gg][Ii][Tt]+[Ss][Ss][Hh]://*|[Ss][Ss][Hh]+[Gg][Ii][Tt]://*) OS=1; OH=${1#*://}; OH=${OH%%/*} ;;
    *://*) OH=${1#*://}; OH=${OH%%/*} ;;
    /*|.*|~*) return 1 ;;
    *:*) case ${1%%:*} in */*) return 1 ;; esac; OS=1; OH=${1%%:*} ;;
    *) return 1 ;;
  esac
  OU=""; case $OH in *@*) OU=${OH%@*}; OU=${OU%%:*}; OH=${OH##*@} ;; esac
  OW=$OH; OH=${OH%%:*}; OD=${OU:+$OU@}$OH
  case $OU in -*) return 1 ;; esac
  case $OH in ''|-*) return 1 ;; esac
  [ -n "$OS" ] || { [ "$(hostport "$OW")" = "${2}" ]; return; }
  [ -n "$F" ] && sshx || return 1
  if [ -n "$BX" ]; then bounded "$F" sh -c "$BX -G \"\${1}\"" sh "$OD" < /dev/null || return 1
  else case ${GIT_SSH##*/} in ssh) bounded "$F" "$GIT_SSH" -G "$OD" < /dev/null || return 1 ;; *) return 1 ;; esac
  fi
  OH=$(awk '$(1) == "hostname" { n++; h = $(2) } END { if (n == 1) print h }' "$F")
  [ -n "$OH" ] && [ "$(canon "$OH")" = "${2%%:*}" ]
}

# Prints every git operation that is half done, each after a space: a merge, cherry-pick, revert or
# rebase, and a sequence of several picks until it ends, even once a conflict's resolution is
# committed and CHERRY_PICK_HEAD is gone.
in_progress() {
  for f in MERGE_HEAD CHERRY_PICK_HEAD REVERT_HEAD sequencer rebase-merge rebase-apply; do
    [ ! -e "$(git rev-parse --git-path "$f")" ] || printf ' %s' "$f"
  done
}
