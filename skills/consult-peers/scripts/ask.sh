#!/bin/sh
# Asks one built-in peer, first turn or resume, under deadline.sh. Run it from the checkout the peer should read.
# Arguments: <claude|codex|agy> --host <host> --run <run> --topic <topic> [--session <uuid>] [--resume <id>]
#            [--model <model>] [--effort <effort>]
# It reads the prompt from <run>.md in the session directory and writes <run>.out, .err and .exit (or .timeout).
#
# <host> may be a one-off directory (session-dir.sh --once). Then the peer starts in its empty folder, outside the
# project, there is no resume, and claude and codex save no session. agy has no such switch: its list keeps the conversation.
#
# Every value is checked, then handed to the line through its environment: nothing is pasted into shell text.
# claude: --session is the id of a fresh session. dontAsk refuses every tool the allowlist doesn't name; no
#   settings, hooks, MCP servers or CLAUDE.md load (--bare would, but it takes only an API key). A resumed
#   session keeps the model it last ran on, so a resume passes --model default unless told otherwise.
# codex: the sandbox holds it read-only (exec resume has no -s). A resumed session keeps its last model and effort, so a
#   resume passes what Codex's config names now (codex-defaults.sh).
# agy: -p reads no stdin and ps shows arguments, so it gets the prompt file's path and opens it itself. Without
#   --dangerously-skip-permissions it denies its own shell and answers empty, still exiting 0. So its read-only
#   mode is a request (--mode plan), not a lock.
stop() { printf 'STOP: %s\n' "$*" >&2; exit 2; }
CLI=${1:-}; [ "$#" -eq 0 ] || shift
HOST=; RUN=; TOPIC=; NEW=; ID=; MODEL=; EFFORT=
while [ "$#" -gt 0 ]; do
  [ "$#" -ge 2 ] || stop "$1 has no value"
  case $1 in
    --host) HOST=$2 ;; --run) RUN=$2 ;; --topic) TOPIC=$2 ;; --session) NEW=$2 ;; --resume) ID=$2; [ -n "$ID" ] || stop "--resume has no id" ;;
    --model) MODEL=$2 ;; --effort) EFFORT=$2 ;; *) stop "unknown argument $1" ;;
  esac
  shift 2
