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

- Only the five `##` headings below are read. Anything else, including this preamble, is ignored, and a misspelled heading is warned about.
- A section is replaced whole, never merged. If the project defines `review-rules`, your user-level `review-rules` is not read at all.
- Leave a section out to fall through to the next layer. Write `none` as its whole body to switch it off and stop the fall-through.
- Write each section as instructions to an agent. Name the tool, the place, and what to create there.
- Local-only files start with this exact first line, so people and agents see at a glance that they must never be committed:

      <!-- devkit:local — never commit -->

Delete the sections you don't need. Every value below is an example.

## docs

Plans live in `docs/plans/<type>/<slug>/` in the repo that owns the work.
Context maps (`*.map.md`) are never committed; the planners add the pattern to `.git/info/exclude`.

## tracking

none

## publish

When planning finishes, create one GitHub issue for the PRD and one per slice with `gh`.
Each issue links back to its section in the plan folder; the plan folder stays the source.

## review-peers

Light tier: no peers. Standard: one peer. Deep: two peers, run as adversaries.
Peers in fallback order:

### codex
`codex -C <worktree> review --base origin/main > /tmp/codex-review-<branch>.md 2>&1`
Alive when the output has a verdict sentence and no 4xx status.

## review-rules

Paths under `src/billing/` are always reviewed at the deep tier.
