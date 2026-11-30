# Built-in review peers

`pr-review` follows this file when `~/.config/devkit/bin/devkit-config review-peers` prints `# source: default`. A configured `review-peers` section replaces the whole file.

## Peers and tiers

- **Peers per tier:** light 0, standard 1, deep 2.
- **Peers in fallback order:** `codex`, then `agy`. A peer is available when its CLI is on PATH and it is not the harness running this review: skip `codex` under Codex and `agy` under Antigravity.
- Launch each peer in the background: `Bash(run_in_background: true)` in Claude Code, or your harness's background shell. With neither, run it in the foreground. Invoke the raw CLIs, not slash commands.

To run both peers on a standard review, put a `## review-peers` section in `~/.config/devkit/workflow.md` that says `Peers per tier: light 0, standard 2, deep 2.` and lists the two peers below.

## Placeholders

`pr-review` fills these into each launch line and liveness check before running it. A configured `review-peers` section uses the same names.

| placeholder | value |
|---|---|
| `<worktree>` | absolute path of the checkout under review (the PR's head branch) |
| `<base>` | `origin/<baseRefName>` of the PR, fetched |
| `<output-file>` | `<run>/<peer>.md` in the review's run directory |
| `<rubric>` | `<run>/rubric.md`, the copy of the adversarial-reviewer rubric |
| `<intent>` | the intent-source paths plus `<run>/rules.md`, comma-separated |

`<run>` is the review's private run directory under `/tmp` (pr-review step 0). Both peers' sandboxes can read `/tmp`, so every path a peer needs lives there.

## codex

```bash
cd "<worktree>" && codex -C "<worktree>" \
  -c developer_instructions="Review per the rubric in <rubric>. Intent sources: <intent>. Write no files." \
  review --base "<base>" \
  > "<output-file>" 2>&1
```

- **Worktree trap:** codex resolves `process.cwd()` = the ROOT repo, NOT the worktree you're logically in (shell cwd snaps back to root), so it reviews unrelated changes on the root's branch. Both the `cd` and the `-C` guard against that (and `cd` guards `agy` too).
- **`-C/--cd` and `-m/--model` are GLOBAL flags — they go before `review`.** `codex review -C <dir>` is invalid. `review`'s own flags are only `--base`, `--commit`, `--uncommitted`, `--title`, `--enable`, `--disable`, `-c`.
- **`--base` is mandatory; there is no auto-diff.** Use the remote ref `<base>`: a worktree's local branch of the same name is routinely stale or absent.
- **`--background` is not a flag.** Background it with `Bash(run_in_background: true)` and redirect.
- **The rubric goes in `-c developer_instructions=`, placed before `review`.** `codex review --base` refuses a prompt (`the argument '--base <BRANCH>' cannot be used with '[PROMPT]'`, exit 2). The flag replaces any `developer_instructions` in the user's `~/.codex/config.toml` for this run only.
- **Review mode keeps its own output format:** a summary paragraph, then `[P1]`/`[P2]` comments. It emits no Intent conformance, Questions or `Verdict:` block, so the launch line doesn't ask for them; `pr-review`'s own audit fills those blocks.

**Live when** both hold:
1. its `workdir:` header line names `<worktree>` (compare with `realpath`: macOS `/tmp` is `/private/tmp`);
2. it has a line that is exactly `codex`, and the text after the last such line is a review: not empty, and not starting `Review was interrupted`.

```bash
f="<output-file>"
wd=$(sed -n 's/^workdir: //p' "$f" | head -1)
[ -n "$wd" ] && [ "$(realpath "$wd")" = "$(realpath "<worktree>")" ] || echo "dead: wrong or missing workdir"
review=$(awk '/^codex$/{n=NR} {l[NR]=$0} END{if(n) for(i=n+1;i<=NR;i++) print l[i]}' "$f")
[ -n "$(printf '%s' "$review" | tr -d '[:space:]')" ] || echo "dead: no review after the last codex line"
case "$review" in "Review was interrupted"*) echo "dead: interrupted";; esac
```

Prints nothing for a live run. A dead run is not always silent about it, and it exits 1 on the measured failures (no `--base`; a model the account rejects), but never trust the exit code alone: older releases exit 0 on the same failures.

## agy

```bash
cd "<worktree>" && agy -p "Perform a read-only PR review of this branch against <base> (run git diff <base>...HEAD and read touched files in full). Do NOT edit any files or run mutating commands. Apply the review rubric in <rubric>; intent sources: <intent>. Flag bugs, regressions, edge cases, architectural/test smells, and missing coverage with file:line references and severity. Begin your answer with one line: 'Files reviewed: ' then every file in that diff you read, comma-separated, as repo-relative paths exactly as git diff --name-only prints them, with no links or formatting. Before the verdict, give the rubric's Intent conformance and Questions blocks. End with a line 'Verdict: PASS' or 'Verdict: FAIL'." \
  --model gemini-4-neon-high --effort high --mode plan --sandbox --dangerously-skip-permissions \
  > "<output-file>" 2>&1
```

- **`agy` headless traps:** the CLI model slug is `gemini-4-neon-high` (check `agy models` if changed); `--dangerously-skip-permissions` is required in `-p` mode or `agy` soft-denies shell commands (`jetski: no output produced`) and **exits 0**; do not combine `--disable-slash-commands` with `--mode plan`.
- `agy -p` prints only its final answer, not its tool calls, so the `Files reviewed:` line is the only evidence of which checkout it read.

**Live when** both hold:
1. the first line starting `Files reviewed:` names at least one file in `git diff --name-only <base>...HEAD`, as that path or as a path or link ending in `/<that path>`;
2. a line starting `Verdict: PASS` or `Verdict: FAIL` (markdown emphasis allowed) is present.

```bash
f="<output-file>"
grep -q -E '^[*_]*Verdict:[*_ ]*(PASS|FAIL)' "$f" || echo "dead: no verdict line"
listed=$(sed -n 's/^[*_]*Files reviewed:[*_]*//p' "$f" | head -1)
git -C "<worktree>" diff --name-only "<base>...HEAD" | awk -v l="$listed" '
  BEGIN { gsub(/\[[^]]*\]\(/, "", l); gsub(/[()`*]/, "", l); n = split(l, a, ",")
          for (i = 1; i <= n; i++) { sub(/#.*/, "", a[i]); gsub(/^ +| +$/, "", a[i]) } }
  { for (i = 1; i <= n; i++) if (a[i] == $0 || substr(a[i], length(a[i]) - length($0)) == "/" $0) { hit = 1; exit } }
  END { if (!hit) print "dead: Files reviewed names no file in the diff" }'
```

Prints nothing for a live run.

## Why a run died

Liveness is decided by the positive evidence above, never by finding an error string: a live review can quote any error message, at the start of a line, from the diff it read. Once a run is dead, these name the cause:

| transcript shows | cause |
|---|---|
| `Error: Specify --uncommitted, --base, --commit…` | codex launched without `--base` |
| `ERROR: The '<model>' model is not supported…`, or a `"status":4xx` body | codex's model was rejected. Pin `-m <model>` **before** `review`, choosing one `~/.codex/config.toml` shows this install accepts (`[tui.model_availability_nux]`, `[notice.model_migrations]`) |
| `Error: invalid model selection` | agy's model slug changed; check `agy models` |
| `jetski: no output produced` | agy soft-denied its shell: `--dangerously-skip-permissions` is missing |
| `authentication required`, `Failed to start:` | the CLI needs a login or failed to start |

Never assert a model name is invalid; the CLI version is the moving part.
