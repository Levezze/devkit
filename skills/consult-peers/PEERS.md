# Built-in consult peers

What a configured `consult-peers` section leaves unsaid comes from here, the host rule under *Peers* included.

## Peers

Every one of `claude`, `codex` and `agy` whose CLI is on PATH, minus the host's own: the CLI of the harness running this consult.

The host's own CLI is skipped from a configured list too, unless the section says to run it anyway: that is how a Claude-only machine gets a peer.

With none left, name the fix (a `consult-peers` section that names the host's own CLI and says to run it anyway, installing another CLI, or an `Advisor: on` line for the host's advisor, on a host that has one), and stop, unless SKILL.md §1 *Advisor alone* applies (the advisor is on and the host has one).

## Running a peer

From the checkout, one background task per peer:

```bash
sh <skill>/scripts/ask.sh <claude|codex|agy> --host <host> --run <run> --topic <topic>
```

- **First turn:** add nothing for codex and agy; for claude, `--session <uuid>`, a fresh lowercase UUID (`uuidgen | tr A-F a-f`).
- **Resume:** add `--resume <id>`, the peer's `session` in `sessions.json`. When the script refuses that id, start the peer fresh.
- **`<run>`** is `<n>-<peer>`, or `<n>-<peer>-retry` for a retry. `<n>` is the consult's number, one more than the highest in the directory.
- **Files** in the session directory: `<run>.md`, the prompt you write; `<run>.out`, `.err` and `.exit`; `<run>.timeout`, when the run outlives its deadline or its script is stopped.
- **Another model or effort**, when the user asks for one: `--model <model>`, `--effort <effort>` (not for claude), on every launch of that consultation, a dead resume's retry included. The next consultation is back on the default; *codex* has one exception.

## claude

- **Model:** the account's default.
- **Session id:** the `<uuid>` you chose; the output's `session_id` repeats it.
- **Answer:** `result` in the JSON on the output's last line (a warning line can come first).
- **Read-only at the tool:** only reading tools and four reading git commands are allowed; none of the user's settings, hooks, MCP servers or `CLAUDE.md` load.

## codex

- **Model:** whatever model and effort Codex's own config names, as in `pr-review`; none is pinned. A resumed session keeps what it last ran on, so a resume passes what the config names now: `codex-defaults.sh` prints it.
- **After an override the config can't undo:** when `codex-defaults.sh` prints no value for the setting the user overrode, clear `session` and `started` on codex's entry once it has answered, so the next consultation starts codex fresh. Write the cleared id as `cleared` on the entry, so it is never recovered from its `.out` file (SKILL.md §2). A session that last ran on a setting since dropped from the config stays on it. That is accepted; to move it, clear it the same way.
- **Session id:** `thread_id` on the `thread.started` line.
- **Answer:** the `text` of the last `item.completed` line whose item is an `agent_message`.
- **Read-only:** the sandbox.

## agy

- **Model:** pinned to Gemini 4 Neon at high effort, the same pin as `pr-review`. `agy models` lists the current slugs.
- **Session id:** `conversation_id`.
- **Answer:** `response`, counted only when `status` is `SUCCESS`.
- **Prompt by path:** other users on the machine can see a process's arguments, so agy gets only the prompt file's path. A missing or empty prompt file launches nothing.
- **Read-only by request, not by the tool:** `--mode plan` makes it ask before writing, but nothing stops a write.

## Deadline

`ask.sh` runs each peer under `deadline.sh`, which ends it after 15 minutes with everything it started. A configured peer's own line, one `{ …; }` group that writes the CLI's status to `"$D/<run>.exit"`, runs under it too, and finds the session directory in `$D`:

```bash
sh <skill>/scripts/deadline.sh <host> <run> <<'LINE'
<line>
LINE
```

Fill its placeholders first, a value only when it is letters, digits and `. _ - / :`.

## Live when

A run counts when all hold: `.exit` is `0`; the session id is where its section says; the answer is non-empty (and, for agy, `status` is `SUCCESS`). Anything else is dead; `.err` usually says why.

A run with a `<run>.timeout` file is dead, whatever its `.exit` or `.out` say, then or later. A task that ended with neither file is counted dead. So is one still running after 17 minutes with no `.timeout`: write its `<run>.timeout` with your file tool, and stop its background task if you can.
