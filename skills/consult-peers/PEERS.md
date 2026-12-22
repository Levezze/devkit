# Built-in consult peers

`consult-peers` follows this file when `~/.config/devkit/bin/devkit-config consult-peers` prints `# source: default`. A configured `consult-peers` section names the peers and may replace any peer's lines; whatever it leaves unsaid comes from here, the host rule under *Peers* included.

## Peers

Every one of `claude`, `codex` and `agy` whose CLI is on PATH, minus the host's own: the CLI of the harness running this consult (`claude` under Claude Code, `codex` under Codex, `agy` under Antigravity). A host whose harness is none of the three keeps all three.

The host's own CLI is skipped from a configured list too, unless the section says to run it anyway: that is how a Claude-only machine gets a peer, a separate Claude session under Claude Code.

With none left, say so, name the fix (a `consult-peers` section that names the host's own CLI and says to run it anyway, installing another CLI, or an `Advisor: on` line for the host's advisor, on a host that has one), and stop, unless SKILL.md §1 *Advisor alone* applies (the advisor is on and the host has one): then the advisor answers alone.

## Session directory

Every consult from one host chat shares a directory under the repository's git common dir, so every worktree sees it, removing a worktree after merge keeps it, and git never commits it. Run this first in the same call as each line below, from the checkout; `<host>` is the chat's key (SKILL.md §2), letters, digits and `-` only. It ends in `&&`, and each line below is one `{ …; }` group, so a failed lookup runs nothing and writes nothing:

```bash
D=$(git rev-parse --path-format=absolute --git-common-dir) && D="$D/devkit/consult-peers/<host>" && mkdir -p "$D" && chmod 700 "$D" &&
```

Before a consult's first write there, run it on its own as `… && chmod 700 "$D" && printf '%s\n' "$D"`, so the directory is private before it holds anything, and write every file into the absolute path it prints. It is owner-only, since it holds the user's quoted words and the peers' answers. It holds `sessions.json` and one file set per peer per consult, named by `<run>`: `<n>-<peer>`, or `<n>-<peer>-retry` for a retry. `<run>.md` is that peer's prompt, written with your file tool; `<run>.out`, `.err` and `.exit` are what the line writes; `<run>.timeout` is what the *Deadline* wrapper writes when the line outlives it or the wrapper is stopped (or you, with your file tool, when the wrapper was killed outright). The repository's path is never pasted into a line: `$D` carries it as data. agy alone gets the prompt file's path as prompt text, which it opens with its file tool (*agy*).

