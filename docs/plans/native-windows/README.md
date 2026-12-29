# Native Windows support

Updated: 2026-12-29
Up: none

devkit works on native Windows as it does on macOS, Linux and WSL2, from one repository and with no WSL needed. Today a default Windows clone installs nothing: line ends, symlinks and an unset `HOME` each stop it.

## §0.1 Where we are
*updated 2026-12-29*

- **Step:** build in progress, updated 2026-12-29
- **Next action:** review and merge S1, then design S2 with `/plan:implementation native-windows S2`.
- **Waiting on:** Q-1, before S5 only
- **Slices still needing a design:** S2, S3, S4, S5, S6, S7
- **Views:** none

## §0.2 Card
*updated 2026-12-29*

```
PLAN  native-windows                      feature · size L (ok)
─────────────────────────────────────────────────────────────────────────────
Route      plan-feature
Due        none
Repos      devkit                                 (from: request)
Exists     no Windows handling and no CI; WSL2 works as Linux

Docs       docs/plans/native-windows/   (detected: docs/plans/ in this repo)
Tracking   none
Publish    plan folder only
Review     deep: links, private files, deletion · standard: rest · light: docs
           security floor on every tier
Walk       deep units
Estimates  off

Ends when  PRD → slices → roadmap → published per config → views updated
```

## §0.3 Roadmap
*updated 2026-12-29*

```mermaid
flowchart TD
  subgraph now["Now · no date"]
    S1["S1 foundations"] --> S2["S2 CI"]
    S2 --> S3["S3 installer"]
    S3 --> S4["S4 Claude Code: commit, consult"]
  end
  subgraph next["Next"]
    S5["S5 Codex and Antigravity"]
    S6["S6 review, delegate, handoff, merge"]
  end
  subgraph later["Later"]
    S7["S7 bootstrap.ps1"]
  end
  now --> next --> later
```

S1 to S4 run in order and are the first usable release (Milestone A). S5 (Milestone B) and S6 (Milestone C) follow it, and S7 is last.

| Slice | Bucket | Stories | Blocked by | Status | Tracker | Published |
|---|---|---|---|---|---|---|
| S1 foundations | Now | US-1, US-6, US-9 | — | done | | |
| S2 CI | Now | US-9 | S1 | planned | | |
| S3 installer | Now | US-1, US-2, US-3, US-5, US-6 | S2 | planned | | |
| S4 Claude Code: commit and consult | Now | US-4, US-7 | S3 | planned | | |
| S5 Codex and Antigravity | Next | US-7, US-8 | S4, Q-1 | planned | | |
| S6 review, delegate, handoff and merge | Next | US-4, US-7, US-8 | S4 | planned | | |
| S7 bootstrap.ps1 | Later | US-10 | S3 | planned | | |

## §0.4 Frozen scope
*updated 2026-12-29*

| ID | Not before | Why |
|---|---|---|

## §0.5 Decisions
*updated 2026-12-29*

| ID | Decision | Argued in | Date | ADR |
|---|---|---|---|---|
| D-1 | The design and its recommendations are approved, and the agent on the Mac leads: it reviews and merges, and its word counts as the user's for this plan's design, reviews and merges. Deleting the user's files, secrets, permissions and new software still need the user. | R-2, R-3 | 2026-12-29 | |
| D-2 | Windows folders are junctions, whether or not Developer Mode is on. Nothing new is copied. | §1.7 | 2026-12-29 | [`0004`](../../adr/0004-windows-uses-the-same-skills-through-junctions-and-git-bash.md) |
| D-3 | Git Bash is required for the skills' scripts and is found by full path. No devkit command starts WSL, and devkit leaves `PATH` alone. | §1.7 | 2026-12-29 | [`0004`](../../adr/0004-windows-uses-the-same-skills-through-junctions-and-git-bash.md) |
| D-4 | Rollback stays small: git versions devkit, and devkit keeps backups only of the user's files it replaces. | §1.7 | 2026-12-29 | |
| D-5 | CI starts with macOS and Linux required. Windows is checked against a committed list of known failures that may only shrink, and becomes required when it is empty. | §1.10 | 2026-12-29 | |
| D-6 | The first release is Milestone A: install, commit and consult from Claude Code. | §1.5 | 2026-12-29 | |
| D-7 | Moving Codex's skills to `~/.agents/skills`, the MCP location and `autoapproveSettings` are not part of this plan. Each affects every system and is its own change. | §1.5 | 2026-12-29 | |
| D-8 | Claude Code runs shell blocks with its Bash tool. Codex and Antigravity run them through a small launcher that takes a script file, or a file holding the block, and its arguments. | §1.7 | 2026-12-29 | |

## §0.6 Open questions
*updated 2026-12-29*

| ID | Question | Asked in | Status |
|---|---|---|---|
| Q-1 | Git Bash can't start inside the Codex (`mxc`) or Antigravity sandbox (§1.11). Do those agents run devkit's scripts outside the sandbox with approval, do the scripts they need move to Node, or do we test another Codex sandbox mode? | R-3 | open, needed by S5 |

## §0.7 Deferred on purpose
*updated 2026-12-29*

| ID | Topic | Why parked | Unblocks when |
|---|---|---|---|
| P-1 | Cursor subagents on Windows | Cursor may not read a linked subfolder, and one would also bring the Claude-only `low-effort-coder` | someone tests it |
| P-2 | RTK | open Windows bugs return wrong results with a success code | they are fixed |

## §0.8 Documents
*updated 2026-12-29*

- [`prd.md`](prd.md) — §1, user stories US-n
- `slices/S<n>-<name>/slice.md` — what to build · `design.md` — §3.n
- [`transcript.md`](transcript.md) — the rounds
