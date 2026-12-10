> **Archived 2026-12-09** — history, not current. Current: [`skills/consult-peers/SKILL.md`](../../../../skills/consult-peers/SKILL.md)

# Consult peers

Updated: 2026-12-07
Up: none

## §0.1 Where we are
*updated 2026-12-07*

- **Step:** archived, 2026-12-09
- **Next action:** none. S1 merged in PR #72; its deferred review items are issue #73.
- **Waiting on:** nothing
- **Slices still needing a design:** none
- **Views:** none (tracking and publish are off by default)

## §0.2 Card
*updated 2026-12-07*

```
PLAN  consult-peers                   feature · size M (ok)
─────────────────────────────────────────────────────────────────────────────
Route      plan-implementation
Due        2026-12-07
Repos      devkit                               (from: request)
Exists     no consult skill; review peers are one-shot (codex review
           takes no prompt); no claude peer; all three CLIs resume headless

Docs       docs/plans/consult-peers/   (detected: existing plans sit flat
           under docs/plans/) · alt: docs/plans/features/consult-peers/
Tracking   none
Publish    plan folder only
Review     deep: peer launch, session resume, host-relative peer set
           · standard: rest · light: copy, install wiring
           security floor on every tier
Walk       deep units
Estimates  off

Ends when  design (+ walkthrough) written → PRD delta → views updated
```

## §0.3 Roadmap
*updated 2026-12-07*

```mermaid
flowchart TD
  subgraph now["Now · due 2026-12-07"]
    S1["S1 consult-peers"]
  end
```

One slice, S1, in the Now bucket, due 2026-12-07.

| Slice | Bucket | Stories | Blocked by | Status | Tracker | Published |
|---|---|---|---|---|---|---|
| S1 consult-peers | Now | US-1–US-7 | — | done | | |

## §0.4 Frozen scope
*updated 2026-12-07*

| ID | Not before | Why |
|---|---|---|

## §0.5 Decisions
*updated 2026-12-07*

