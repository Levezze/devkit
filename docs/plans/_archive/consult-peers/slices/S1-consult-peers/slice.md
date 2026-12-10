> **Archived 2026-12-09** — history, not current. Current: [`skills/consult-peers/SKILL.md`](../../../../../../skills/consult-peers/SKILL.md)

# S1 consult-peers

Parent PRD: [`../../prd.md`](../../prd.md)

## What to build

A `/consult-peers` skill. The host agent uses it to ask the other two of claude, codex and agy the same question, to keep those peer sessions alive by CLI resume for later consults in the session, and to report one consolidated answer once all peers are back. Alongside it: a `claude` peer and the host-relative peer rule in `pr-review`'s built-in peer list (`PEERS.md`), a rule that planning and grilling give the user background for anything the user hasn't seen, and, if the live run passes, `pr-review` resuming its peers on re-review rounds.

Design: [`design.md`](design.md)

## Acceptance criteria

- [x] A Claude host consults agy and codex over the CLI, then resumes both on a second question, and each answer uses something from turn 1 (US-1–US-3, US-5).
- [x] A machine-only `consult-peers` config section resolves like `review-peers`, and `pr-review`'s `PEERS.md` has a usable `claude` peer; tests pin both (US-4).
- [x] `share/planner/rounds.md` and `grilling` carry the background rule, and a test pins it (US-7).
- [x] If the live run passes: `pr-review` resumes the previous round's peers on a re-review (US-6). Pinned by prose and stub tests; first seen live on a re-review after merge, since the installed `pr-review` predates the ledger.
- [x] `npm test` is green; the skill is installed and synced.

## Stories addressed

US-1, US-2, US-3, US-4, US-5, US-6, US-7

## Tier

deep · AFK

## Blocked by

None.
