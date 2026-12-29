# Built-in review peers

`pr-review` follows this file when `~/.config/devkit/bin/devkit-config review-peers` prints `# source: default`. A configured `review-peers` section replaces the whole file. A `peers` section (its `# source:` line ends in `peers)`) sets reviews and consults together and replaces only what it says: the tier counts, the order, the rule that skips the running harness's own CLI, the launch lines and the liveness checks it doesn't mention come from here. What it says about consults alone, an `Advisor:` line included, is not for a review.

## Peers and tiers

- **Peers per tier:** light 0, standard 1, deep 2.
- **Peers in fallback order:** `codex`, then `agy`, then `claude`. A peer is available when its CLI is on PATH and it is not the harness running this review: skip `codex` under Codex, `agy` under Antigravity and `claude` under Claude Code.
- Launch each peer in the background: `Bash(run_in_background: true)` in Claude Code, or your harness's background shell. With neither, run it in the foreground. Use the raw CLIs, not slash commands.

A configured section that lists only some of these never runs the others. To run two peers on a standard review, put a `## review-peers` section in `~/.config/devkit/workflow.md` that says `Peers per tier: light 0, standard 2, deep 2.` and lists them.

## Placeholders

A configured `review-peers` section uses the same names. Run each launch line and each liveness check as one call, after this preamble. It loads the checkout's path as data, since a directory name can hold shell syntax:

```bash
L() { cat "<run>/pr/$1"; }; WT=$(L WT); BASE_OID=$(L BASE_OID); HEAD_OID=$(L HEAD_OID);
```

| placeholder | becomes |
|---|---|
| `<worktree>` | `$WT` — absolute path of the checkout under review |
| `<base>` | `$BASE_OID` — the PR's base commit |
| `<head>` | `$HEAD_OID` — the commit under review |
| `<output-file>` | `<run>/<peer>.md` |
| `<rubric>` | `<run>/rubric.md` |
| `<intent>` | every path under `## Intent sources`, plus `<run>/rules.md`, comma-separated; all in `<run>` |
| `<snapshot>` | `<run>/<peer>-head`: a directory that doesn't exist yet, for a checkout of `<head>` that the launch makes and the liveness check removes |
| `<files>` | `<run>/head/index`: one line per touched file, its copy, a tab, and its path. A peer reads the copies and never puts a path in a command |
| `<session>` | for claude's first review a fresh lowercase UUID (`uuidgen \| tr A-F a-f`), on a resume the previous round's id. Letters, digits and `-` only |
| `<name>` | `[review]-` and the basename of `<run>` |

`<run>` and `<skill>` are the ones `pr-review` names. Every placeholder sits inside double quotes, so each expands once, as data. A configured line that puts one anywhere else: stop and show it to the user. Every path a peer needs lives in `<run>`, since every peer's sandbox can read `/tmp`.

Every launch ends its output file with a line `devkit-exit: <status>`. A nonzero status always means a dead run. A zero proves nothing alone, so each peer has a liveness check: for a live run it prints nothing and exits 0, else it prints a `dead: <why>` line for each reason. A check that couldn't run (it exits nonzero) proves nothing either: count the run dead.

## codex

```bash
bash "<skill>/scripts/codex-launch.sh" "<run>" "<output-file>" "<snapshot>" "<rubric>" "<intent>" "<files>"
```

codex gets a checkout of its own at `<snapshot>`, made without running a hook or a filter from the PR, and on a re-review it reads only the range since the last one. Its review mode keeps its own format, a summary and `[P1]`/`[P2]` comments with no verdict, so your own audit fills the Intent conformance and Questions blocks. When you write your own codex line: `-C`, `-m` and `-c` go before `review`, `--base` is required, and `review --base` takes no prompt.

**Live when** this prints nothing and exits 0. It also removes the snapshot, and keeps its result, so a resumed review can run it again:

```bash
bash "<skill>/scripts/codex-live.sh" "<run>" "<output-file>" "<snapshot>"
```

## agy