| ID | Decision | Argued in | Date |
|---|---|---|---|
| D-1 | Card values as in §0.2: feature, devkit only, due 2026-12-07, docs `docs/plans/consult-peers/`, tracking none, publish plan folder only | §0.2, R-1, R-2 | 2026-12-07 |
| D-2 | One slice, size M, route `plan-implementation`: the work is skill prose and the tests that pin it | R-1 | 2026-12-07 |
| D-3 | The peer set is always the other two of claude, codex and agy, whichever is the host | R-1 | 2026-12-07 |
| D-4 | `pr-review` resuming live peers on re-review rounds is a conditional unit of S1: built only if a live consult-peers run (launch, then resume, over the CLI) works. First reviews stay fresh | R-2 | 2026-12-07 |
| D-5 | Problem and why now as in `prd.md` §1.1 | R-3 | 2026-12-07 |
| D-6 | Actors and US-1–US-6 as in `prd.md` §1.2–§1.3 | R-3 | 2026-12-07 |
| D-7 | Outcome criteria as in `prd.md` §1.4 | R-3 | 2026-12-07 |
| D-8 | Scope as in `prd.md` §1.5 | R-3 | 2026-12-07 |
| D-9 | New scope bullet (US-7): planning and grilling never assume the user has seen a concept, file, rule or decision; one line of background where it is first named, kept concise | R-3 | 2026-12-07 |
| D-10 | Peer and host session ids in `<plan>/sessions.local.json` (JSON, never committed, updated live); with no plan folder `.git/devkit/consult-peers.json`; a pruned session → fresh peer briefed from README and transcript | R-4, R-6 | 2026-12-07 |
| D-11 | Which peers a consult uses is configurable per developer and per project, not fixed by D-3; D-3 becomes the built-in default. Mechanism: Q-15 | R-6 | 2026-12-07 |
| D-12 | Built-in consult launch and resume lines live in `skills/consult-peers/PEERS.md` | R-6 | 2026-12-07 |
| D-13 | `pr-review`'s PEERS.md gains a usable `## claude` peer (`claude -p --permission-mode plan`, agy's checks); not used on every run: which peers run stays configurable per developer and per project through `review-peers` | R-6 | 2026-12-07 |
| D-14 | Peers are read-only in the checkout; the first prompt starts `[peer]-<topic>`; the prompt carries the user's own words: verbatim quotes relevant to the question, each with a line of context, plus the transcript path; peers flag a different reading of the user's intent as a question for the user; follow-ups send only the new question and changed files; "consulting" until all are back; four-part answer | R-6 | 2026-12-07 |
| D-15 | Re-reviews resume the previous round's peers, ids in `.git/devkit/review-sessions/<pr>.json`, which doubles as the review's audit trail; first reviews fresh; codex fresh if review mode exposes no id (built only if the live run passes, D-4) | R-6 | 2026-12-07 |
| D-16 | A new machine-only `consult-peers` config section, resolved like `review-peers` (user file or the repo's `.devkit/workflow.local.md`, never the committed project file); without it, the built-in default in `skills/consult-peers/PEERS.md`. Revises D-8: the resolver's section list changes, nothing else becomes code | R-7 | 2026-12-07 |
| D-17 | Session files move to `$(git rev-parse --git-common-dir)/devkit/` (`consult-peers/<host>/sessions.json`, `review-sessions/<pr>.json`): an ignored file in the plan folder dies with the worktree after merge, and `.git/devkit` in a linked worktree is per-worktree. Revises D-10's location; assumed, reported to the user | design walk | 2026-12-07 |
| D-18 | Each host chat gets its own peers: the session directory is keyed by `<host>` (the host CLI and its own session id), not by topic, so two chats on one plan never share a peer; `<topic>` only names the peers | user, U1.7 report | 2026-12-07 |
| D-19 | agy stays a default consult peer; peers are not required to be read-only at the tool | user, U1.7 report | 2026-12-07 |
| D-20 | The claude peer, for reviews and consults, runs `--permission-mode dontAsk` with a read-only allowlist, `--setting-sources ""` and `--strict-mcp-config`, not `--permission-mode plan`: measured, plan mode only made the model decline and wrote a plan file under `~/.claude/plans`, while `dontAsk` refuses at the tool every tool the allowlist doesn't name (design, *claude read-only flags*). Revises D-13's flag; the rest of D-13 stands | design walk, PR #72 review | 2026-12-07 |
| D-21 | The status line updates as each peer comes back, in the same format: `⏳ *Consulting codex ✓ · agy …*`, `✓` answered, `✗` dead; still no part of any answer until every peer is back. Revises D-14's "consulting until all are back" | user, Q-19 | 2026-12-07 |
| D-22 | Under its own harness a CLI is a consult peer only when a `consult-peers` section names it and says to run it anyway; naming it alone is not enough, so a host-agnostic list never consults the host itself | user, Q-20 | 2026-12-07 |
| D-23 | A codex peer is found by the id in `sessions.json` (`codex resume <id>`), since `codex exec` sessions carry no name; US-5's "by its `[peer]-` name" holds for claude and agy | user, Q-21 | 2026-12-07 |

## §0.6 Open questions
*updated 2026-12-07*

| ID | Question | Asked in | Status |
|---|---|---|---|
| Q-5 | Problem and why now | R-3 | → D-5 |
| Q-6 | Who and user stories | R-3 | → D-6 |
| Q-7 | Outcome | R-3 | → D-7 |
| Q-8 | Scope | R-3 | → D-8, D-9 |
| Q-9 | Peer session ids: `sessions.local.json` in the plan folder (JSON, never committed, updated live, holds host and peer ids); a pruned session falls back to a fresh peer briefed from README and transcript; with no plan folder, a per-repo file under `.git/` | R-4 | → D-10 |
| Q-10 | Does consult-peers read `review-peers`? Recommended: no; D-3 fixes the set, consults have no tiers and need their own launch lines | R-6 | → D-11, Q-15 |
| Q-11 | Consult launch lines in `skills/consult-peers/PEERS.md`, so consult-peers installs without pr-review | R-6 | → D-12 |
| Q-12 | A `## claude` review peer in pr-review's PEERS.md (`claude -p --permission-mode plan`, agy's checks), order codex, agy, claude; same in the machine config, with the user's yes | R-6 | → D-13 |
| Q-13 | Peers read-only in the checkout; `[peer]-<topic>` first prompt; paths not pastes; "consulting" until all back; four-part consolidated answer | R-6 | → D-14 |
| Q-14 | pr-review re-review resumes the previous round's peers, ids in `.git/devkit/review-sessions/<pr>.json`; codex stays fresh if review mode exposes no id | R-6 | → D-15 |
| Q-15 | Consult-peer config: a new machine-only `consult-peers` section (resolver change in `bin/devkit-config.mjs`, tests, docs) or reuse `review-peers` | R-7 | → D-16 |
| Q-16 | Session file location: the plan folder (dies with the worktree) or the git common dir (shared, survives) | design walk | → D-17 (assumed) |
| Q-17 | agy, live run: "Should it stay hidden under `.git/` (survives worktree removal), or remain visible beside the plan?" (blocker: false; options: git common dir, plan folder; assumed: git common dir, D-17) | U1.7 live run | "I did not ask for anything like that, you are the only one who interacted with these consultants" → D-17 stands |
| Q-18 | Should agy stay a default consult peer, read-only by its plan mode only (codex: exclude it or require enforced read-only)? (blocker: false; options: keep, exclude by default; assumed: keep, as pr-review runs it) | U1.7 live run | "Yes of course - we never had a requirement of peers being hard-coded to be read-only" → D-19 |
| Q-19 | claude, live run: "Do you want only the single ⏳ line, or should it update as each peer comes back (e.g. `codex ✓ · agy …`)?" (blocker: false; options: one line, per-peer updates; assumed: one line) | U1.7 live run | "I think it should update, same format, concise and simple." → D-21 |
| Q-20 | On a Claude-only machine, does naming `claude` in a `consult-peers` section run it as a peer under Claude Code, or must the section also say to run the host's own CLI anyway? (blocker: false; options: explicit "run anyway" required, so a host-agnostic list never consults the host itself / naming is enough; assumed: explicit "run anyway") | pr-review, PR #72 | "good" → D-22 |
| Q-21 | US-5 says each peer is found in its own app by its `[peer]-` name, but `codex exec` sessions carry no name, so a codex peer is found only by the id in `sessions.json` (`codex resume <id>`). Accept that for codex and record it as a decision? (blocker: false; options: accept, record as D-n / add a workaround; assumed: accept) | pr-review, PR #72 | "good" → D-23 |

## §0.7 Deferred on purpose
*updated 2026-12-07*

| ID | Topic | Why parked | Unblocks when |
|---|---|---|---|

## §0.8 Documents
*updated 2026-12-07*

- `prd.md` — §1, user stories US-n
- `slices/S1-consult-peers/slice.md` — what to build · `design.md` — §3.1 · `walkthrough.md` — §4.1
- `transcript.md` — every round, verbatim
- `links.local.md` — view links by key, never committed (`share/planner/plan-folder.md` *Link library*)
- `*.map.md` — context maps of committed code, never committed; regenerated on resume through the opening's §4
