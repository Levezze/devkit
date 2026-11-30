# Built-in review peers

`pr-review` follows this file when `~/.config/devkit/bin/devkit-config review-peers` prints `# source: default`. A configured `review-peers` section replaces the whole file.

## Peers and tiers

- **Peers per tier:** light 0, standard 1, deep 2.
- **Peers in fallback order:** `codex`, then `agy`. A peer is available when its CLI is on PATH and it is not the harness running this review: skip `codex` under Codex and `agy` under Antigravity.
- Launch each peer in the background: `Bash(run_in_background: true)` in Claude Code, or your harness's background shell. With neither, run it in the foreground. Invoke the raw CLIs, not slash commands.

Placeholders in the launch lines:

| placeholder | value |
|---|---|
| `<worktree-abs-path>` | absolute path of the checkout under review |
| `<rubric>` | absolute path of the adversarial-reviewer rubric (pr-review step 4) |
| `<intent>` | the intent-source paths, comma-separated (pr-review step 1) |

Each launch line is the one `claude/CLAUDE.md` carried before this file existed, changed in two places: the output path is the review's findings file, and the line hands the peer the rubric.

## codex

```bash
cd <worktree-abs-path> && codex -C <worktree-abs-path> \
  -c developer_instructions="Review per the rubric in <rubric>. Intent sources: <intent>. Before your verdict, give the rubric's Intent conformance and Questions blocks. Write no files." \
  review --base origin/main \
  > /tmp/pr-review-<pr#>-<TS>-codex.md 2>&1
```

- **Worktree trap:** codex resolves `process.cwd()` = the ROOT repo, NOT the worktree you're logically in (shell cwd snaps back to root), so it reviews unrelated changes on the root's branch. Both the `cd` and the `-C` guard against that (and `cd` guards `agy` too).
- **`-C/--cd` and `-m/--model` are GLOBAL flags — they go before `review`.** `codex review -C <dir>` is invalid. `review`'s own flags are only `--base`, `--commit`, `--uncommitted`, `--title`, `--enable`, `--disable`, `-c`.
- **`--base` is mandatory; there is no auto-diff.** Use `origin/main` — a worktree's local `main` ref is routinely stale or absent.
- **`--background` is not a flag.** Background it with `Bash(run_in_background: true)` and redirect.
- **The rubric goes in `-c developer_instructions=`, placed before `review`.** `codex review --base` refuses a prompt (`the argument '--base <BRANCH>' cannot be used with '[PROMPT]'`, exit 2). The flag replaces any `developer_instructions` in the user's `~/.codex/config.toml` for this run only. Codex reads and applies the rubric, but review mode keeps its own output format (`[P1]`/`[P2]` comments under a summary sentence), so expect no Intent conformance or Questions block from it.

## agy

```bash
cd <worktree-abs-path> && agy -p "Perform a read-only PR review of this branch against origin/main (run git diff origin/main...HEAD and read touched files in full). Do NOT edit any files or run mutating commands. Flag bugs, regressions, edge cases, architectural/test smells, and missing coverage with file:line references and severity, and end with Verdict: PASS or FAIL. Apply the review rubric in <rubric>, giving its Intent conformance and Questions blocks before the verdict; intent sources: <intent>." \
  --model gemini-4-neon-high --effort high --mode plan --sandbox --dangerously-skip-permissions \
  > /tmp/pr-review-<pr#>-<TS>-agy.md 2>&1
```

- **`agy` headless traps:** the CLI model slug is `gemini-4-neon-high` (check `agy models` if changed); `--dangerously-skip-permissions` is required in `-p` mode or `agy` soft-denies shell commands (`jetski: no output produced`) and **exits 0**; do not combine `--disable-slash-commands` with `--mode plan`.

## Liveness

**A dead reviewer run is indistinguishable from a clean one, and exit code 0 will not tell you** — exit 0 is measured on `codex` (omitting `--base`, or 400 on rejected model) and `agy` (headless permission soft-deny printing `jetski: no output produced`). Before counting a reviewer as having participated, check duration, a present verdict sentence, and:

```bash
tail -50 /tmp/pr-review-<pr#>-<TS>-codex.md \
  | grep -E -e '"status":4[0-9][0-9]' -e 'Specify --uncommitted'

tail -50 /tmp/pr-review-<pr#>-<TS>-agy.md \
  | grep -E -e 'jetski: no output produced' -e 'invalid model selection' -e 'authentication required' -e 'Failed to start:'
```

(one `-e` per alternative on purpose — an escaped `\|` in an ERE matches a literal pipe and silently matches nothing; `tail` on purpose too, since any diff that discusses these markers contains them). A Codex 400 means the config's default model is not accepted by the installed CLI — pin `-m <model>` **before** `review`, choosing one `~/.codex/config.toml` shows this install accepts (`[tui.model_availability_nux]`, `[notice.model_migrations]`). An `agy` `invalid model selection` means check `agy models`. Never assert a model name is invalid; the CLI version is the moving part.

A live run takes tens of seconds to minutes, not an instant, and its transcript names files in the PR diff. A transcript that names none reviewed the wrong checkout: count it as dead.
