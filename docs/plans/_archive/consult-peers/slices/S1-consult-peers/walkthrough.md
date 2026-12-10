> **Archived 2026-12-09** — history, not current. Current: [`skills/consult-peers/SKILL.md`](../../../../../../skills/consult-peers/SKILL.md)

# S1 consult-peers — Walkthrough

Updated: 2026-12-07
Up: [`design.md`](design.md)

Pseudocode for the deep units (card *Walk*: deep units). Every CLI line here was run this session; transcript R-2 onward has the probes.

## §4.1.1 U1.1 — `consult-peers` config section
*updated 2026-12-07*

```
SECTIONS     += 'consult-peers'
MACHINE_ONLY += 'consult-peers'          # a branch can't pick who reads the user's words
resolve('consult-peers'):
  local file (this repo, plainly the user's) → user file → "# source: default"
  committed project file → skipped with the machine-only warning, as review-peers is
```

Test first: the three layers, the project-file skip, `none`.

## §4.1.2 U1.3 — claude as a review peer
*updated 2026-12-07*

```
PEERS.md order: codex, agy, claude; skip the host's own CLI (claude under Claude Code)
## claude
  cd "<worktree>" && claude -p "<agy's review prompt>" <claude read-only flags, design §3.1.4> \
     > "<output-file>" 2>&1; printf '\ndevkit-exit: %s\n' "$?" >> "<output-file>"
  live when: devkit-exit 0 · first `Reviewed HEAD:` is <head> · a Verdict line   (agy's three checks)
```

Checked: with the read-only flags, `git rev-parse` runs and the Write tool and `touch` are denied by the tool. A `review-peers` section that lists only codex and agy never runs claude; this unit makes claude available, it doesn't turn it on for anyone whose config leaves it out (D-13).

## §4.1.3 U1.4 — one consult
*updated 2026-12-07*

```
consult(question):
  cfg = devkit-config consult-peers
  if cfg == none → tell the user consulting is off; stop
  peers = cfg's list, or built-in: each of claude, codex, agy on PATH, minus the host's own
  if peers is empty → say so (e.g. "only Claude is installed and it is the host"); stop
  say "consulting"; re-post it as each peer comes back, marked ✓ or ✗ (D-21) — no answer until every peer is back

  dir   = $(git rev-parse --git-common-dir)/devkit/consult-peers/<host>/    # one per host chat (D-18); every worktree, survives removal
  store = dir/sessions.json
  prompt file = dir/<n>-prompt.md, written with the file tools:
     first turn:  "[peer]-<topic>" · role: read-only peer consultant, never edit, never consult peers
                  · the question · "The user's own words": verbatim quotes relevant to it, each with
                    one line of context, and the transcript's path · plan files as paths
                  · "if you read the user's intent differently, raise it as a question for the user"
     later turn:  the new question · new quotes · files changed since the last turn

  for each peer, in the background:
     session = store[peer].session
     run resume line if session else first-turn line (PEERS.md), output → dir/<n>-<peer>.out
  wait for all
  for each: live? (exit 0, parseable, answer non-empty, agy status SUCCESS)
     dead resume → once: fresh first turn, briefed from README + transcript; record the new id
     dead fresh  → report it, consult on with the rest
  update store: session ids, last_used, turns
  answer the user once: agree · disagree · unique points (by peer) · questions for the user
```

The host's own id goes in `host.session` when its harness exposes one (Claude Code: `CLAUDE_CODE_SESSION_ID`).

## §4.1.4 U1.8 — re-review resume (only if U1.7 passes)
*updated 2026-12-07*

```
pr-review, first review: launch as today; record each peer's session id in
   <common>/devkit/review-sessions/<pr>.json under {round: 1, head, peers}
pr-review, re-review: for each previous peer with an id → resume it with the re-review brief
   (previous.md, delta.diff, pushbacks) instead of a fresh launch; same liveness checks
   dead resume → fresh launch, as today
```

Ids per peer: claude, the `--session-id` we choose; agy, `conversation_id` from `--output-format json`; codex, unresolved: `codex review` prints no id, while `codex exec review --json` prints a `thread_id` but changes the transcript the liveness check reads. Settled in the build by running both; if neither works, codex stays fresh on re-reviews (D-15).

## §4.1.5 Questions this walk exposed
*updated 2026-12-07*

Q-16 (where the session file lives, so it outlives the worktree) → D-17, taken as the reversible option and reported to the user. Settled by running the CLIs, not by asking: claude's isolation (§3.1.4, done); codex's review-mode session id (§4.1.4, in the build). U1.7 also runs a claude peer, named in a `consult-peers` section for the run, since a Claude host never picks claude by default.
