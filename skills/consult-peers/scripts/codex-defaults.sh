#!/bin/sh
# Prints the model and the effort a fresh codex turn would get here: "model: <name>" and "effort: <name>".
# No arguments. Nothing after the colon: the config names none, or names one no command line should hold.
# Run it from the checkout.
#
# A resumed codex session stays on what it last ran on, so a resume has to pass these. Each comes from the
# first of these files that names it at its top level, as Codex ranks them: a .codex/config.toml in this
# folder or one above it, up to the checkout's root, only when Codex trusts the project; the user's; the
# system's. A trusted project's file beats the user's (measured). This checkout's own trust entry decides,
# and only a checkout with none takes the main checkout's. Codex applies no profile without --profile.
# A value that isn't letters, digits and . _ - / : is refused and the next file is not read: the first
# turn didn't use it either.
USERF=${CODEX_HOME:-$HOME/.codex}/config.toml
# toml <file> <table header's path, or empty for the top level> <key>: prints "=<value>" where the key is named.
# Lines inside a multi-line string are skipped.
toml() {
  [ -f "$1" ] || return 0
  WANT=$2 KEY=$3 awk '
    function val(x,  q, i) { sub(/^[ \t]+/, "", x); q = substr(x, 1, 1)
      if (q != "\"" && q != "\047") return x
      x = substr(x, 2); i = index(x, q); return i ? substr(x, 1, i - 1) : x }
    BEGIN { want = ENVIRON["WANT"]; key = ENVIRON["KEY"]; here = (want == "") }
    { sub(/\r$/, "") }
    ml != "" { if (index($0, ml)) ml = ""; next }
    /^[ \t]*\[[^]]*\]+[ \t]*(#.*)?$/ || /^[ \t]*\[projects\./ {
      if (want == "") exit
      h = $0; sub(/^[ \t]*\[/, "", h); sub(/\][ \t]*(#.*)?$/, "", h)
      here = (h == "projects.\"" want "\"" || h == "projects.\047" want "\047"); next }
    { line = $0; for (t = 1; t <= 2; t++) { d = t == 1 ? "\"\"\"" : "\047\047\047"; i = index(line, d)
        if (i && !index(substr(line, i + 3), d)) ml = d } }
    here { k = line; if (!sub(/[ \t]*=.*$/, "", k)) next
      gsub(/^[ \t]*["\047]?|["\047]$/, "", k)
      if (k == key) { sub(/^[^=]*=/, "", line); print "=" val(line); exit } }
  ' "$1"
}
trusted() { T=$(toml "$USERF" "$1" trust_level); }
ROOT=$(git rev-parse --show-toplevel 2>/dev/null) || ROOT=""
FOUND_IN=""
if [ -n "$ROOT" ]; then
  trusted "$ROOT"
  if [ -z "$T" ]; then
    MAIN=$(git rev-parse --path-format=absolute --git-common-dir 2>/dev/null)
    case $MAIN in */.git) trusted "${MAIN%/.git}" ;; esac
  fi
  [ "$T" != "=trusted" ] || FOUND_IN=1
fi
# first <key>
first() {
  if [ -n "$FOUND_IN" ]; then
    d=$(pwd -P)
    while :; do
      V=$(toml "$d/.codex/config.toml" "" "$1"); [ -z "$V" ] || return 0
      [ "$d" != "$ROOT" ] && [ "$d" != / ] && [ -n "$d" ] || break
      d=${d%/*}
    done
  fi
  V=$(toml "$USERF" "" "$1"); [ -z "$V" ] || return 0
  V=$(toml "${CODEX_SYSTEM_CONFIG:-/etc/codex/config.toml}" "" "$1")
}
for k in model:model effort:model_reasoning_effort; do
  first "${k#*:}"; V=${V#=}
  case $V in -*|*[!A-Za-z0-9._/:-]*) V="" ;; esac
  printf '%s: %s\n' "${k%%:*}" "$V"
done
