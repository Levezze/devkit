# Built-in review peers

`pr-review` follows this file when `~/.config/devkit/bin/devkit-config review-peers` prints `# source: default`. A configured `review-peers` section replaces the whole file.

## Peers and tiers

- **Peers per tier:** light 0, standard 1, deep 2.
- **Peers in fallback order:** `codex`, then `agy`, then `claude`. A peer is available when its CLI is on PATH and it is not the harness running this review: skip `codex` under Codex, `agy` under Antigravity and `claude` under Claude Code.
- Launch each peer in the background: `Bash(run_in_background: true)` in Claude Code, or your harness's background shell. With neither, run it in the foreground. Invoke the raw CLIs, not slash commands.

A configured `review-peers` section that lists only some of these never runs the others: `claude` is here so a review can use it, not so every review does.

To run both peers on a standard review, put a `## review-peers` section in `~/.config/devkit/workflow.md` that says `Peers per tier: light 0, standard 2, deep 2.` and lists the two peers below.

## Placeholders

`pr-review` fills these into each launch line and liveness check before running it. A configured `review-peers` section uses the same names.

The checkout path is a directory name and can hold shell syntax, so it is never pasted into a line. Each launch line and each liveness check runs as one call, after this preamble:

```bash
L() { cat "<run>/pr/$1"; }; WT=$(L WT); BASE_OID=$(L BASE_OID); HEAD_OID=$(L HEAD_OID);
```

