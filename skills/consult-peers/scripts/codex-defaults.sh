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
# Each line is read by character, so brackets, quotes and # inside a string or a comment mean nothing, and a line
# inside a multi-line string or array is neither a header nor a key.
toml() {
  [ -f "$1" ] || return 0
  WANT=$2 KEY=$3 awk '
    function val(x,  q, i) { sub(/^[ \t]+/, "", x); q = substr(x, 1, 1)
      if (q != "\"" && q != "\047") return x
      x = substr(x, 2); i = index(x, q); return i ? substr(x, 1, i - 1) : x }
    # The line without its comment. ml: the delimiter of a string still open after it; depth: its open brackets.
    function scan(s,  i, c) {
      for (i = 1; i <= length(s); i++) { c = substr(s, i, 1)
        if (ml != "") {
          if (c == "\\" && ml == "\"\"\"") i++
          else if (substr(s, i, 3) == ml) { c = substr(ml, 1, 1); ml = ""; i += 2; while (substr(s, i + 1, 1) == c) i++ }
        } else if (c == "#") return substr(s, 1, i - 1)
        else if (c == "\"" || c == "\047") {
          if (substr(s, i, 3) == c c c) { ml = c c c; i += 2; continue }
          while (++i <= length(s) && substr(s, i, 1) != c) if (c == "\"" && substr(s, i, 1) == "\\") i++
        } else if (c ~ /[[{]/) depth++
        else if (c ~ /[]}]/) depth-- }
      return s }
    BEGIN { want = ENVIRON["WANT"]; key = ENVIRON["KEY"]; here = (want == "") }
    { sub(/\r$/, ""); inside = (ml != "" || depth > 0); line = scan($0) }
    inside { next }
    /^[ \t]*\[/ {
      if (want == "") exit
      h = line; sub(/^[ \t]*\[[ \t]*/, "", h); sub(/[ \t]*\][ \t]*$/, "", h)
      here = (h == "projects.\"" want "\"" || h == "projects.\047" want "\047"); next }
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
