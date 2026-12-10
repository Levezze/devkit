> **Archived 2026-12-09** — history, not current. Current: [`skills/consult-peers/SKILL.md`](../../../../../../skills/consult-peers/SKILL.md)

# S1 consult-peers — Design

Updated: 2026-12-07
Slice: [`slice.md`](slice.md) · walkthrough: [`walkthrough.md`](walkthrough.md) · PRD: [`../../prd.md`](../../prd.md)

Tier: deep   (U1.1, U1.3, U1.4, U1.8)

## §3.1.1 Goal and stories
*updated 2026-12-07*

A host agent consults the other installed agent CLIs mid-plan or mid-debug, keeps those sessions alive across days by recording their ids in the repository's git common dir, one set per host chat (D-17, D-18), and answers the user once with all peers' views folded together (US-1–US-3, US-5). Which peers run is configurable per developer and per project, for consults (D-16) and for reviews (D-13), and `claude` becomes a usable review peer (US-4). Planning and grilling give a line of background for anything the user hasn't seen (US-7). If the live run passes, `pr-review` resumes its peers on re-review rounds (US-6, D-4, D-15).

Acceptance checks: the live run in U1.7 (US-1–US-3, US-5); resolver tests for the new section (US-4, D-16); `PEERS.md` tests for the claude peer (US-4); a prose test for the background rule (US-7); `npm test` green.

## §3.1.2 Files
*updated 2026-12-07*

- `bin/devkit-config.mjs`: changed. `consult-peers` joins `SECTIONS` and `MACHINE_ONLY`, and the header comment names it (D-16).
- `test/consult-peers-config.test.mjs`: added, with shared fixtures in `test/helpers/devkit-config-fixtures.mjs`. The new section resolves from the user file and from a repo's `.devkit/workflow.local.md`, and is never taken from the committed project file.
- `skills/consult-peers/SKILL.md`: added. When to consult, choosing peers, the session file, building a prompt from the user's own words, launching and resuming, waiting, consolidating, reporting.
- `skills/consult-peers/PEERS.md`: added. The built-in peer rule and, per CLI, the first-turn line, the resume line, where the session id and answer come from, and the liveness check (D-12).
- `skills/consult-peers/agents/openai.yaml`: added, as every skill has.
- `skills/pr-review/PEERS.md`: changed. A `## claude` peer; fallback order codex, agy, claude; the "Why a run died" table gains claude rows (D-13).
- `skills/pr-review/SKILL.md`: changed, only if U1.7 passes. Re-reviews resume the previous round's peers (D-15).
- `test/peers-liveness.test.mjs`: changed. The claude launch line ends with `devkit-exit`, hands over `<files>` and pastes no touched path; its verdict check matches agy's.
- `share/planner/rounds.md`, `skills/grilling/SKILL.md`: changed. The background rule (US-7, D-9) and a pointer to `/consult-peers` before asking the user.
- `test/consult-peers.test.mjs`: added. Pins the background rule in both files, the "consulting" rule, the user's-words block and the prompt-from-file rule.
- `share/workflow-setup.md`, `skills/setup-devkit/SKILL.md`, `README.md`, `workflow.example.md`: changed. Seven section names; how to fill `consult-peers`; `/consult-peers` in the skill table.
- `claude/devkit-workflow.md`: changed. `/consult-peers` joins the *any time* list.
- `src/packages.js`: changed. `skills/consult-peers` needs `bin/devkit-config.mjs` (D-12 keeps it independent of `pr-review`).

## §3.1.3 Types
*updated 2026-12-07*

The session file, `<common>/devkit/consult-peers/<host>/sessions.json`, where `<common>` is `git rev-parse --git-common-dir` (D-10 as revised by D-17). Every worktree of the repo sees the same file, it survives removing the worktree after merge, and it lives under `.git`, so it is never committed and needs no ignore step. `<host>` is the host chat's CLI and session id, so each chat gets its own peers (D-18); `<topic>`, the plan's slug or a short slug the host picks, only names the peers. Each consult's prompt and peer outputs sit beside it as `<n>-prompt.md` and `<n>-<peer>.out`:

```json
{
  "topic": "consult-peers",
  "host": {"tool": "claude", "session": "<id or null>"},
  "peers": [
    {"tool": "codex", "session": "<thread_id>", "name": "[peer]-consult-peers",
     "started": "2026-12-07", "last_used": "2026-12-07", "turns": 2}
  ]
}
```

Re-review sessions, `<common>/devkit/review-sessions/<pr>.json` (D-15, D-17): the same shape with `"pr": <n>` and one entry per review round, `{"round": n, "head": "<sha>", "peers": [...]}`, so the file is the review's audit trail.

The `consult-peers` config section is prose, like `review-peers`: it names the peers and may replace their lines. `none` switches consulting off.

## §3.1.4 Functions and utilities
*updated 2026-12-07*

No new code beyond the two resolver lists. Reused: `devkit-config` section resolution and its layers; `pr-review/PEERS.md`'s `devkit-exit` line and agy's checks, for the claude review peer.

Per CLI, verified by probes this session (transcript R-2 onward):

| CLI | First turn | Session id | Resume | Answer |
|---|---|---|---|---|
| codex | `codex exec --json -s read-only - < <prompt>` | `thread_id` in the `thread.started` JSONL line | `codex exec resume --json -c sandbox_mode='"read-only"' <id> - < <prompt>` (resume has no `-s`) | last `agent_message` item's text |
| claude | `claude -p --session-id <uuid> -n "[peer]-<topic>" <claude read-only flags> --output-format json < <prompt>` | the `<uuid>` we chose | `claude -p --resume <uuid> <claude read-only flags> --output-format json < <prompt>` | `result` |
| agy | `agy -p "[peer]-<topic> Your prompt is in the file <prompt>. …" --mode plan --sandbox --dangerously-skip-permissions --output-format json` | `conversation_id` | the same plus `--conversation <id>` | `response`, with `status` `SUCCESS` |