| placeholder | becomes |
|---|---|
| `<worktree>` | `$WT` — absolute path of the checkout under review (the PR's head branch) |
| `<base>` | `$BASE_OID` — the PR's base commit, from step 0 |
| `<head>` | `$HEAD_OID` — `headRefOid` of the PR, the commit under review |
| `<output-file>` | `<run>/<peer>.md` in the review's run directory |
| `<rubric>` | `<run>/rubric.md`, the copy of the adversarial-reviewer rubric |
| `<intent>` | the intent-source paths plus `<run>/rules.md`, comma-separated; all in `<run>`, named by `pr-review` |
| `<snapshot>` | `<run>/<peer>-head`: a directory for a detached checkout of `<head>`, which a launch line may create and its liveness check removes |
| `<files>` | `<run>/head/index`: one line per touched regular file, its copy at `<head>`, a tab, and its path. A touched path comes from the PR, so a peer reads these copies and never puts a path in a command |
| `<session>` | a peer's session id: for claude's first review a fresh lowercase UUID (`uuidgen \| tr A-F a-f`), on a resume the previous round's id. Letters, digits and `-` only (see **Review sessions**) |
| `<name>` | `[review]-` and the basename of `<run>`: agy's prompt starts with it, so its conversation can be found |

Every placeholder sits inside double quotes, so each expands once, as data. A configured line that puts one anywhere else: stop and show it to the user.

`<run>` is the review's private run directory under `/tmp` (pr-review step 0). Every peer's sandbox can read `/tmp`, so every path a peer needs lives there.

Every launch line ends by appending `devkit-exit: <status>` to its output file, on a line of its own even when the CLI's output lacks a final newline. A run counts only when that is the file's last line and the status is 0, and it must pass its own checks too: a nonzero exit always means dead, but exit 0 alone proves nothing.

## codex

codex reviews a checkout, not a commit, so it gets its own: a detached worktree of `<head>` at `<snapshot>`. A branch switch in `<worktree>` while it works can't change what it reads.

```bash
S="<snapshot>"; rm -f "<output-file>.live"; nofilter() ( set -o pipefail; export LC_ALL=C; git -C "$1" config --get-regexp '^filter\.(unset|unspecified)\.[^.]+$' > /dev/null 2>&1; [ $? = 1 ] && E=$(git -C "$1" hash-object -t tree /dev/null) && git -C "$1" ls-tree -r -z --name-only "$2" | GIT_ATTR_NOSYSTEM=1 git -c core.attributesFile=/dev/null --attr-source="$E" -C "$1" check-attr -z --stdin filter | tr '\n\0' '\001\n' | awk 'NR % 3 == 0 && $0 != "unspecified" && $0 != "unset" { bad = 1 } END { exit bad || NR % 3 }' )
B="<base>"; P=$(L PREV_HEAD 2> /dev/null); case $P in ''|*[!0-9a-f]*) ;; *) [ -n "$(git -C "<worktree>" rev-list --first-parent --merges "$P..<head>" 2>&1)" ] || B=$P ;; esac
{ E=$(git -C "<worktree>" hash-object -t tree /dev/null) && \
  { nofilter "<worktree>" "<head>" || { echo "refused: info/attributes can select a filter"; false; }; } && \
  GIT_ATTR_NOSYSTEM=1 git -c core.hooksPath=/dev/null -c core.attributesFile=/dev/null --attr-source="$E" -C "<worktree>" worktree add -q --detach "$S" "<head>" && cd "$S" && codex -C "$S" \
  -c developer_instructions="Review per the rubric in <rubric>. Intent sources: <intent>. Touched files: <files>. Write no files." \
  review --base "$B"; } > "<output-file>" 2>&1; printf '\ndevkit-exit: %s\n' "$?" >> "<output-file>"
```

- **The snapshot is the review's checkout.** `cd` and `-C` both point at it: codex otherwise resolves `process.cwd()` to the ROOT repo, not the worktree you're logically in. Making it runs no hook: `core.hooksPath=/dev/null` stops a `post-checkout` hook, which a worktree-relative hooks path would take from the PR head itself. It runs no checkout filter either: a `smudge` or `process` filter is named by `.gitattributes`, which comes from the PR head, so `--attr-source` points attribute lookup at the empty tree and `core.attributesFile=/dev/null` drops the user's global file. `GIT_ATTR_NOSYSTEM=1` drops the system file. The one source left is `$GIT_DIR/info/attributes`, which every worktree of the repository shares and no flag turns off, so the launch line asks git itself: `nofilter` runs `git check-attr filter` over every path in `<head>`'s tree, under the same attribute sources the snapshot is made with, and refuses to make the snapshot when any path's `filter` is anything but `unspecified` or `unset`, whether set directly or through an `[attr]` macro. git's own parser decides, so a comment, a quoted pattern or a path that only contains the word doesn't count, and a carriage return inside a line splits it as git splits it. A lookup that fails refuses too. Those two words are also legal driver names: `filter=unset` selects a driver called `unset`, and git prints the same word for it as for `-filter`. So `nofilter` first asks git's configuration, in every scope git reads for the checkout it is given (`<worktree>` at launch, the snapshot at the liveness check), and refuses when it defines a key of a driver named `unset` or `unspecified` (`filter.unset.<key>`, `filter.unspecified.<key>`). No path then selects a filter driver, so every file is written as its raw blob. The one case the launch can't see is a configuration git reads for the snapshot's own git directory and not for `<worktree>`, such as a conditional include keyed on the git directory: that is your own setup, not something a PR controls, and the liveness check, which asks from the snapshot, sees it only after the driver has run: it marks that run dead, it can't stop the driver. The liveness check reads the status the same way. Before that it checks the snapshot's index against `<head>` with `git diff-index --cached`, which compares blobs and runs no filter, since a path staged there but absent from `<head>` would escape the attribute check. Then it asks the attributes and the configuration again, since both can change while codex works. `nofilter` parses git's output with `LC_ALL=C`, since a path is bytes, not text in the caller's locale. The worktree add is registered in the repository's git metadata; the liveness check below removes it through the snapshot's own git directory, on a dead run too and even when `<worktree>` is gone, and reports a failed removal on stderr only. A review stopped before its check leaves it behind, and `git worktree prune` clears it once `/tmp` is cleaned.
- **`-C/--cd` and `-m/--model` are GLOBAL flags — they go before `review`.** `codex review -C <dir>` is invalid. `review`'s own flags are only `--base`, `--commit`, `--uncommitted`, `--title`, `--enable`, `--disable`, `-c`.
- **`--base` is mandatory; there is no auto-diff.** Pass `<base>`, the base commit's SHA: codex accepts a SHA there, and a local branch of the same name is routinely stale or absent. On a re-review the line passes the range's start instead, which `pr-review` step 4 left in `<run>/pr/PREV_HEAD` and the preamble's `L` reads, so codex's own range is the delta and not the whole PR. It keeps `<base>` when the range holds a merge: codex's diff from the range's start would carry the merged side's changes, and the rubric's re-review paragraph already points it at `<run>/delta.diff`.
- **`--background` is not a flag.** Background it with `Bash(run_in_background: true)` and redirect.
- **The rubric goes in `-c developer_instructions=`, placed before `review`.** `codex review --base` refuses a prompt (`the argument '--base <BRANCH>' cannot be used with '[PROMPT]'`, exit 2). The flag replaces any `developer_instructions` in the user's `~/.codex/config.toml` for this run only.
- **Review mode keeps its own output format:** a summary paragraph, then `[P1]`/`[P2]` comments. It emits no Intent conformance, Questions or `Verdict:` block, so the launch line doesn't ask for them; `pr-review`'s own audit fills those blocks.

**Live when** all hold:
1. the last line is `devkit-exit: 0`;
2. the snapshot still holds `<head>`, and `git status` succeeds there and shows nothing changed, untracked files included whatever the repository's `status.showUntrackedFiles` says;
3. its `workdir:` header line names `<snapshot>` (compare with `realpath`: macOS `/tmp` is `/private/tmp`);
4. it has a line that is exactly `codex`, and the final message after the last such line, leading blank lines dropped, is not empty and doesn't start `Review was interrupted`.

The check removes the snapshot, so it records its result in `<output-file>.live` first, and only runs the checks when no record exists. The record's first line is `transcript <digest>`, the transcript's `git hash-object`, run with `GIT_DIR=/dev/null` so the digest is SHA-1 whatever repository the check runs in. A resumed review that runs the check again reads the record instead of judging a snapshot that is gone, but only while the transcript still has that digest: a transcript truncated or replaced since its check is a dead run. The launch line deletes the record, so a relaunch is judged afresh.

```bash
f="<output-file>"; S="<snapshot>"; nofilter() ( set -o pipefail; export LC_ALL=C; git -C "$1" config --get-regexp '^filter\.(unset|unspecified)\.[^.]+$' > /dev/null 2>&1; [ $? = 1 ] && E=$(git -C "$1" hash-object -t tree /dev/null) && git -C "$1" ls-tree -r -z --name-only "$2" | GIT_ATTR_NOSYSTEM=1 git -c core.attributesFile=/dev/null --attr-source="$E" -C "$1" check-attr -z --stdin filter | tr '\n\0' '\001\n' | awk 'NR % 3 == 0 && $0 != "unspecified" && $0 != "unset" { bad = 1 } END { exit bad || NR % 3 }' )
D=$(GIT_DIR=/dev/null git hash-object --no-filters --stdin < "$f" 2>/dev/null)
if [ ! -f "$f.live" ]; then {
  printf 'transcript %s\n' "$D"
  [ "$(tail -n 1 "$f")" = "devkit-exit: 0" ] || echo "dead: $(tail -n 1 "$f")"
  if [ "$(git -C "$S" rev-parse HEAD 2>/dev/null)" != "<head>" ]; then echo "dead: the snapshot is not at <head>"
  elif ! git -C "$S" diff-index --cached --quiet "<head>" --; then echo "dead: cannot read the snapshot's status: its index differs from <head>, or can't be read"
  elif ! nofilter "$S" "<head>"; then echo "dead: cannot read the snapshot's status: info/attributes can select a filter, a filter driver is named unset or unspecified, or git's attribute lookup failed"
  elif ! E=$(git -C "$S" hash-object -t tree /dev/null) || ! st=$(GIT_ATTR_NOSYSTEM=1 git -c core.attributesFile=/dev/null --attr-source="$E" -C "$S" status --porcelain --untracked-files=all 2>/dev/null); then echo "dead: cannot read the snapshot's status"
  elif [ -n "$st" ]; then echo "dead: the snapshot was changed"; fi
  wd=$(sed -n 's/^workdir: //p' "$f" | head -1)
  [ -n "$wd" ] && [ -d "$S" ] && [ "$(realpath "$wd")" = "$(realpath "$S")" ] || echo "dead: wrong or missing workdir"
  review=$(awk '/^codex$/{n=NR} {l[NR]=$0} END{if(n) for(i=n+1;i<NR;i++) print l[i]}' "$f" | sed '/[^[:space:]]/,$!d')
  [ -n "$review" ] || echo "dead: no final message after the last codex line"
  case "$review" in "Review was interrupted"*) echo "dead: interrupted";; esac
} > "$f.live.tmp" && mv "$f.live.tmp" "$f.live"; fi
if [ -n "$D" ] && [ "$(head -n 1 "$f.live" 2>/dev/null)" = "transcript $D" ]; then sed 1d "$f.live"
else echo "dead: no liveness record for this transcript"; fi
C=$(git -C "$S" rev-parse --path-format=absolute --git-common-dir 2>/dev/null)
[ ! -d "$S" ] || { [ -n "$C" ] && git --git-dir="$C" worktree remove --force "$S" > /dev/null 2>&1; } || echo "note: could not remove the snapshot $S" >&2
```

Prints nothing for a live run, and leaves `<output-file>.live` holding only its `transcript` line. Older codex releases exit 0 on the measured failures (no `--base`; a model the account rejects), which is why the exit line alone never counts a run.

## agy

```bash
cd "<worktree>" && agy -p "<name> Perform a read-only PR review of this branch against <base> (run git diff <base>...<head>, then read each touched file in full from its copy: every line of <files> is a copy, a tab, and the path it came from. Never open a touched path on disk, since a symlink there can point anywhere, and never put one in a command, since its name can hold shell syntax; review a path with no copy from the diff). Do NOT edit any files or run mutating commands. Apply the review rubric in <rubric>; intent sources: <intent>. Flag bugs, regressions, edge cases, architectural/test smells, and missing coverage with file:line references and severity. Begin your answer with one line: 'Reviewed HEAD: ' then the output of git rev-parse HEAD. Before the verdict, give the rubric's Intent conformance and Questions blocks. End with a line 'Verdict: PASS' or 'Verdict: FAIL', optionally followed by ' — ' and the basis." \
  --model gemini-4-neon-high --effort high --mode plan --sandbox --dangerously-skip-permissions \
  > "<output-file>" 2>&1; printf '\ndevkit-exit: %s\n' "$?" >> "<output-file>"
```

- **`agy` headless traps:** the CLI model slug is `gemini-4-neon-high` (check `agy models` if changed); `--dangerously-skip-permissions` is required in `-p` mode or `agy` soft-denies shell commands (`jetski: no output produced`) and **exits 0**; do not combine `--disable-slash-commands` with `--mode plan`.
- `agy -p` prints only its final answer, not its tool calls, so the `Reviewed HEAD:` line is the only evidence of which checkout it read.

**Live when** all hold:
1. the last line is `devkit-exit: 0`;
2. the first `Reviewed HEAD:` line names `<head>`;
3. it has a verdict line: `Verdict: PASS` or `Verdict: FAIL`, markdown emphasis or a heading allowed, then nothing or a ` — <basis>` (or ` - <basis>`) tail. The rubric's unfilled `PASS | FAIL` template does not count.

```bash
f="<output-file>"
[ "$(tail -n 1 "$f")" = "devkit-exit: 0" ] || echo "dead: $(tail -n 1 "$f")"
[ "$(sed -n 's/^[#*_ ]*Reviewed HEAD[*_]*:[*_ `]*\([0-9a-f]*\).*/\1/p' "$f" | head -1)" = "<head>" ] || echo "dead: Reviewed HEAD is not <head>"
grep -q -E '^[#*_ ]*Verdict[*_]*:[*_ `]*(PASS|FAIL)[*_ `.]*( +(—|-) .*)?$' "$f" || echo "dead: no verdict line"
```

Prints nothing for a live run.

**Resume** (a re-review, **Review sessions**), checked the same way:

```bash
cd "<worktree>" && agy -p "Re-review of the same PR, now at <head>. Apply the paragraph at the top of <rubric>, which is new this round: re-check your own earlier findings first, then review what changed. As before, read each touched file only from its copy (every line of <files> is a copy, a tab, and the path it came from), never put a touched path in a command, do NOT edit any files or run mutating commands, and apply the rest of <rubric>; intent sources: <intent>. Begin your answer with one line: 'Reviewed HEAD: ' then the output of git rev-parse HEAD. Before the verdict, give the rubric's Intent conformance and Questions blocks. End with a line 'Verdict: PASS' or 'Verdict: FAIL', optionally followed by ' — ' and the basis." \
  --conversation "<session>" --model gemini-4-neon-high --effort high --mode plan --sandbox --dangerously-skip-permissions \
  > "<output-file>" 2>&1; printf '\ndevkit-exit: %s\n' "$?" >> "<output-file>"
