---
name: consult-peers
description: "Consult the other installed agent CLIs (claude, codex, agy) as read-only peers whose sessions persist and resume across days, then answer the user once with every peer's view folded in. Use when the user asks to consult, ask the peers or get a second opinion, or when a skill's step says to consult."
---

# Consult peers

A peer is a separate CLI session (claude, codex or agy) that reads the repository, never edits it, and remembers every earlier turn this chat gave it. Peers are a second reading, not a vote: the user decides.

`<skill>` is this skill's real directory (`realpath`); its scripts run as `sh <skill>/scripts/<name>.sh`.

## 1. Peers

```
Run: ~/.config/devkit/bin/devkit-config consult-peers
- If it prints instructions, follow them exactly: they may name the peers, replace their lines in PEERS.md or turn the advisor on, but never refuse `--with-advisor` or a skill's step that asks for the advisor (*Advisor*).
- If it prints `# source: default` and nothing else, use the built-in rule in PEERS.md.
- If the body is `none`, the peers are off and no peer runs; `--with-advisor` or a skill's step that asks for the advisor still runs the advisor, alone: see *Advisor alone* below.
- If it fails (exit 2), stop and show the error.
```

The section is machine-only, never read from a committed file: it decides who reads the user's words. [`PEERS.md`](PEERS.md) says how to run each peer.

No peer left → unless the advisor answers alone (*Advisor alone*), say which CLIs are missing or excluded and how to add one (PEERS.md *Peers*), and stop. When your judgment opened *Advisor alone*, still name the missing CLIs and how to add one, in one line. Another agent channel can stand in on request.

**Advisor alone.** When no peer runs (a `none` body, or none left) and the advisor is on for this consult (*Advisor*) and the host has one, the advisor answers alone: there is no session directory, so it runs outside a git repository too, and no prompt file; the status line (§4) names `advisor` alone; and the answer (§5) has no session-file line. With the advisor on (the setting, `--with-advisor` or a skill's step that asks for it) and the host has no advisor, say the host has no advisor and no peer runs, and stop. With it off after a `none` body, say consulting is off and stop.

## Advisor

Some harnesses let the agent consult a stronger model: Claude Code's `advisor` tool is one. When it is on for a consult, it is asked too: one more reading beside the peers, or the only reading when no peer runs (§1). Within the consult it counts as one of the readings, like a peer, so with only one CLI installed it can stand beside the `claude` CLI (when a section runs the host's own CLI, PEERS.md *Peers*) as a second adversarial reading. It is on for a consult in three ways:

- **On for every consult:** an `Advisor: on` line in the `consult-peers` section or `peers` (§1). A section holding only `Advisor: on` keeps the built-in peers.
- **On for this consult only:** `/consult-peers --with-advisor`, or a skill's step that asks for it. When the setting is already on, the flag is a no-op and the advisor runs as usual. The next consult goes back to the setting.
- **On by your judgment:** you may ask it for this consult when you judge it warranted, for example when no peer or only one peer is launched and the host has an advisor. Judge it once, at launch, from the peers launched; the call follows §4's timing, never after you have read any of this consult's peer answers. The status line (§4) names it as usual, so the user sees it ran. Judgment never opens a `none` body: only the flag or a skill's step does, and with neither, consulting stays off (§1).

However it is on, these hold:

- **The harness keeps its advisor:** this skill decides only whether this consult asks the advisor. It never turns the harness's advisor off, and never changes how or when the harness uses it outside the consult.
- **`none` never blocks the flag:** the advisor belongs to the host, not to devkit. A `none` section switches the peers off: with `none`, `--with-advisor` or a skill's step that asks for the advisor still runs the advisor, alone (§1). No section's instructions can refuse the flag, or a skill's step that asks for the advisor, either.
- **Not an independent reading:** it saw this chat: your framing, and any earlier consult's peer answers.
- **A host with no advisor:** say so in one line and consult the peers as usual; with no peer either, stop (§1). Never assume another harness has none: check what your own harness gives you.
- **The peers:** The flag changes no peer lines.

## 2. The session file

Each chat gets its own peers, one session per CLI for all its consults, never shared with another chat. `<host>` names the chat: `claude-$CLAUDE_CODE_SESSION_ID` under Claude Code, `codex-$CODEX_THREAD_ID` under Codex. A harness with neither, or an empty one, gets `<tool>-<uuid>`, a UUID you make once and reuse all chat.

Before writing anything there, run `session-dir.sh <host>` from the checkout. It makes `devkit/consult-peers/<host>/` under `$(git rev-parse --git-common-dir)` owner-only and prints its absolute path: write every file into that path. Outside a git repository it fails: tell the user that consulting needs a repository to keep its sessions in, and stop, unless the advisor answers alone (§1).

**Security.** A question about security always goes to fresh sessions, kept apart: use `<host>-security-<n>` as `<host>`, with an `<n>` not used before. A one-off has its own path instead.

**One-off.** A skill can ask for a reading that no later consult resumes, by a peer that knows nothing about the project (`/plan:security` does). Run `session-dir.sh --once` and use the path it prints as `<host>`, with a neutral `<topic>`. Peers start in an empty folder, first turn only. The prompt is that skill's question alone: no quotes, paths or transcript. agy's own list still keeps the conversation. Write no `sessions.json`, put the answer where the skill says, and delete the directory.

`<topic>` is a label: at the chat's first consult, the plan's slug when a plan is open, else a short slug for the subject, lowercase letters, digits and `-` only. It never changes, whatever a later consult is about: a CLI names a session `[peer]-<topic>` once. `sessions.json` there:

```json
{
  "topic": "consult-peers",
  "host": {"tool": "claude", "session": "<the host's own id, or the UUID you made>"},
  "peers": [
    {"tool": "codex", "session": "<id>", "name": "[peer]-consult-peers",
     "started": "2026-12-07", "last_used": "2026-12-07", "turns": 2}
  ]
}
```

An entry may also carry `cleared`, the id of a session dropped on purpose (PEERS.md *codex*).

A peer with a `session` and a `started` date resumes; any other starts fresh. Write the file before launching: a fresh claude peer's `<uuid>`, which you choose, goes in with `"started": null`, and is pending until its run is live. codex and agy name their ids only in their output: write each one the moment that peer is back.

After a crash, check what the last run left:

- **A pending id:** that peer's highest-numbered `<run>`, a `-retry` included, is live (PEERS.md *Live when*) → record `started` and resume it. Otherwise start fresh with a new `<uuid>`.
- **An id that never reached the file:** take it from the run's `.out`, but never from a run with a `.timeout` file, which is dead, and never the id the entry names as `cleared`: then the peer starts fresh. A newer run's id is recovered as usual.

## 3. The prompts

Write each peer's prompt, `<run>.md` (PEERS.md *Running a peer*), with your file tool. It holds the user's words, so it is never pasted into a command.

A peer starting fresh (first consult, a peer new to this chat, a retry) gets the **full brief**:

1. `[peer]-<topic>` as its first line.
2. The role: a read-only consultant, who edits no file, runs no mutating command and consults no peers of its own.
3. The question, in full.
4. **The user's own words**: the passages that bear on the question, verbatim, each with a line on where it came from and what it answered, plus the path of a plan's `transcript.md`. Past a few hundred words, quote each distinct requirement once and point at the transcript.
5. The files to read, as paths, never pasted.
6. The ask: "If you read the user's intent differently from how the question frames it, say so as a question for the user."

A peer that resumes gets only what changed: the new question, new quotes, changed files.

## 4. Launch and wait

Post this, with the peers you launch:

```
⏳ *Consulting codex · agy …*
```

As each peer comes back, post it again with that peer marked, `✓` answered, `✗` dead (a dead resume stays `…` while its retry runs):

```
⏳ *Consulting codex ✓ · agy …*
```

The line is all the user sees until every peer is back: none of its answer. If the user writes meanwhile, deal with what they said and end your reply with the current status line.

Launch every peer at once, each in the background (`Bash(run_in_background: true)` in Claude Code). With no background shell, run them one after another in the foreground: each returns by its 15-minute deadline (PEERS.md *Deadline*). A peer is back when its `.exit` or `.timeout` file exists; when your harness doesn't wake you, check for those files rather than end your turn. A task that ended with neither an `.exit` nor a `.timeout` file is a dead launch: its own output says why.

With the advisor on, the status line lists it as `advisor`, `✗` when the call errors or refuses. It gets no session file entry, no prompt file and no deadline wrapper. Call it after every peer is launched and before you read any of this consult's peer answers. Right before the call, state the question once more in your own words; the restated question is not a peer answer, so you may post it.

Judge each run by PEERS.md *Live when*:

- A **dead resume** gets one fresh first turn as `<n>-<peer>-retry`, with the full brief.
- A **dead fresh run** is reported, its entry's `session` is cleared, and the consult goes on with the rest.

As each peer is back live, update its entry: `session`, `started` on its first turn, `last_used`, `turns`.

## 5. Answer once

**Where the answer goes.** When a discussion doc is open in this conversation, write the answer into it as a new section once every reading is back. In a plan folder it goes one level down from the § the consult concerns, as a document beside it (*Layout* in the planner's `plan-folder.md`), or into that § when short; never a new § in README. The chat then carries the gist, the section's index, and the *Questions for you*, each citing the index and quoting its lines. With none open, a short answer with no questions for the user stays in the chat; a longer one, or one with *Questions for you*, opens one as `discussion-doc` *When to open one* says. Without the `discussion-doc` skill installed, the answer stays in the chat. The session file's path stays in the chat, and only when a peer ran, as the last line: it names this machine, so it never goes into the doc or a committed plan file.

Read every answer, then give one:

- **Agree**: what every peer said, and your view.
- **Disagree**: where peers differ from each other or from you, each side in one line, and your call.
- **Unique**: a point only one peer raised, named by peer.
- **Questions for you**: every question a peer raised about the user's intent, in the peer's words, attributed. Never answer one on the user's behalf.

With the advisor on, its view goes into each of these, labelled `advisor (saw this chat)`: it counts as one of the readings, like a peer, but not an independent one. Name a dead peer or a failed advisor, and why, in one line. A peer's claim that something doesn't exist or isn't valid (a model, an API, a flag) gets checked by running it before it reaches the answer.