done
HERE=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd -P) || exit
ONCE=
case $HOST in
  /*) sh "$HERE/session-dir.sh" "$HOST" > /dev/null || exit
    [ -z "$ID" ] || stop "a one-off has no session to resume"
    ONCE=1; cd "$HOST/empty" || exit; unset OLDPWD ;;
  ''|-*|*[!A-Za-z0-9-]*) stop "the host key is letters, digits and -" ;;
esac
for v in "$RUN" "$TOPIC"; do case $v in ''|-*|*[!A-Za-z0-9-]*) stop "run and topic are letters, digits and -" ;; esac; done
for v in "$NEW" "$ID"; do case $v in -*|*[!A-Za-z0-9-]*) stop "that session id is not letters, digits and -: start the peer fresh" ;; esac; done
for v in "$MODEL" "$EFFORT"; do case $v in -*|*[!A-Za-z0-9._/:-]*) stop "a model or effort is letters, digits and . _ - / :" ;; esac; done
case $CLI in
  claude) [ -n "$ID" ] || [ -n "$NEW" ] || stop "a fresh claude session needs --session <uuid>"
    [ -z "$ID" ] || MODEL=${MODEL:-default} ;;
  codex) if [ -n "$ID" ]; then
      C=$(sh "$HERE/codex-defaults.sh")
      [ -n "$MODEL" ] || MODEL=$(printf '%s\n' "$C" | sed -n 's/^model: //p')
      [ -n "$EFFORT" ] || EFFORT=$(printf '%s\n' "$C" | sed -n 's/^effort: //p')
    fi ;;
  agy) MODEL=${MODEL:-gemini-4-neon-high}; EFFORT=${EFFORT:-high} ;;
  *) stop "not a built-in peer: $CLI" ;;
esac
PEER_RUN=$RUN PEER_NAME="[peer]-$TOPIC" PEER_NEW=$NEW PEER_ID=$ID PEER_MODEL=$MODEL PEER_EFFORT=$EFFORT PEER_ONCE=$ONCE
export PEER_RUN PEER_NAME PEER_NEW PEER_ID PEER_MODEL PEER_EFFORT PEER_ONCE
case $CLI${ID:+-resume} in
  claude) exec sh "$HERE/deadline.sh" "$HOST" "$RUN" <<'LINE'
{ claude -p ${PEER_ONCE:+--no-session-persistence} --session-id "$PEER_NEW" -n "$PEER_NAME" ${PEER_MODEL:+--model "$PEER_MODEL"} --permission-mode dontAsk --allowedTools "Read,Grep,Glob,Bash(git diff:*),Bash(git log:*),Bash(git show:*),Bash(git rev-parse:*)" --setting-sources "" --strict-mcp-config --output-format json < "$D/$PEER_RUN.md" > "$D/$PEER_RUN.out" 2> "$D/$PEER_RUN.err"; printf '%s\n' "$?" > "$D/$PEER_RUN.exit"; }
LINE
    ;;
  claude-resume) exec sh "$HERE/deadline.sh" "$HOST" "$RUN" <<'LINE'
{ claude -p --resume "$PEER_ID" --model "$PEER_MODEL" --permission-mode dontAsk --allowedTools "Read,Grep,Glob,Bash(git diff:*),Bash(git log:*),Bash(git show:*),Bash(git rev-parse:*)" --setting-sources "" --strict-mcp-config --output-format json < "$D/$PEER_RUN.md" > "$D/$PEER_RUN.out" 2> "$D/$PEER_RUN.err"; printf '%s\n' "$?" > "$D/$PEER_RUN.exit"; }
LINE
    ;;
  codex) exec sh "$HERE/deadline.sh" "$HOST" "$RUN" <<'LINE'
{ codex exec --json ${PEER_ONCE:+--ephemeral} ${PEER_ONCE:+--skip-git-repo-check} -s read-only ${PEER_MODEL:+-m "$PEER_MODEL"} ${PEER_EFFORT:+-c "model_reasoning_effort=\"$PEER_EFFORT\""} - < "$D/$PEER_RUN.md" > "$D/$PEER_RUN.out" 2> "$D/$PEER_RUN.err"; printf '%s\n' "$?" > "$D/$PEER_RUN.exit"; }
LINE
    ;;
  codex-resume) exec sh "$HERE/deadline.sh" "$HOST" "$RUN" <<'LINE'
{ codex exec resume --json ${PEER_MODEL:+-m "$PEER_MODEL"} ${PEER_EFFORT:+-c "model_reasoning_effort=\"$PEER_EFFORT\""} -c sandbox_mode='"read-only"' "$PEER_ID" - < "$D/$PEER_RUN.md" > "$D/$PEER_RUN.out" 2> "$D/$PEER_RUN.err"; printf '%s\n' "$?" > "$D/$PEER_RUN.exit"; }
LINE
    ;;
  agy|agy-resume) exec sh "$HERE/deadline.sh" "$HOST" "$RUN" <<'LINE'
{ [ -s "$D/$PEER_RUN.md" ] && agy -p "$PEER_NAME Your prompt is in the file $D/$PEER_RUN.md. Open it with your file-reading tool, never by putting its path in a shell command, and answer it." ${PEER_ID:+--conversation "$PEER_ID"} --model "$PEER_MODEL" --effort "$PEER_EFFORT" --mode plan --sandbox --dangerously-skip-permissions --output-format json > "$D/$PEER_RUN.out" 2> "$D/$PEER_RUN.err"; printf '%s\n' "$?" > "$D/$PEER_RUN.exit"; }
LINE
    ;;
esac