```

## claude

A separate, headless Claude Code session. Its flags make it read-only at the tool, not by request: `dontAsk` refuses every tool the allowlist doesn't name, the allowlist names only reading tools and read-only git commands, and Claude Code refuses a git command that writes a file (`git diff --output=…`). `--setting-sources ""` and `--strict-mcp-config` load none of the user's settings, hooks, MCP servers or `CLAUDE.md`, so the peer sees only the prompt; its login still works. `--bare` is not used: it accepts only an API key.

```bash
cd "<worktree>" && claude -p "Perform a read-only PR review of this branch against <base> (run git diff <base>...<head>, then read each touched file in full from its copy: every line of <files> is a copy, a tab, and the path it came from. Never open a touched path on disk, since a symlink there can point anywhere, and never put one in a command, since its name can hold shell syntax; review a path with no copy from the diff). Do NOT edit any files or run mutating commands. Apply the review rubric in <rubric>; intent sources: <intent>. Flag bugs, regressions, edge cases, architectural/test smells, and missing coverage with file:line references and severity. Begin your answer with one line: 'Reviewed HEAD: ' then the output of git rev-parse HEAD. Before the verdict, give the rubric's Intent conformance and Questions blocks. End with a line 'Verdict: PASS' or 'Verdict: FAIL', optionally followed by ' — ' and the basis." \
  --session-id "<session>" --permission-mode dontAsk --allowedTools "Read,Grep,Glob,Bash(git diff:*),Bash(git log:*),Bash(git show:*),Bash(git rev-parse:*)" \
  --setting-sources "" --strict-mcp-config \
  > "<output-file>" 2>&1; printf '\ndevkit-exit: %s\n' "$?" >> "<output-file>"
