---
name: setup-devkit
description: "Interview the user about their machine-wide workflow defaults, above all which reviewer CLIs review their PRs, and write their user-level devkit workflow file."
disable-model-invocation: true
---

# Setup Devkit

Writes the **user layer** of the devkit workflow config: the file every project falls back to when it sets nothing itself. Per-project settings belong to `/setup-project`; this skill never writes inside a repo.

Read `~/.config/devkit/share/workflow-setup.md` before step 1; if it is missing, stop and ask the user to re-run devkit's installer (`node install.js` in the devkit checkout, choosing Full, or Categories with Skills selected), since it installs that file. It is the reference for the file format, the shape of each section, editing an existing file, and the write-and-verify finish. The steps below say which sections to cover and how to fill `review-peers`.

## 1. Find the file

Run `cd "$HOME" && ~/.config/devkit/bin/devkit-config --doctor`. From `$HOME`, a broken file in whatever repo you were in cannot block this machine-wide setup. Its `user` line names the one file the resolver reads for this machine (it honours `$DEVKIT_CONFIG_HOME` and `$XDG_CONFIG_HOME`). That path is the only one this skill writes.

- `found`: read the file whole. This run is an edit pass, section by section, per the reference.
- `absent`: this run creates it.
- Exit 1: a git-ignore problem in the layers it lists. Show the `Problems:` lines and carry on; the user file is outside every repo, so it is not the cause.
- Exit 2, or the resolver is missing: stop and show the error.

Done when you hold the path and, if the file exists, its full text.

## 2. `review-peers`

The section this skill exists for: which external reviewer CLIs review a PR on this machine.

1. **Detect.** Run `for c in codex agy claude gemini cursor-agent opencode; do command -v "$c"; done`. An agent shell often has a shorter PATH than the user's terminal, so show what was found and ask which CLIs to add or leave out.
2. **Per kept CLI**, fill the four parts of the reference's shape:
   - **Model.** Ask the user. Offer to read what the installed CLI accepts (its `--help`, a `models` subcommand, its config file). Take any name the CLI or the user gives as real.
   - **Invocation.** A read-only review of the branch against the base, following the reference's invocation rules: its placeholders only, its output-file name, and the rubric and intent paths handed over the way this CLI accepts them. When the installed `pr-review` skill has a `PEERS.md` with a launch line for this CLI, start from that line; otherwise draft one from the CLI's `--help`.
   - **Liveness check.** What in the tail of the output proves the review ran: a verdict sentence, and none of the CLI's known error markers. Take the markers from `PEERS.md` when it lists this CLI. A dead run often exits 0.
   - Confirm the CLI starts: `<cli> --version`.
3. **Fallback order.** Ask which peer goes first; the rest follow in the order given.
4. **Tiers.** Default light 0, standard 1, deep 2. Ask whether standard should be 2.

Write the section in the reference's shape, including the rule that skips the peer matching the running harness and the fallback policy. Done when every peer has CLI, model, invocation and liveness check, and the tier counts are set.

## 3. Other machine-wide defaults

For `docs`, `tracking`, `publish` and `review-rules`, ask whether the user wants one default for every project. Most people leave these to `/setup-project`, since a project's own value replaces this one. For each section:

- a default: offer the shapes from the reference and take the user's words;
- `none`: switched off everywhere the project does not set it;
- no answer: leave the section out, so skills use their built-in default.

Done when each of the four is set, `none`, or deliberately left out.

## 4. Write and verify

Follow the reference's "Write and verify": show the whole file, write it on a yes, then run `--doctor` from `$HOME` and show its output. Done when the doctor's `user` line says `found` for the path from step 1 and its output is shown.
