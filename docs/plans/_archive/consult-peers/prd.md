> **Archived 2026-12-09** — history, not current. Current: [`skills/consult-peers/SKILL.md`](../../../../skills/consult-peers/SKILL.md)

# Consult peers — PRD

Updated: 2026-12-07 (revised from design §3.1.10)
Up: [README](README.md)

## §1.1 Problem and why now
*updated 2026-12-07*

When an agent wants a second opinion partway through a plan or a debug, all it has are the one-shot review peers that `pr-review` launches. They start cold every time, so the agent re-explains everything, and no peer can be asked a follow-up. The peer list in `skills/pr-review/PEERS.md`, the built-in list `pr-review` follows when the machine has no `review-peers` config, has only codex and agy, so a Codex host gets one peer. The developer already works this way by hand.

## §1.2 Who
*updated 2026-12-07*

- **The developer** asks for the consult and reads the consolidated answer. They decide scope and "done".
- **The host agent**: Claude, Codex or agy, whichever runs the session. It runs `/consult-peers`.
- **The peers**: the other two of claude, codex and agy, run as resumable CLI sessions.
- **`pr-review`**, on re-review rounds (US-6, conditional).

## §1.3 User stories
*updated 2026-12-07*

- **US-1** — As the developer, mid-plan or mid-debug, I say "consult peers", and the host asks the two other CLIs the same question independently, so I get three views without copying context myself.
- **US-2** — As the host agent, on a later consult in the same session, I resume the same peer sessions and send only the new question, so the peers keep what they already learned.
- **US-3** — As the developer, I see only a "consulting" line while peers work, marking each peer as it comes back (D-21). When all are back, I get one consolidated answer: where they agree, where they disagree, each peer's unique points, and their questions. Nothing arrives piece by piece.
- **US-4** — As a host running under Codex or agy, I consult the other two of claude, codex and agy, so every host gets two peers.
- **US-5** — As the developer, I can find each peer session in its own app by its `[peer]-` name and continue it myself (codex by its id in `sessions.json`, D-23).
- **US-6** (conditional, D-4) — As `pr-review` on a re-review round, I resume the peers from the previous round, so they check the fixes against their own findings.
- **US-7** — As the developer, when a planning or grilling agent names a concept, file, rule or decision I haven't seen in this chat, it gives one line of background where it first names it, so I never have to work out where something came from.

## §1.4 Outcome
*updated 2026-12-07*

- **Live run:** a Claude host consults agy and codex over the CLI, then resumes both on a second question, and each answer uses something from turn 1 (US-1–US-3, US-5).
- **Peer choice:** which peers consult and review is configurable per developer and per project: a `consult-peers` config section (D-16) and `review-peers`; by default, every installed CLI except the host's own. Resolver and `PEERS.md` tests pin it (US-4).
- **Background rule:** `share/planner/rounds.md` and `grilling` carry the rule, and a test pins it (US-7).
- **Tests:** `npm test` is green.

## §1.5 Scope
*updated 2026-12-07*

In:
- the `/consult-peers` skill;
- a `consult-peers` config section, machine-only like `review-peers` (D-16);
- a usable `claude` review peer in `PEERS.md`, run only where config or the default picks it (D-13);
- claude added to the machine's `review-peers` config (outside the repo; the agent asks first);
- one line in `grilling` and the planner's `rounds.md` saying `/consult-peers` can be used before asking the user;
- planning and grilling never assume the user has seen a concept, file, rule or decision: one line of background where it is first named, kept concise (D-9);
- `pr-review` resuming peers on re-review rounds, if the live run passes (D-4).

Out:
- T3 and CBC backends, beyond a fallback note;
- any script or code, except adding the section name to the config resolver (D-16);
- consulting peers automatically: it runs only when the user or a skill asks.