```

- `claude -p` prints only its final answer, like `agy -p`, so the `Reviewed HEAD:` line is the only evidence of which checkout it read.
- Pin a model with `--model <name>` before `-p`'s flags end, when the account's default isn't the one wanted.

**Live when** the same three checks as agy hold: the last line is `devkit-exit: 0`; the first `Reviewed HEAD:` line names `<head>`; it has a verdict line.

```bash
f="<output-file>"
[ "$(tail -n 1 "$f")" = "devkit-exit: 0" ] || echo "dead: $(tail -n 1 "$f")"
[ "$(sed -n 's/^[#*_ ]*Reviewed HEAD[*_]*:[*_ `]*\([0-9a-f]*\).*/\1/p' "$f" | head -1)" = "<head>" ] || echo "dead: Reviewed HEAD is not <head>"
grep -q -E '^[#*_ ]*Verdict[*_]*:[*_ `]*(PASS|FAIL)[*_ `.]*( +(—|-) .*)?$' "$f" || echo "dead: no verdict line"
```

Prints nothing for a live run.

**Resume** (a re-review, **Review sessions**), checked the same way:

```bash
cd "<worktree>" && claude -p "Re-review of the same PR, now at <head>. Apply the paragraph at the top of <rubric>, which is new this round: re-check your own earlier findings first, then review what changed. As before, read each touched file only from its copy (every line of <files> is a copy, a tab, and the path it came from), never put a touched path in a command, do NOT edit any files or run mutating commands, and apply the rest of <rubric>; intent sources: <intent>. Begin your answer with one line: 'Reviewed HEAD: ' then the output of git rev-parse HEAD. Before the verdict, give the rubric's Intent conformance and Questions blocks. End with a line 'Verdict: PASS' or 'Verdict: FAIL', optionally followed by ' — ' and the basis." \
  --resume "<session>" --permission-mode dontAsk --allowedTools "Read,Grep,Glob,Bash(git diff:*),Bash(git log:*),Bash(git show:*),Bash(git rev-parse:*)" \
  --setting-sources "" --strict-mcp-config \
  > "<output-file>" 2>&1; printf '\ndevkit-exit: %s\n' "$?" >> "<output-file>"