*claude read-only flags*: `--permission-mode dontAsk --allowedTools Read Grep Glob "Bash(git diff:*)" "Bash(git log:*)" "Bash(git show:*)" "Bash(git rev-parse:*)" --setting-sources "" --strict-mcp-config`. Measured: Write and `touch` are denied by the tool, not just declined by the model (plan mode only made the model decline, and wrote a plan file under `~/.claude/plans`); no MCP servers, hooks or global CLAUDE.md load; OAuth login still works. `--bare` is not used: it accepts only an API key. The same flags make the claude review peer read-only in `pr-review`. `git status` is left out: it can refresh the index and take `index.lock` in the live checkout (PR #72 review).

Resume works from any directory for all three (claude and codex measured from a different cwd), so a session started in one worktree resumes from another.

Naming (US-5): claude takes `-n`; agy titles a conversation by its first prompt (`/plan [peer]-<topic> …` in `agy conversations list`); codex `exec` sessions get no name, so a codex peer is found by its id (`codex resume <id>`).

A prompt is always written to a file with the file tools and read by the CLI from stdin (claude, codex) or opened by agy's own file tool from the path its short prompt names, never pasted into a command or passed as an argument, where `ps` would show it: it holds the user's words verbatim (D-14).

## §3.1.5 Refactors first
*updated 2026-12-07*

None.

## §3.1.6 Reuse vs build
*updated 2026-12-07*

- **T3 `delegate_task` or CBC rooms as the peer channel:** rejected as the default. Both persist, but only inside those tools. CLI resume works in any harness and was proven on all three CLIs. The skill names them as a fallback when a CLI is missing.
- **Reusing `review-peers` for consults:** rejected (D-16): reviews and consults need different commands and may want different peers.

## §3.1.7 Data
*updated 2026-12-07*

No migrations. The session files are created on first consult, under the git common dir, so nothing is committed or ignored.

## §3.1.8 Tests
*updated 2026-12-07*

- Resolver: `consult-peers` resolves from the user file and a local file, is ignored with a warning in the committed project file, and `none` stops the fall-through (US-4, D-16).
- `pr-review/PEERS.md`: the claude launch line ends with the `devkit-exit` line, uses `<files>`, pastes no touched path, and its verdict grep is agy's (US-4, D-13).
- Prose pins: the background rule in `rounds.md` and `grilling`; consult-peers' "consulting" rule, user's-words block and prompt-from-file rule (US-3, US-7, D-14).
- Install closure: picking `consult-peers` alone brings `bin/devkit-config.mjs` (`setup-skills.test.mjs`).
- The live run (U1.7) is not a unit test: it costs real model calls. Its transcript goes in the PR.

## §3.1.9 Units
*updated 2026-12-07*

```mermaid
flowchart LR
  U1["U1.1 config section"] --> U4["U1.4 consult-peers skill"]
  U3["U1.3 claude review peer"] --> U8["U1.8 re-review resume"]
  U4 --> U7["U1.7 live run"]
  U7 --> U8
  U2["U1.2 config docs"]
  U5["U1.5 background rule"]
  U6["U1.6 install and listings"]
  U1 --> U2
  U4 --> U6
```

The skill needs its config section first; the re-review unit waits on the live run (D-4).

| Unit | Goal | Stories | Depends on | Tier | HITL/AFK |
|---|---|---|---|---|---|
| U1.1 | `consult-peers` resolver section, machine-only, with tests | US-4 | — | deep | AFK |
| U1.2 | Config docs: seven sections, how to fill `consult-peers` and claude in `review-peers` | US-4 | U1.1 | light | AFK |
| U1.3 | `## claude` review peer in `pr-review/PEERS.md`, order codex, agy, claude, tests | US-4 | — | deep | AFK |
| U1.4 | `skills/consult-peers/` SKILL.md and PEERS.md | US-1, US-2, US-3, US-5 | U1.1 | deep | AFK |
| U1.5 | Background rule and consult pointer in `rounds.md` and `grilling`, with a test | US-7 | — | standard | AFK |
| U1.6 | Install wiring and listings | US-1 | U1.4 | light | AFK |
| U1.7 | Live run: consult agy and codex, then resume both | US-1, US-2, US-3, US-5 | U1.4 | deep | AFK |
| U1.8 | `pr-review` re-reviews resume the previous round's peers; ids in `<common>/devkit/review-sessions/<pr>.json` | US-6 | U1.3, U1.7 | deep | AFK |

Built: U1.1, U1.2, U1.3, U1.4, U1.5, U1.6, U1.7, U1.8

Not in the PR: adding `claude` to the user's own `review-peers` order in `~/.config/devkit/workflow.md`, with their yes (R-6, Q-12).

## §3.1.10 PRD and slice delta
*updated 2026-12-07*

- `prd.md` §1.5: "any script or code" is out, except the resolver's section list (D-16); the config section is in.
- `prd.md` §1.4: the peer-choice criterion is the resolver and `PEERS.md` tests, not a rule in `PEERS.md` alone (D-11, D-13).
- `slice.md`: *Design:* link; acceptance criteria name the config section; tier deep.
