# Built-in consult peers

`consult-peers` follows this file when `~/.config/devkit/bin/devkit-config consult-peers` prints `# source: default`. A configured `consult-peers` section replaces the peer rule below and may replace any peer's lines; whatever it leaves unsaid comes from here.

## Peers

Every one of `claude`, `codex` and `agy` whose CLI is on PATH, minus the host's own: the CLI of the harness running this consult (`claude` under Claude Code, `codex` under Codex, `agy` under Antigravity). A host whose harness is none of the three keeps all three.

With none left, say so and stop: "only Claude is installed, and it is the host" is an answer, not an error. A `consult-peers` section that names `claude` runs a separate Claude session as a peer even under Claude Code.

## Session directory

Every consult on one topic shares a directory under the repository's git common dir, so every worktree sees it, removing a worktree after merge keeps it, and git never commits it. Run this first in the same call as each line below, from the checkout; `<topic>` is the plan's slug, or a short lowercase slug you pick:

```bash
D="$(git rev-parse --path-format=absolute --git-common-dir)/devkit/consult-peers/<topic>"; mkdir -p "$D"
```

It holds `sessions.json`, and per consult `<n>` the prompt `<n>-prompt.md` (written with your file tool) and each peer's `<n>-<peer>.out`, `.err` and `.exit`. The repository's path is never pasted into a line: `$D` carries it as data.

Placeholders, each filled before the line runs: `<n>` the consult's number in this topic (1, 2, …); `<uuid>` a fresh lowercase UUID (`uuidgen | tr A-F a-f`); `<id>` the peer's session id from `sessions.json`. Use an `<id>` only when it is letters, digits and `-`; anything else is a corrupt session file, so start that peer fresh.

Each first turn has a second line, the resume. Every line runs in the background, one task per peer, and writes the CLI's exit status to `.exit` when the CLI ends.

## claude

```bash
claude -p --session-id "<uuid>" -n "[peer]-<topic>" --permission-mode dontAsk --allowedTools "Read,Grep,Glob,Bash(git diff:*),Bash(git log:*),Bash(git show:*),Bash(git rev-parse:*),Bash(git status:*)" --setting-sources "" --strict-mcp-config --output-format json < "$D/<n>-prompt.md" > "$D/<n>-claude.out" 2> "$D/<n>-claude.err"; printf '%s\n' "$?" > "$D/<n>-claude.exit"
```

```bash
claude -p --resume "<id>" --permission-mode dontAsk --allowedTools "Read,Grep,Glob,Bash(git diff:*),Bash(git log:*),Bash(git show:*),Bash(git rev-parse:*),Bash(git status:*)" --setting-sources "" --strict-mcp-config --output-format json < "$D/<n>-prompt.md" > "$D/<n>-claude.out" 2> "$D/<n>-claude.err"; printf '%s\n' "$?" > "$D/<n>-claude.exit"
```

- **Session id:** the `<uuid>` you chose; the output's `session_id` repeats it.
- **Answer:** `result` in the JSON on the output's last line (a warning line can come first).
- **Read-only at the tool:** `dontAsk` refuses every tool the allowlist doesn't name, and Claude Code refuses a git command that writes (`git diff --output=…`). `--setting-sources ""` and `--strict-mcp-config` load none of the user's settings, hooks, MCP servers or `CLAUDE.md`; the login still works. `--bare` is not used: it takes only an API key.
- **Found by name:** `-n` names the session `[peer]-<topic>` in `claude --resume`.

## codex

```bash
codex exec --json -s read-only - < "$D/<n>-prompt.md" > "$D/<n>-codex.out" 2> "$D/<n>-codex.err"; printf '%s\n' "$?" > "$D/<n>-codex.exit"
```

```bash
codex exec resume --json -c sandbox_mode='"read-only"' "<id>" - < "$D/<n>-prompt.md" > "$D/<n>-codex.out" 2> "$D/<n>-codex.err"; printf '%s\n' "$?" > "$D/<n>-codex.exit"
```

- **Session id:** `thread_id` on the `thread.started` line.
- **Answer:** the `text` of the last `item.completed` line whose item is an `agent_message`.
- **Read-only:** the sandbox. `exec resume` has no `-s`, so the resume sets `sandbox_mode` through `-c`; measured, a write there fails with `Operation not permitted`.
- **Found by id only:** an `exec` session gets no name; `sessions.json` holds its id, and `codex resume <id>` opens it.

## agy

```bash
agy -p "$(cat "$D/<n>-prompt.md")" --model gemini-4-neon-high --mode plan --sandbox --dangerously-skip-permissions --output-format json > "$D/<n>-agy.out" 2> "$D/<n>-agy.err"; printf '%s\n' "$?" > "$D/<n>-agy.exit"
```

```bash
agy -p "$(cat "$D/<n>-prompt.md")" --conversation "<id>" --model gemini-4-neon-high --mode plan --sandbox --dangerously-skip-permissions --output-format json > "$D/<n>-agy.out" 2> "$D/<n>-agy.err"; printf '%s\n' "$?" > "$D/<n>-agy.exit"
```

- **Session id:** `conversation_id`.
- **Answer:** `response`, counted only when `status` is `SUCCESS`.
- **Prompt as one argument:** `agy -p` reads no stdin. `"$(cat …)"` hands the file over as one word, and the shell never re-reads what it holds.
- **Headless traps:** `--dangerously-skip-permissions` is required, or agy soft-denies its shell and still exits 0; the model slug changes (`agy models`).
- **Found by name:** agy titles a conversation by its first prompt, so `agy conversations list` shows `[peer]-<topic>`.

## Live when

A run counts when all hold: `.exit` is `0`; the session id is where its section says; the answer is non-empty (and, for agy, `status` is `SUCCESS`). Anything else is dead; `.err` usually says why (a login, a rejected model, a pruned session). A peer still running after 15 minutes is stopped and counted dead.