```

## Review sessions

A re-review resumes each peer that reviewed the previous round, so it checks the fixes against its own findings, and the PR keeps one session per peer across its rounds (`pr-review` **Re-reviews**). The ids live in the checkout's git common dir, which every worktree shares, outlives the worktree and git never commits. This prints the directory, making it first:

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
- A resumed peer keeps the `<session>` its resume line named: a resumed conversation keeps the title of its first round, so no lookup by this round's name can find it. The rules below are for a fresh launch only.
- `claude`: the `<session>` its first-review line names, a fresh UUID recorded under `## Tier and peers` before it launches; a fresh launch after a dead resume takes a new one, and the round records that new id.
- `agy`: its prompt starts with `<name>`, and under `--mode plan` agy titles a conversation `/plan ` and the prompt's start (measured), so once its run is live this prints the id, or nothing when no conversation carries the name:

```bash
agy conversations list --sort age --limit 0 | awk -v n="<name>" 'index($0, " /plan " n " ") { id = $1 } END { if (id ~ /^[0-9a-f-]+$/) print id }'
```

- `codex`: review mode prints no session id, so `codex` starts fresh every round.

A configured `review-peers` section that points at this file's `## agy` or `## claude` section for a peer takes that section's resume line too, and these rules for its id. One that gives its own lines for a peer resumes it only when it gives a resume line as well.

