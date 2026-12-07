---
name: consult-peers
description: "Consult the other installed agent CLIs (claude, codex, agy) as read-only peers whose sessions persist and resume across days, then answer the user once with every peer's view folded in. Use when the user asks to consult, ask the peers or get a second opinion, or when a skill's step says to consult."
---

# Consult peers

Put a question to the other agents on this machine, keep their sessions alive by recording each one's id, and come back with one answer. A peer is a separate CLI session (claude, codex or agy) that reads the repository, never edits it, and remembers every earlier turn on the same topic, so a follow-up two days later costs one question, not a re-briefing.

Consult when the user asks, or when a skill's step tells you to. Peers are a second reading, not a vote: the user decides.

## 1. Peers

```
Run: ~/.config/devkit/bin/devkit-config consult-peers
- If it prints instructions, follow them exactly: they name the peers and may replace their lines in PEERS.md.
- If it prints `# source: default` and nothing else, use the built-in rule in PEERS.md.
- If the body is `none`, consulting is off: tell the user and stop.
- If it fails (exit 2), stop and show the error.
```

The section is machine-only: it comes from `~/.config/devkit/workflow.md` or the repository's `.devkit/workflow.local.md`, never from a committed file, since it decides who reads the user's words. The launch lines, where each peer's session id and answer come from, and when a run counts are in [`PEERS.md`](PEERS.md).

No peer left → say which CLIs are missing or excluded, and stop.

## 2. Say "consulting"

Tell the user "consulting" and nothing else until every peer is back. A half-answer from the first peer to return anchors the user on one view.

## 3. The session file

`<topic>` is the plan's slug when a plan is open, else a short slug for the subject. Its directory is `$(git rev-parse --git-common-dir)/devkit/consult-peers/<topic>/` (PEERS.md *Session directory*): every worktree of the repository shares it, it outlives the worktree, and it is never committed. `sessions.json` there:

```json
{
  "topic": "consult-peers",
  "host": {"tool": "claude", "session": "<the host's own id, or null>"},
  "peers": [
    {"tool": "codex", "session": "<id>", "name": "[peer]-consult-peers",
     "started": "2026-12-07", "last_used": "2026-12-07", "turns": 2}
  ]
}
```

Read it before launching: a peer with a `session` resumes, one without starts fresh. Record the host's own id when the harness exposes one (Claude Code: `$CLAUDE_CODE_SESSION_ID`), so the whole conversation can be found again. Update the file the moment each peer is back, not at the end.

## 4. The prompt

Write the prompt to `<n>-prompt.md` with your file tool. It holds the user's words, so it is never pasted into a command: each line in PEERS.md reads the file.

A **first turn** carries:

1. `[peer]-<topic>` as its first line, which names the session where a CLI shows one.
2. The role: a read-only peer consultant, who reads files and never edits them, runs no mutating command and consults no peers of its own.
3. The question, in full.
4. **The user's own words**: every passage relevant to the question, quoted verbatim, each with one line saying where it came from and what it answered. Add the path of the transcript (a plan's `transcript.md`) when one exists. Your paraphrase of what the user wants is a reading, and a peer who only sees the reading can't catch it; the quotes let it.
5. The files to read, as paths (plan README, PRD, design, the code in question), never pasted.
6. The ask: "If you read the user's intent differently from how the question frames it, say so as a question for the user."

A **later turn** carries only what changed: the new question, new quotes, files changed since the last turn. The session holds the rest.

## 5. Launch, wait, retry

Launch every peer at once, each in the background (`Bash(run_in_background: true)` in Claude Code, or your harness's background shell; with neither, one after another in the foreground), using its resume line when it has a session and its first-turn line otherwise. Wait for all of them.

Judge each run by PEERS.md *Live when*:

- A **dead resume** gets one fresh first turn, briefed from the plan's README and transcript, since the old session is gone (pruned, logged out, another machine). Record the new id in place of the old.
- A **dead fresh run** is reported and the consult goes on with the rest.

Update `sessions.json`: ids, `last_used`, `turns`.

## 6. Answer once

Read every answer in full, then give the user one answer:

- **Agree**: what every peer said, and whether you agree.
- **Disagree**: where peers differ from each other or from you, each side in one line, and your call.
- **Unique**: a point only one peer raised, named by peer.
- **Questions for you**: every question a peer raised about the user's intent, in the peer's words, attributed. These are the reason the user's words went to the peers; never answer one on the user's behalf.

Name a dead peer and why in one line. A peer's claim that something doesn't exist or isn't valid (a model, an API, a flag) gets checked by running it before it reaches the answer.
