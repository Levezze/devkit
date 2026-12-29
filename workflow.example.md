# Workflow config (example)

Devkit skills look up how *you* work at the step that needs it, by running:

    ~/.config/devkit/bin/devkit-config <section>

The resolver prints one version of the section and the file it came from. The skill follows it instead of its built-in default. Run `~/.config/devkit/bin/devkit-config --doctor` to see every layer and where each section resolves from.

Where to put a copy of this file (first match wins, per section):

| File | Scope | Commit it? |
|---|---|---|
| `<repo>/.devkit/workflow.local.md` | you, in this project | never: start it with the local marker and list it in `.git/info/exclude` |
| `<repo>/.devkit/workflow.md` | everyone on this project | yes, when the team should share it |
| `~/.config/devkit/workflow.md` (or under `$DEVKIT_CONFIG_HOME` / `$XDG_CONFIG_HOME/devkit`) | you, on every project | not in any repo |

Rules:

- Only the nine `##` headings below are read. Anything else, including this preamble, is ignored, and a misspelled heading is warned about.
- A section is replaced whole, never merged. If the project defines `review-rules`, your user-level `review-rules` is not read at all.
- `peers` sets `review-peers` and `consult-peers` together. Within one file, the more specific one wins; a project's `peers` wins over your user-level `review-peers` and `consult-peers`. Keep only `peers` unless the two should differ. This example has all three only to show each one: with both specific sections in a file, its `peers` is never used.
- `peers`, `review-peers`, `consult-peers` and `links` are machine-only: a project file's copy is never read, so set them in your user or local file.
- Leave a section out to fall through to the next layer. Write `none` as its whole body to switch it off and stop the fall-through.
- Write each section as instructions to an agent. Name the tool, the place, and what to create there.
- A committed `followups` section is instructions an agent follows after every merge: review a change to it as you would a change to `review-rules`.
- Local-only files start with this exact first line, so people and agents see at a glance that they must never be committed:

      <!-- devkit:local — never commit -->

Delete the sections you don't need. Every value below is an example. The `review-peers` section points at `pr-review`'s built-in `PEERS.md`; if your `pr-review` folder has no `PEERS.md`, write each peer's launch line and liveness check out instead, as `share/workflow-setup.md` shows.

## docs

Plans live in `docs/plans/<type>/<slug>/` in the repo that owns the work.
Context maps (`*.map.md`) are never committed; the planners add the pattern to `.git/info/exclude`.
Finished plans move to `docs/plans/_archive/<slug>/`; to keep them elsewhere, add a line `Archive: <path>`.

## tracking

none

## publish

When planning finishes, create one GitHub issue for the PRD and one per slice with `gh`.
Each issue links back to its section in the plan folder; the plan folder stays the source.

## links

User or personal file only: the resolver ignores this section in the committed project file.
One rule per line; the longest prefix wins, and a link no rule matches stays in the plan's links.local.md until you decide.

share: https://docs.example/<team-wiki>/
private: https://docs.example/

## peers

Peers, in order: `codex`, then `agy`, each when installed. Never `claude`.
Peers per tier: light 0, standard 2, deep 2.
Advisor: on

## review-peers

Peers per tier: light 0, standard 2, deep 2.
Peers in fallback order: `agy`, then `codex`. A peer is available when its CLI is on PATH and it is not the harness running this review: skip `codex` under Codex and `agy` under Antigravity.
A dead peer is replaced by the next available peer not yet launched, in this order, and the verdict names the swap. The review fails with a peer shortfall only when the tier's count cannot be met after fallback.
For each peer's launch and resume lines, placeholders, traps and liveness check, follow the `## agy` and `## codex` sections of `pr-review`'s built-in `PEERS.md`. Only the tier counts and the order above come from this section.

## consult-peers

Peers: `codex` and `agy`, each when installed.
For each peer's lines, follow its section of `consult-peers`' built-in `PEERS.md`.
Advisor: on

## review-rules

Paths under `src/billing/` are always reviewed at the deep tier.

## followups

File the issue and stop: the team's long-running agent picks up issues labelled `deferred`.