Placeholders, each filled before the line runs: `<n>` the consult's number, one more than the highest number already in the directory; `<uuid>` a fresh lowercase UUID (`uuidgen | tr A-F a-f`); `<id>` the peer's session id from `sessions.json`; `<model>` and `<effort>` the `model` and `model_reasoning_effort` a codex first turn would get here, read at each consult, each from the first of these files that names it at its top level: a `.codex/config.toml` in the checkout (the folder the line runs from, then each folder above it up to the checkout's root), only when Codex trusts the project (`trust_level = "trusted"` under `[projects."<path>"]` in the user's config: this checkout's own entry decides, and only a checkout with none takes the repository's main one's); the user's `${CODEX_HOME:-$HOME/.codex}/config.toml`; `/etc/codex/config.toml`. Measured: a trusted project's file beats the user's, so a resume that read only the user's would move the session off what its first turn ran on. Codex applies no profile without `--profile`, which neither line passes, so profile files don't count. Use a `<model>` or `<effort>` only when it is letters, digits and `. _ - / :`; when that first value is anything else, leave its flag out, and don't read the next file: the first turn didn't use it. Use an `<id>` only when it is letters, digits and `-`; anything else is a corrupt session file, so start that peer fresh.

Each peer has two lines, the first turn and the resume. Every line runs inside the *Deadline* wrapper, one task per peer, and writes the CLI's exit status to `.exit` when the CLI ends.

## claude

```bash
{ claude -p --session-id "<uuid>" -n "[peer]-<topic>" --permission-mode dontAsk --allowedTools "Read,Grep,Glob,Bash(git diff:*),Bash(git log:*),Bash(git show:*),Bash(git rev-parse:*)" --setting-sources "" --strict-mcp-config --output-format json < "$D/<run>.md" > "$D/<run>.out" 2> "$D/<run>.err"; printf '%s\n' "$?" > "$D/<run>.exit"; }
```

```bash
{ claude -p --resume "<id>" --model default --permission-mode dontAsk --allowedTools "Read,Grep,Glob,Bash(git diff:*),Bash(git log:*),Bash(git show:*),Bash(git rev-parse:*)" --setting-sources "" --strict-mcp-config --output-format json < "$D/<run>.md" > "$D/<run>.out" 2> "$D/<run>.err"; printf '%s\n' "$?" > "$D/<run>.exit"; }
```

- **Model:** the account's default, as in `pr-review`. When the user asks for another, pass it with `--model` (on the resume line, in place of `default`) on every claude launch of that consultation, a dead resume's retry included. A resumed session keeps the model it last ran on (measured), so the resume line passes `--model default`, which puts the next consultation back on the account's default.
- **Session id:** the `<uuid>` you chose; the output's `session_id` repeats it.
- **Answer:** `result` in the JSON on the output's last line (a warning line can come first).
- **Read-only at the tool:** `dontAsk` refuses every tool the allowlist doesn't name, and Claude Code refuses a git command that writes (`git diff --output=…`). `--setting-sources ""` and `--strict-mcp-config` load none of the user's settings, hooks, MCP servers or `CLAUDE.md`; the login still works. `--bare` is not used: it takes only an API key.
- **Found by name:** `-n` names the session `[peer]-<topic>` in `claude --resume`.

## codex

```bash
{ codex exec --json -s read-only - < "$D/<run>.md" > "$D/<run>.out" 2> "$D/<run>.err"; printf '%s\n' "$?" > "$D/<run>.exit"; }
```

```bash
{ codex exec resume --json -m "<model>" -c model_reasoning_effort='"<effort>"' -c sandbox_mode='"read-only"' "<id>" - < "$D/<run>.md" > "$D/<run>.out" 2> "$D/<run>.err"; printf '%s\n' "$?" > "$D/<run>.exit"; }
```

- **Model:** whatever model and effort Codex's own config names, as in `pr-review`; none is pinned here. The first-turn line leaves both to the config. Measured, a resumed session keeps the model and effort it last ran on, so the resume line always passes what the config names now, which puts the next consultation back on the default. When the user asks for another model or effort, pass it with `-m` or, for the effort, `-c` with `model_reasoning_effort` (on the resume line, in place of that value) on every codex launch of that consultation, a dead resume's retry included. When the config names no model or no effort, or names one refused above, leave that flag out; after an override of that setting, clear `session` and `started` on codex's session-file entry once it has answered, so the next consultation starts codex fresh. Write the cleared id as `cleared` on the entry, so it is never recovered from its `.out` file (SKILL.md §2). A session that last ran on a setting since dropped from the config, or on one an older version of this file pinned, stays on it when resumed. That is accepted: nothing in the session file shows it, and starting fresh every time would cost everyone whose config names neither setting their session. To move such a session, clear it the same way.
- **Session id:** `thread_id` on the `thread.started` line.
- **Answer:** the `text` of the last `item.completed` line whose item is an `agent_message`.
- **Read-only:** the sandbox. `exec resume` has no `-s`, so the resume sets `sandbox_mode` through `-c`; measured, a write there fails with `Operation not permitted`.
- **Found by id only:** an `exec` session gets no name; `sessions.json` holds its id, and `codex resume <id>` opens it.

## agy

```bash
{ [ -s "$D/<run>.md" ] && agy -p "[peer]-<topic> Your prompt is in the file $D/<run>.md. Open it with your file-reading tool, never by putting its path in a shell command, and answer it." --model gemini-4-neon-high --effort high --mode plan --sandbox --dangerously-skip-permissions --output-format json > "$D/<run>.out" 2> "$D/<run>.err"; printf '%s\n' "$?" > "$D/<run>.exit"; }
```

```bash
{ [ -s "$D/<run>.md" ] && agy -p "[peer]-<topic> Your prompt is in the file $D/<run>.md. Open it with your file-reading tool, never by putting its path in a shell command, and answer it." --conversation "<id>" --model gemini-4-neon-high --effort high --mode plan --sandbox --dangerously-skip-permissions --output-format json > "$D/<run>.out" 2> "$D/<run>.err"; printf '%s\n' "$?" > "$D/<run>.exit"; }
```

- **Session id:** `conversation_id`.
- **Answer:** `response`, counted only when `status` is `SUCCESS`.
- **Prompt by path:** `agy -p` reads no stdin, and a process's arguments are visible to every user on the machine (`ps`), so the user's words never go into one. agy gets a short prompt naming its prompt file and opens the file itself, with its file-reading tool, so the repository's path never reaches its shell (measured: from a worktree, under `--sandbox`, it reads the file in the git common dir, and a resume recalls the earlier turn). The `[ -s … ]` test stops a missing or empty prompt file from launching agy at all.
- **Read-only by request, not by the tool:** `--mode plan` makes agy plan and ask before writing (measured: told to write a file, it asked for approval and wrote nothing), but `--dangerously-skip-permissions` approves any tool it does call, so nothing at the tool stops a write. Without that flag it denies its own shell and answers empty. claude and codex are held read-only by the tool; agy, as in `pr-review`, by its mode.
- **Model:** pinned to Gemini 4 Neon at high effort, the same pin as `pr-review`. When the user asks for another, change `--model` or `--effort` on every agy launch of that consultation, a dead resume's retry included. Both lines always pass the pin, so the next consultation is back on it.
- **Headless traps:** `--dangerously-skip-permissions` is required, or agy soft-denies its shell and still exits 0; the model slug changes (`agy models`).
- **Found by name:** agy titles a conversation by its first prompt, `/plan ` and its start under `--mode plan`, so `agy conversations list` shows `/plan [peer]-<topic> …`.

## Deadline

Every launch runs inside this wrapper, in the background or, on a host with no background shell, in the foreground: put the peer's line, the whole `{ …; }` group, in place of `<line>`, after the setup line as before. The line sits in a quoted here-document, so its quotes and `$` reach `sh` as written; the here-document feeds the read from outside its `$( … )`, since an old shell (bash 3.2) can't parse a `case` or a lone quote inside one. It runs in its own process group (through `perl`, else `setsid`), and the wrapper waits for it. When the line is still running 900 seconds (15 minutes) of wall time after it started, the wrapper writes `<run>.timeout` first, then kills the whole group with `KILL`: the line's shell, the CLI and every process the CLI started. A CLI or child that ignores `TERM` can't survive that, and nothing gets a grace period, since the run is discarded anyway. With neither `perl` nor `setsid`, it lists the tree (`pgrep -P`) each second while it waits and once more at the deadline, stops every process listed, then kills them; a process that leaves the tree (a daemon), one forked between the last listing and the stop, or the whole tree below the line's shell on a machine with no `pgrep` either, escapes only that fallback. One more limit, of the `setsid` branch alone: in a shell with job control on, `setsid` forks, the wrapper is left holding a process that has already exited and returns at once with neither record, and the line runs on with no deadline. *Live when* counts that launch dead; run the wrapper from a shell without job control, as a tool call's shell is. A foreground launch therefore returns by the deadline, and a run that comes back later can never count.

The line's own group is out of reach of a signal sent to the wrapper's, so the wrapper ends the line the same way when it is itself stopped with `TERM`, `INT` or `HUP` (a tool call that reaches your harness's own limit, a stopped background task): it writes `<run>.timeout` unless the line already finished, kills the line, and exits. It waits on its one-second sleep, so the signal is handled at once and not when the sleep ends. With neither `perl` nor `setsid` the line shares the wrapper's group, so the same signal also ends the line's own shell, and what that shell started can no longer be listed from it: the wrapper keeps the loop's last two listings and stops those processes too. Two, since the signal also cuts short a listing in progress, and the one before it is then the newest whole one. So what escapes is a process started after the last whole listing, up to two seconds back, and everything below the line's shell when the signal lands before the first listing is done. Apart from that `setsid` limit, only a wrapper killed outright (`KILL`) leaves its line running and no record, which *Live when* covers. The wrapper is pasted into your own shell, aliases included, so it reads the line with `command cat` and its helpers carry names no command has.

```bash
{ { L=$(command cat); } <<'LINE'
<line>
LINE
  S0=$(date +%s); G=; T=; T0=
  if command -v perl > /dev/null 2>&1; then G=perl; elif command -v setsid > /dev/null 2>&1; then G=setsid; fi
  dl_kin() { printf '%s\n' "$1"; for c in $(pgrep -P "$1" 2> /dev/null); do dl_kin "$c"; done; }
  dl_reap() { [ -f "$D/<run>.exit" ] || : > "$D/<run>.timeout"
    if [ -n "$G" ]; then kill -KILL -- "-$P" 2> /dev/null
    else T="$T0 $T $(dl_kin "$P")"; kill -STOP $(printf '%s\n' "$T") 2> /dev/null; kill -KILL $(printf '%s\n' "$T") 2> /dev/null; fi; }
  case $G in
    perl) D=$D perl -e 'setpgrp(0, 0); exec @ARGV or exit 127' -- sh -c "$L" & ;;
    setsid) D=$D setsid sh -c "$L" & ;;
    *) D=$D sh -c "$L" & ;;
  esac; P=$!; trap 'dl_reap; exit 143' TERM INT HUP
  while [ ! -f "$D/<run>.exit" ] && kill -0 "$P" 2> /dev/null; do
    if [ $(( $(date +%s) - S0 )) -ge 900 ]; then dl_reap; break; fi
    [ -n "$G" ] || { T0=$T; T=$(dl_kin "$P"); }
    sleep 1 & wait "$!"
  done; wait "$P" 2> /dev/null; trap - TERM INT HUP; }
```

## Live when

A run counts when all hold: `.exit` is `0`; the session id is where its section says; the answer is non-empty (and, for agy, `status` is `SUCCESS`). Anything else is dead; `.err` usually says why (a login, a rejected model, a pruned session). A run with a `<run>.timeout` file is dead, whatever its `.exit` or `.out` say, then or later: the *Deadline* wrapper writes it when the line outlives 15 minutes, or when the wrapper is stopped first. A peer whose task ended with neither file (its wrapper was killed outright, or `setsid` forked under job control) is counted dead, and so is one still running after 17 minutes with no `.timeout`, which gives the wrapper's own 15-minute deadline room to fire first: write its `<run>.timeout` with your file tool, stop its background task if your harness can, and ignore whatever it writes later.