```bash
cd "<worktree>" && agy -p "<name> Perform a read-only PR review of this branch against <base> (run git diff <base>...<head>, then read each touched file in full from its copy: every line of <files> is a copy, a tab, and the path it came from. Never open a touched path on disk, since a symlink there can point anywhere, and never put one in a command, since its name can hold shell syntax; review a path with no copy from the diff). Do NOT edit any files or run mutating commands. Apply the review rubric in <rubric>; intent sources: <intent>. Flag bugs, regressions, edge cases, architectural/test smells, and missing coverage with file:line references and severity. Begin your answer with one line: 'Reviewed HEAD: ' then the output of git rev-parse HEAD. Before the verdict, give the rubric's Intent conformance and Questions blocks. End with a line 'Verdict: PASS' or 'Verdict: FAIL', optionally followed by ' — ' and the basis." \
  --model gemini-4-neon-high --effort high --mode plan --sandbox --dangerously-skip-permissions \
  > "<output-file>" 2>&1; printf '\ndevkit-exit: %s\n' "$?" >> "<output-file>"
```

`--dangerously-skip-permissions` is required with `-p`: without it agy refuses its own shell commands and still exits 0. Don't add `--disable-slash-commands` to `--mode plan`. `agy models` lists the model names.

**Live when** this prints nothing and exits 0. It checks the exit line, the first `Reviewed HEAD:` line and the verdict line:

```bash
bash "<skill>/scripts/answer-live.sh" "<run>" "<output-file>"
```

**Resume** (a re-review, **Review sessions**), checked the same way:

```bash
cd "<worktree>" && agy -p "Re-review of the same PR, now at <head>. Apply the paragraph at the top of <rubric>, which is new this round: re-check your own earlier findings first, then review what changed. As before, read each touched file only from its copy (every line of <files> is a copy, a tab, and the path it came from), never put a touched path in a command, do NOT edit any files or run mutating commands, and apply the rest of <rubric>; intent sources: <intent>. Begin your answer with one line: 'Reviewed HEAD: ' then the output of git rev-parse HEAD. Before the verdict, give the rubric's Intent conformance and Questions blocks. End with a line 'Verdict: PASS' or 'Verdict: FAIL', optionally followed by ' — ' and the basis." \
  --conversation "<session>" --model gemini-4-neon-high --effort high --mode plan --sandbox --dangerously-skip-permissions \
  > "<output-file>" 2>&1; printf '\ndevkit-exit: %s\n' "$?" >> "<output-file>"
```

## claude

A separate, headless Claude Code session. Its flags hold it to reading: `dontAsk` refuses every tool the list doesn't name, and it loads none of the user's settings, hooks, MCP servers or `CLAUDE.md`. Don't use `--bare`, which accepts only an API key. Pin a model with `--model <name>` when the account's default isn't the one wanted.

```bash
cd "<worktree>" && claude -p "Perform a read-only PR review of this branch against <base> (run git diff <base>...<head>, then read each touched file in full from its copy: every line of <files> is a copy, a tab, and the path it came from. Never open a touched path on disk, since a symlink there can point anywhere, and never put one in a command, since its name can hold shell syntax; review a path with no copy from the diff). Do NOT edit any files or run mutating commands. Apply the review rubric in <rubric>; intent sources: <intent>. Flag bugs, regressions, edge cases, architectural/test smells, and missing coverage with file:line references and severity. Begin your answer with one line: 'Reviewed HEAD: ' then the output of git rev-parse HEAD. Before the verdict, give the rubric's Intent conformance and Questions blocks. End with a line 'Verdict: PASS' or 'Verdict: FAIL', optionally followed by ' — ' and the basis." \
  --session-id "<session>" --permission-mode dontAsk --allowedTools "Read,Grep,Glob,Bash(git diff:*),Bash(git log:*),Bash(git show:*),Bash(git rev-parse:*)" \
  --setting-sources "" --strict-mcp-config \
  > "<output-file>" 2>&1; printf '\ndevkit-exit: %s\n' "$?" >> "<output-file>"
```

**Live when** this prints nothing and exits 0, as for agy:

```bash
bash "<skill>/scripts/answer-live.sh" "<run>" "<output-file>"
```

**Resume** (a re-review, **Review sessions**), checked the same way:

```bash
cd "<worktree>" && claude -p "Re-review of the same PR, now at <head>. Apply the paragraph at the top of <rubric>, which is new this round: re-check your own earlier findings first, then review what changed. As before, read each touched file only from its copy (every line of <files> is a copy, a tab, and the path it came from), never put a touched path in a command, do NOT edit any files or run mutating commands, and apply the rest of <rubric>; intent sources: <intent>. Begin your answer with one line: 'Reviewed HEAD: ' then the output of git rev-parse HEAD. Before the verdict, give the rubric's Intent conformance and Questions blocks. End with a line 'Verdict: PASS' or 'Verdict: FAIL', optionally followed by ' — ' and the basis." \
  --resume "<session>" --permission-mode dontAsk --allowedTools "Read,Grep,Glob,Bash(git diff:*),Bash(git log:*),Bash(git show:*),Bash(git rev-parse:*)" \
  --setting-sources "" --strict-mcp-config \
  > "<output-file>" 2>&1; printf '\ndevkit-exit: %s\n' "$?" >> "<output-file>"
```

