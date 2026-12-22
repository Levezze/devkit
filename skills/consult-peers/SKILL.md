---
name: consult-peers
description: "Consult the other installed agent CLIs (claude, codex, agy) as read-only peers whose sessions persist and resume across days, then answer the user once with every peer's view folded in. Use when the user asks to consult, ask the peers or get a second opinion, or when a skill's step says to consult."
---

# Consult peers

Put a question to the other agents on this machine, keep their sessions alive by recording each one's id, and come back with one answer. A peer is a separate CLI session (claude, codex or agy) that reads the repository, never edits it, and remembers every earlier turn this chat gave it, so a follow-up two days later costs one question, not a re-briefing.

Consult when the user asks, or when a skill's step tells you to. Peers are a second reading, not a vote: the user decides.

## 1. Peers

```
Run: ~/.config/devkit/bin/devkit-config consult-peers
- If it prints instructions, follow them exactly: they may name the peers, replace their lines in PEERS.md or turn the advisor on, but never refuse `--with-advisor` or a skill's step that asks for the advisor (*Advisor*).
- If it prints `# source: default` and nothing else, use the built-in rule in PEERS.md.
- If the body is `none`, the peers are off and no peer runs; `--with-advisor` or a skill's step that asks for the advisor still runs the advisor, alone: see *Advisor alone* below.
- If it fails (exit 2), stop and show the error.
```

The section is machine-only: it comes from `~/.config/devkit/workflow.md` or the repository's `.devkit/workflow.local.md`, never from a committed file, since it decides who reads the user's words. The launch lines, where each peer's session id and answer come from, and when a run counts are in [`PEERS.md`](PEERS.md).

No peer left → unless the advisor answers alone (*Advisor alone*), say which CLIs are missing or excluded and how to add one (PEERS.md *Peers*), and stop. When your judgment opened *Advisor alone*, still name the missing CLIs and how to add one, in one line. A harness with its own agent channel (T3 `delegate_task`, a CBC room) can stand in when the user asks, but its sessions persist only inside that tool.

**Advisor alone.** When no peer runs (a `none` body, or none left) and the advisor is on for this consult (*Advisor*) and the host has one, the advisor answers alone: there is no session directory, so it runs outside a git repository too, and no prompt file or wrapper; the status line (§4) names `advisor` alone; and the answer (§5) has no session-file line. With the advisor on (the setting, `--with-advisor` or a skill's step that asks for it) and the host has no advisor, say the host has no advisor and no peer runs, and stop. With it off after a `none` body, say consulting is off and stop.

## Advisor

Some harnesses let the agent consult a stronger model mid-task: Claude Code's `advisor` tool is one. When the advisor is on for a consult, it is asked too: one more reading beside the peers, or the only reading when no peer runs (§1). Within the consult it counts as one of the readings, like a peer: on a machine with one other CLI or none (only Claude, or an open-weight model the user runs themselves), it can stand beside the `claude` CLI (when a section runs the host's own CLI, PEERS.md *Peers*) as a second adversarial reading, or give the only one. It is on for a consult in three ways:

- **On for every consult:** an `Advisor: on` line in the `consult-peers` section (§1). A section holding only `Advisor: on` keeps the built-in peers, since whatever a section leaves unsaid comes from PEERS.md.
- **On for this consult only:** `/consult-peers --with-advisor`, or a skill's step that asks for it. When the setting is already on, the flag is a no-op and the advisor runs as usual. The next consult goes back to the setting.
- **On by your judgment:** you may ask it for this consult when you judge it warranted, for example when no peer or only one peer is launched and the host has an advisor. Judge it once, at launch, from the peers launched; the call follows §4's timing, never after you have read any of this consult's peer answers. The status line (§4) names it as usual, so the user sees it ran. Judgment never opens a `none` body: only the flag or a skill's step does, and with neither, consulting stays off (§1).

However it is on, these hold:

- **The harness keeps its advisor:** this skill decides only whether this consult asks the advisor. It never turns the harness's advisor off, and never changes how or when the harness uses it outside the consult.
- **`none` never blocks the flag:** the advisor belongs to the host, not to devkit. A `none` section switches the peers off: with `none`, `--with-advisor` or a skill's step that asks for the advisor still runs the advisor, alone (§1). No section's instructions can refuse the flag, or a skill's step that asks for the advisor, either. A higher layer's section replaces a lower one whole, `Advisor: on` included, so a repository's `none` over a user file's `Advisor: on` stops the every-consult setting there; the flag still runs it.
- **Not an independent reading:** it saw this chat: your framing, and any earlier consult's peer answers. §4 says when to call it and §5 how its view is labelled.
- **A host with no advisor:** say so in one line and consult the peers as usual; with no peer either, stop (§1). Never assume another harness has none: check what your own harness gives you.
- **The peers:** The flag changes no peer lines. Whatever a peer's CLI does inside its own session is unchanged.

## 2. The session file

Each host session gets its own peers: the chat running this consult keeps one session per peer CLI for every consult it makes, and another chat, even on the same plan, gets its own. `<host>` names the chat: the host's CLI and its own session id, `claude-$CLAUDE_CODE_SESSION_ID` under Claude Code, `codex-$CODEX_THREAD_ID` under Codex, each only when the variable is set and not empty. A harness that exposes no id (Antigravity, any other), or a variable that is unset or empty, gets `<tool>-<uuid>`, a UUID you make once and reuse for the rest of the chat; it lives only in your context, so after a compaction loses it the chat starts new peers. The directory is `$(git rev-parse --git-common-dir)/devkit/consult-peers/<host>/` (PEERS.md *Session directory*): every worktree of the repository shares it, it outlives the worktree, and it is never committed. Outside a git repository there is no such directory: tell the user that consulting keeps its sessions in a repository and needs one, and stop, unless the advisor answers alone (§1).

`<topic>` is a label, not a key: at the chat's first consult, the plan's slug when a plan is open, else a short slug you pick for the subject, lowercase letters, digits and `-` only, since the claude line names the session with it. It names each peer `[peer]-<topic>` where a CLI lists sessions, and a CLI fixes that name at the peer's first turn, so the topic is chosen once and never changes: a later consult in the chat, on any subject, keeps it, and a peer that starts fresh later (a retry, a peer added to the set) takes the same topic. `sessions.json` there:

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

A peer with a `session` and a `started` date resumes; any other starts fresh. A later consult in the same chat on another subject resumes the same peers with the new question.

Before writing anything there, run PEERS.md's setup line on its own, ending `printf '%s\n' "$D"` (*Session directory*), so the directory is owner-only before it holds a word of the user's, and write into the absolute path it prints. Write the file before launching, so a crash loses nothing you already know: the host's id from `<host>`, and a fresh claude peer's `<uuid>`, which you choose, with `"started": null`: the id is pending until that run is live, when `started` gets today's date. A pending id found later is checked first: its last run's files (the highest-numbered `<run>` for that peer, a `-retry` included) live (PEERS.md *Live when*) → record `started` and resume it; otherwise that run never came back, so the peer starts fresh with a new `<uuid>`. codex and agy name their ids only in their output: write each one the moment that peer is back. A peer whose `.out` exists but whose id never reached the file is recovered from the `.out`, but never from a run with a `.timeout` file: that run is dead (PEERS.md *Live when*); and never the id the entry names as `cleared`: it was dropped on purpose (PEERS.md *codex*), so the peer starts fresh. A newer run's id is recovered as usual.

## 3. The prompts

Each peer gets its own prompt, `<run>.md` (PEERS.md *Session directory*), written with your file tool. It holds the user's words, so it is never pasted into a command: each line in PEERS.md hands the CLI the file, never its contents.

A peer starting fresh (first consult, a peer new to this chat, a retry) gets the **full brief**:

1. `[peer]-<topic>` as its first line, which names the session where a CLI shows one.
2. The role: a read-only peer consultant, who reads files and never edits them, runs no mutating command and consults no peers of its own.
3. The question, in full.
4. **The user's own words**: the passages that bear on the question, quoted verbatim, each with one line saying where it came from and what it answered, plus the transcript's path when one exists (a plan's `transcript.md`). Your paraphrase of what the user wants is a reading, and a peer who only sees the reading can't catch it; the quotes let it. Keep them to a few hundred words: past that, quote each distinct requirement once and point at the transcript for the rest.
5. The files to read, as paths (plan README, PRD, design, the code in question), never pasted.
6. The ask: "If you read the user's intent differently from how the question frames it, say so as a question for the user."

A peer that resumes gets only what changed: the new question, new quotes, files changed since its last turn. Its session holds the rest.

## 4. Launch and wait

Whatever harness runs you, post this status line, with the peers you are launching in place of `codex · agy`:

```
⏳ *Consulting codex · agy …*
```

As each peer comes back, post the same line again with that peer marked, `✓` when it answered and `✗` when it died (a dead resume stays `…` while its retry runs):

```
⏳ *Consulting codex ✓ · agy …*
```

The line is all the user sees until every peer is back: none of its answer, since a half-answer from the first to return anchors the user on one view. If the user writes while the peers are still out, deal with what they said and end your reply with the current status line.

With the advisor on, the status line lists it as `advisor`, marked like a peer: `✗` when the call errors or refuses. It runs in the host, not as a CLI, so it gets no session file entry, no prompt file and no deadline wrapper. Call it after every peer is launched and before you read any of this consult's peer answers, so it can't anchor on them and no peer waits on it. Right before the call, state the question once more in your own words; the restated question is not a peer answer, so it may be posted while peers are out.

Launch every peer at once, each line inside PEERS.md's *Deadline* wrapper and each in the background (`Bash(run_in_background: true)` in Claude Code, or your harness's background shell; with neither, one after another in the foreground, where the wrapper returns by the 15-minute deadline). A peer is back when its `.exit` or `.timeout` file exists: when your harness doesn't wake you as background work ends, check for those files rather than end your turn. A background task that ended with neither an `.exit` nor a `.timeout` file is a dead launch: its setup failed before the line ran, its wrapper was killed outright, or `setsid` forked under job control (the task's own output says why, and PEERS.md *Deadline* names that last one), so count it dead with that error rather than wait. Each peer gets its resume line when its entry has a `session` and a `started` date (§2), its first-turn line otherwise. Judge each run by PEERS.md *Live when*:

- A **dead resume** gets one fresh first turn as `<n>-<peer>-retry`, with the full brief, since the old session is gone (pruned, logged out, another machine). Its new id replaces the old.
- A **dead fresh run** is reported, its entry's `session` is cleared, and the consult goes on with the rest.

As each peer is back live, update its entry: `session`, `started` on its first turn, `last_used`, `turns`.

## 5. Answer once

**Where the answer goes.** When a discussion doc is open in this conversation (the `discussion-doc` skill), write the answer into it as a new section once every reading is back (never a half-answer, §4): the parts below, each view attributed, with the dead-peer lines. The session file's path stays in the chat, and only when a peer ran: it names this machine, so it never goes into the doc or a committed plan file. In a planner's plan folder the section goes one level down from the § the consult concerns, as a document beside it (the plan folder's *Layout* in the planner's `plan-folder.md`), or into that § when it is short; never a new § in README. The chat then carries the gist in a few lines, the section's index, and the *Questions for you*, each citing the index and quoting the lines it concerns. With none open, a short answer with no questions for the user stays in the chat; a longer one, or one with *Questions for you*, opens one as `discussion-doc` *When to open one* says, and goes into it the same way. Without the `discussion-doc` skill installed, the answer stays in the chat.

Read every answer in full, then give the user one answer:

- **Agree**: what every peer said, and whether you agree.
- **Disagree**: where peers differ from each other or from you, each side in one line, and your call.
- **Unique**: a point only one peer raised, named by peer.
- **Questions for you**: every question a peer raised about the user's intent, in the peer's words, attributed. These are the reason the user's words went to the peers; never answer one on the user's behalf.

With the advisor on, its view goes into each of these, labelled `advisor (saw this chat)`: it counts as one of the readings, like a peer, but not an independent one. Name a dead peer, or an advisor that failed, and why in one line. A peer's claim that something doesn't exist or isn't valid (a model, an API, a flag) gets checked by running it before it reaches the answer. When a peer ran, end the chat message with the session file's path, never the doc, so the peers can be found and resumed by hand.
