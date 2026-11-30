# Skill workflow consolidation

Turn devkit's collected skills into one planning-to-merge workflow that captures intent, and make every place where people work differently (docs, tracking, publishing, review) configurable without editing skills.

## §0.1 Where we are

- **Phase:** A and C merged (#29, #31). B, D and E in progress in parallel. Updated 2026-11-29.
- **Next action:** land B, D, E; then F; then G. Module specs: [design.md](design.md). Resume by reading both files.
- **Waiting on:** nothing.

## §0.2 Intent

**Problem.** Skills were collected over months from several sources. They overlap, several assume GitHub is where planning happens, review CLIs are hardcoded, and nothing makes the agent establish what the user actually wants before it builds. The user loses track of how their own system works ("mental debt").

**Who.** Primary: a developer who plans with agents and lets them implement, sometimes AFK. Secondary: anyone installing devkit publicly, whose tools differ (Notion, Confluence, Jira, GitHub, local markdown).

**Outcome.**
- A size-routed ladder: tiny fix → `implement`; one slice → `plan-implementation` → `implement`; multi-slice or foggy → `plan-feature` → `plan-implementation` per slice → `implement`.
- Planning produces documents a human reads before the second round of questions, so the developer stays in touch with the code.
- Implementation and review are judged against user stories and recorded decisions, not only code quality.
- No decision is made silently: open questions are collected and shown, including after an AFK run.
- The public repo carries no trace of any one user's workflow.

## §0.3 Decisions

| ID | Decision |
|---|---|
| D-1 | Build the planning split on PR #25's `/planning` branch rather than from scratch. |
| D-2 | Per-user and per-project behaviour comes from config resolved at run time, never from editing or copying skills. |
| D-3 | Config sections: `docs`, `tracking`, `publish`, `review-peers` (machine-owned), `review-rules` (project-owned). |
| D-4 | Resolution, first match wins per section, whole section replaced: worktree `.devkit/workflow.local.md` → main checkout's `.devkit/workflow.local.md` → `.devkit/workflow.md` → `~/.config/devkit/workflow.md` → the skill's built-in default. A section whose body is `none` stops the fall-through. |
| D-5 | Skills call `~/.config/devkit/bin/devkit-config <section>` by absolute path; GUI agent shells often lack the user's PATH. |
| D-6 | Local-only files start with `<!-- devkit:local — never commit -->`; setup adds them to `.git/info/exclude`; `--doctor` verifies with `git check-ignore`. The marker is a label, the exclude entry is the ignore. |
| D-7 | The local plan folder is the source of truth. Tracker items and published PRDs/issues are views that link back. |
| D-8 | Tracking (where work is managed) and publishing (where finished PRDs and slice issues go) are separate settings. Using GitHub for publishing does not imply GitHub-as-project-management; that flow is one opt-in value of `tracking`. |
| D-9 | Everything is committed except context maps (`*.map.md`), which are stamped with the commit they describe. |
| D-10 | Coarse roadmap by default: Now (due date) / Next / Later, with date-gated scope that `implement` treats as frozen. Day estimates only on request. |
| D-11 | Review tiers: light = 0 peers, standard = 1, deep = 2 adversarial. A dead peer falls back to the next configured one, noted in the verdict. |
| D-12 | New `adversarial-reviewer` skill, handed to every peer by `pr-review`. Peers return findings and questions; `pr-review` is the only writer of the questions file. |
| D-13 | `write-a-prd` and `prd-to-issues` stay as standalone skills, publishing through the `publish` setting. |
| D-14 | Wayfinder's destination / not-yet-specified / out-of-scope ideas move into `plan-feature`'s mode for very large work; the upstream skill stays installable as-is. |
| D-15 | `implement` stops at an open PR. In AFK mode it hands off to `afk-merge`; `afk-merge` and `merge-pr` print the questions file in their final report. |
| D-16 | The agent merges PRs once reviews pass, and stops for the user on anything that needs their word. |

## §0.4 Modules (one PR each)

| ID | Module | Depends on | Status |
|---|---|---|---|
| A | `devkit-config` resolver, tests, installer entry, `workflow.example.md` | — | merged (#29) |
| B | `/setup-devkit` and `/setup-project` skills | A | in progress |
| C | Scrub private names from existing skills | — | merged (#31) |
| D | `adversarial-reviewer`; `pr-review` and `fix-pr-review` read `review-peers` / `review-rules`; reviewer CLI details leave `claude/CLAUDE.md` | A | in progress |
| E | `plan-feature`, `plan-implementation`, `pseudocode` on #25's branch; `write-a-prd` / `prd-to-issues` use `publish` | A | in progress |
| F | `implement` with the questions file, unit checkpoints and AFK report | D, E | planned |
| G | Retire overlapping skills, sizing router in `claude/CLAUDE.md`, `/sync-skills` | all | planned |

## §0.5 Roadmap

```mermaid
flowchart TD
  A[A config resolver] --> B[B setup skills]
  A --> D[D review]
  A --> E[E planning split]
  C[C privacy scrub]
  D --> F[F implement]
  E --> F
  B --> G[G cleanup + router]
  C --> G
  F --> G
```

- **Done:** A, C.
- **Now:** B, D, E, in parallel.
- **Next:** F.
- **Later:** G.

## §0.6 Open questions

| ID | Question | Status |
|---|---|---|
| Q-1 | Can codex and agy read skill files outside the repo from inside their sandboxes? Decides whether `pr-review` passes a path or inlines the rubric. | open, answered in D |
| Q-2 | Which unused skills to retire (`evaluate`, `teach`, `to-questionnaire`, `wait-what`, `ask`, `document`, `triage`)? | open, decided in G |

## §0.7 Risks

- The resolver needs `node` on the agent shell's PATH. devkit already requires Node to install; `--doctor` cannot help when Node itself is missing.
- Agents follow the "run `devkit-config`" step by instruction, not enforcement. The `# source:` line in the transcript makes a skipped lookup visible.
