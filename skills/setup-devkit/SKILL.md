---
name: setup-devkit
description: "Interview the user about their machine-wide workflow defaults, above all which agent CLIs review their PRs and answer their consults, and write their user-level devkit workflow file."
disable-model-invocation: true
---

# Setup Devkit

Writes the **user layer** of the devkit workflow config: the file every project falls back to when it sets nothing itself. Per-project settings belong to `/setup-project`; this skill never writes inside a repo.

Read `~/.config/devkit/share/workflow-setup.md` before step 1; if it is missing, stop and ask the user to re-run devkit's installer (`node install.js` in the devkit checkout, choosing Full, or Categories with Skills selected), since it installs that file. It is the reference for the file format, the shape of each section, editing an existing file, and the write-and-verify finish. The steps below say which sections to cover and how to fill `peers`, `review-peers` and `consult-peers`.

## 1. Find the file

Run `cd "$HOME" && ~/.config/devkit/bin/devkit-config --doctor`. From `$HOME`, a broken file in whatever repo you were in cannot block this machine-wide setup. Its `user` line names the one file the resolver reads for this machine (it honours `$DEVKIT_CONFIG_HOME` and `$XDG_CONFIG_HOME`). That path is the only one this skill writes.

- `found`: read the file whole. This run is an edit pass, section by section, per the reference.
- `absent`: this run creates it.
- Exit 1: a git-ignore problem in the layers it lists. Show the `Problems:` lines and carry on; the user file is outside every repo, so it is not the cause.
- Exit 2, or the resolver is missing: stop and show the error.

Done when you hold the path and, if the file exists, its full text.

## 2. `peers`

The section this skill exists for: which agent CLIs review PRs and answer consults on this machine. Ask whether both should use the same peers, and recommend yes:

- **Yes** → one `peers` section. Each skill takes what it leaves unsaid from its own built-in `PEERS.md`.
- **No** → a `review-peers` and a `consult-peers` section. `review-peers` replaces `pr-review`'s built-in `PEERS.md` as a whole, so write it complete.

A file that already sets the two apart keeps them unless the user wants them joined. To join them, move what both should keep into `peers` and **remove `review-peers` and `consult-peers` from that file**: in one file they win over `peers`, which would then never be used.

1. **Detect.** Run `for c in codex agy claude gemini cursor-agent opencode; do command -v "$c"; done || true`. An agent shell often has a shorter PATH than the user's terminal, so show what was found and ask which CLIs to add or leave out.
2. **No peers.** If none is found, or the user keeps none, skip steps 3 to 5 and ask which they want:
   - `none` as the body: no peers on any review, so no tier ever falls short. In `peers` it switches consults off too, except for one that asks for the host's advisor (`--with-advisor`); to keep consults, put `none` in `review-peers` instead;
   - leave the section out: `pr-review` keeps its built-in `PEERS.md`, and its standard and deep tiers fail with a peer shortfall until a peer is installed.
3. **Per kept CLI**, confirm it starts: `<cli> --version`. Then:
   - **Covered by `PEERS.md`**: the installed `pr-review` skill's folder has a `PEERS.md` with a `## <cli>` section (`codex`, `agy` and `claude` in the current release; an older `pr-review` has no `PEERS.md`). Nothing more to ask. The section points at that part of `PEERS.md` for the launch line and liveness check. If the user wants a different model or flags: in `peers`, one line that says so (`Run codex with <model>.`); in `review-peers`, a full block, starting from that launch line.
   - **Not covered:** fill a full block per the reference. For the **model**, ask the user, and offer to read what the CLI accepts (its `--help`, a `models` subcommand, its config file); take any name the CLI or the user gives as real. Draft the **launch line** from the CLI's `--help`, following the reference's rules: its placeholders only, path placeholders double-quoted. Write a **liveness check** from positive evidence, never from error strings. That block is for reviews only: in `peers`, say so in its heading, and ask whether consults should use the peer too. Yes → add its consult block, as the reference's `consult-peers` example shows, with where the session id and the answer are. No → say that consults skip it.
4. **Fallback order.** Ask which peer goes first; the rest follow in the order given.
5. **Tiers.** Default light 0, standard 1, deep 2. Ask whether standard should be 2. With one peer, deep 2 can never be met, so say so and ask whether to lower deep to 1.

**With one `peers` section**, write the peers in order, the tier counts when they differ from the default, and the lines and blocks from step 3. After `none` in `peers`, skip the advisor question: `none` works only as the whole body, so a consult then needs `--with-advisor`. Otherwise ask it, as below; its `Advisor: on` line goes here too. Done when the section is `none`, deliberately left out, or names every kept peer in order, each peer not covered by `PEERS.md` has its review block and either a consult block or a line that says consults skip it, and the file has no `review-peers` or `consult-peers` left that the user didn't ask to set apart. Then go to step 3 of this skill.

**With two sections**, write `review-peers` in the reference's shape: the pointer sentence names only the kept covered peers, and any peer with its own block is said to be defined below. Done when the section is `none`, deliberately left out, or names every kept peer in order with tier counts, the harness skip rule and the fallback policy, and each peer either points at its `PEERS.md` section or has a model, launch line and liveness check.

Then ask the same of **`consult-peers`**, the agents `/consult-peers` asks for a second reading. Without either section it asks every installed one of `claude`, `codex` and `agy` except the host's own CLI. Ask whether that default fits, or which peers to name; take `none` to switch the peers off (`--with-advisor` still asks the host's advisor alone). Write it in the reference's `consult-peers` shape. **The advisor question**, with one section or two, unless the section it would go in is `none`: ask whether to turn on the host's advisor for every consult (an `Advisor: on` line); without it, `/consult-peers --with-advisor` asks it for one consult, and the agent may ask it when it judges it warranted, though never under a `none` section, which only the flag or a skill's step opens. Either way it counts as one of the readings, like a peer, and `/consult-peers` never turns the harness's advisor off, and never changes how or when the harness uses it outside the consult.

## 3. Other machine-wide defaults

For `docs`, `tracking`, `publish`, `links`, `review-rules` and `followups`, ask whether the user wants one default for every project. Most people leave these to `/setup-project`, since a project's own value replaces this one. For each section:

- a default: offer the shapes from the reference and take the user's words;
- `none`: switched off everywhere the project does not set it;
- no answer: leave the section out, so skills use their built-in default.

`links` is machine-only, so this file or a personal project file is its only home. `followups` says who works the minor items a passing review deferred: left out, they are fixed right after the merge, by a background subagent while the merging session moves on; `none` leaves the filed issue as the whole record; a machine with a long-running agent says so here in the reference's `followups` shape. Done when each of the six is set, `none`, or deliberately left out.

## 4. Write and verify

Follow the reference's "Write and verify": show the whole file, write it on a yes, then run `--doctor` from `$HOME` and show its output. Done when the doctor's `user` line says `found` for the path from step 1 and its output is shown.