## Why a run died

Liveness is decided by the positive evidence above, never by finding an error string: a live review can quote any error message, at the start of a line, from the diff it read. Once a run is dead, these name the cause:

| transcript shows | cause |
|---|---|
| a last line other than `devkit-exit: 0` | the CLI exited nonzero, or was killed before the line was written; any row below names why |
| `Error: Specify --uncommitted, --base, --commit…` | codex launched without `--base` |
| `ERROR: The '<model>' model is not supported…`, or a `"status":4xx` body | codex's model was rejected. Pin `-m <model>` **before** `review`, choosing one `~/.codex/config.toml` shows this install accepts (`[tui.model_availability_nux]`, `[notice.model_migrations]`) |
| `Error: invalid model selection` | agy's model slug changed; check `agy models` |
| `jetski: no output produced` | agy soft-denied its shell: `--dangerously-skip-permissions` is missing |
| on a resume, `No conversation found` | the session is gone (pruned, another machine, logged out). Any dead resume, whatever its cause, gets one fresh launch of the same peer (`pr-review` **Re-reviews**) |
| `authentication required`, `Failed to start:` | the CLI needs a login or failed to start |
| `Not logged in`, `Invalid API key` | claude needs `claude` run once interactively to log in |
| `Reviewed HEAD` missing and a line saying a tool or command was denied | claude's allowlist refused a command it needed; it reviews from the diff and the copies, so the prompt or the allowlist changed |
| `refused: info/attributes can select a filter` | the repository's `info/attributes` (`git rev-parse --git-path info/attributes`) gives a path in the PR head a `filter` attribute, which would run on the PR's files, or git's attribute lookup failed, or git's configuration defines a filter driver named `unset` or `unspecified` (`git config --get-regexp '^filter\.unset\.[^.]+$'`, and the same for `unspecified`), which git's answer can't tell from no filter; codex can't review this repository until none holds. The liveness check reports the same causes as `dead: cannot read the snapshot's status` |
| `fatal: '<snapshot>' already exists`, or `invalid reference` | codex's snapshot couldn't be made: a leftover directory at `<snapshot>`, or `<head>` isn't in the checkout's repository |

Never assert a model name is invalid; the CLI version is the moving part.