## Review sessions

A re-review resumes each peer that reviewed the previous round, so it checks the fixes against its own findings ([`re-review.md`](re-review.md) *Peer sessions*). The ids live in the checkout's git common dir, which outlives the worktree and is never committed. This makes the directory and prints it:

```bash
C=$(git -C "<worktree>" rev-parse --path-format=absolute --git-common-dir) && mkdir -p "$C/devkit/review-sessions" && printf '%s\n' "$C/devkit/review-sessions"
```

`review-sessions/<pr>.json` there, written with your file tool, one entry per round. A review run again at the same head replaces that round's entry; one that ends `FAIL (peer shortfall)` records none, since it judged nothing. When the file can't be written, say so in Notes and go on: the next round starts its peers fresh. List every launched peer: `live` says whether its run was live, and `session` is `null` when it has no id or its run was dead.

```json
{"repo": "<owner>/<name>", "pr": 7, "rounds": [
  {"round": 1, "head": "<sha>", "run": "<run>", "peers": [
    {"tool": "claude", "session": "<uuid>", "resumed": false, "live": true},
    {"tool": "agy", "session": "<id>", "resumed": false, "live": true},
    {"tool": "codex", "session": null, "resumed": false, "live": true}]}]}
```

Where each id comes from:
- A resumed peer keeps the `<session>` its resume line named: its conversation keeps its first title, so a lookup by this round's name finds nothing. The rules below are for a fresh launch only.
- `claude`: the `<session>` its first-review line names. A fresh launch after a dead resume takes a new UUID, and the round records that new id.
- `agy`: once its run is live, this prints the id, or nothing when no conversation carries the name:

```bash
agy conversations list --sort age --limit 0 | awk -v n="<name>" 'index($0, " /plan " n " ") { id = $1 } END { if (id ~ /^[0-9a-f-]+$/) print id }'
```

- `codex`: review mode prints no session id, so `codex` starts fresh every round.

A configured section that points at this file's `## agy` or `## claude` section takes its resume line too, and these rules for its id. One that gives its own lines for a peer resumes it only when it gives a resume line as well.

## Why a run died

Only the checks above decide whether a run is dead: a live review can quote any error message from the diff it read. Once one is dead, these name the cause:

| transcript shows | cause |
|---|---|
| a last line other than `devkit-exit: 0` | the CLI exited nonzero, or was killed before the line was written; any row below names why |
| `Error: Specify --uncommitted, --base, --commit…` | codex launched without `--base` |
| `ERROR: The '<model>' model is not supported…`, or a `"status":4xx` body | codex's model was rejected. Give the launch script a model as its last argument, choosing one `~/.codex/config.toml` shows this install accepts (`[tui.model_availability_nux]`, `[notice.model_migrations]`) |
| `Error: invalid model selection` | agy's model slug changed; check `agy models` |
| `jetski: no output produced` | agy soft-denied its shell: `--dangerously-skip-permissions` is missing |
| on a resume, `No conversation found` | the session is gone (pruned, another machine, logged out). Any dead resume, whatever its cause, gets one fresh launch of the same peer (`pr-review` **Re-reviews**) |
| `authentication required`, `Failed to start:` | the CLI needs a login or failed to start |
| `Not logged in`, `Invalid API key` | claude needs `claude` run once interactively to log in |
| `Reviewed HEAD` missing and a line saying a tool or command was denied | claude's allowlist refused a command it needed; it reviews from the diff and the copies, so the prompt or the allowlist changed |
| `refused: info/attributes can select a filter` | a filter could run on the PR's files: the repository's `info/attributes` (`git rev-parse --git-path info/attributes`) gives a path a `filter`, or git's configuration defines a driver named `unset` or `unspecified` (`git config --get-regexp '^filter\.uns'`), or git's lookup failed. codex can't review this repository until none holds. The liveness check says the same as `dead: cannot read the snapshot's status` |
| `fatal: '<snapshot>' already exists`, or `invalid reference` | codex's snapshot couldn't be made: a leftover directory at `<snapshot>`, or `<head>` isn't in the checkout's repository |

Never assert a model name is invalid; the CLI version is the moving part.
