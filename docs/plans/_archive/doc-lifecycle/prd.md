> **Archived 2026-12-09** — history, not current. Current: [`ADR 0003`](../../../adr/0003-finished-plans-are-archived.md), [`share/planner/plan-folder.md`](../../../../share/planner/plan-folder.md), [`skills/documentation-pass/SKILL.md`](../../../../skills/documentation-pass/SKILL.md), [`skills/merge-pr/SKILL.md`](../../../../skills/merge-pr/SKILL.md), [`README.md`](../../../../README.md). Still open: https://github.com/Levezze/devkit/issues/93

# Document lifecycle — PRD

Updated: 2026-12-09
Up: [README](README.md)

## §1.1 Problem and why now
*updated 2026-12-09*

devkit writes working documents (discussion docs, plan folders) and never ends them. A completed plan stays in the tree with its designs, transcript and decisions as they were when they were written, and an agent that greps the repository months later reads them as current. The design docs of a long plan go stale while it is still open, because the build changes things the design said. Two skills write ADRs by different rules. It came up on 2026-12-08, deciding whether to commit this session's discussion doc.

## §1.2 Who
*updated 2026-12-09*

- **The developer** plans with agents, reads the documents, and decides scope and "done".
- **A coding agent arriving later**, in a fresh session, searches the repository before it changes anything.
- **An agent in the middle of a long plan** reads the designs of slices that already shipped.
- **The planning and building skills** (`plan-feature`, `plan-implementation`, `implement`, `merge-pr`, `documentation-pass`, `discussion-doc`) write and update the working documents.
- **The agent whose merge completes a plan** runs the close-out: the documentation pass and the move to `_archive/`.

## §1.3 User stories
*updated 2026-12-09 · revised from §3.1.9 — archive folder and close-out PR, D-19, D-20*

- **US-1** — As a coding agent arriving later, when a search hits a finished plan, I want its path to say `_archive/` and its first line to link the current docs, so I don't act on its stale text.
- **US-2** — As the developer, when the merge that completes a plan lands, I want a close-out PR to bring the feature's docs (guides, READMEs, explanations, contracts) up to date and move the plan to history without waiting on me, and, when the last-numbered slice merges before the others, to be told which are still open, so the documentation follows the code and nothing is left for later.
- **US-3** — As an agent in the middle of a long plan, when I read a finished slice's design, I want an *As built* note wherever the build changed it, so I don't build on a design the implementation changed.
- **US-4** — As the developer, when I ask for a discussion to be written up, I want it kept local unless it becomes a plan, so the repository doesn't fill up with conversation records.
- **US-5** — As the developer, while a plan is grilled, I want to be told which decisions deserve an ADR, and have the PR that builds each one write it, by one rule for when, where and how, so ADRs record decisions we actually argued, as built.
- **US-6** — As any agent, I find in my standing instructions and in the skills which documents are current truth, that anything under `_archive/` is history and stays out of searches for current behavior, and how to check a live plan's status, so I weigh plan text correctly.
- **US-7** — As the developer, when an agent writes or updates a document for me to read, I want a clickable link to it in the chat, so I open it in one click instead of hunting for a path.

## §1.4 Outcome
*updated 2026-12-09 · revised from §3.1.9 — close-out PR after the last slice, D-20*

- After the merge that completes a plan, `merge-pr` starts the close-out PR: a full documentation pass, any `ADR: yes` ADR not yet written, the move to `_archive/<slug>/` with an `Archived` line atop each file, links repointed, and open P-n and Q-n filed as one follow-up issue. When the last-numbered slice merges first, it tells whoever it reports to which slices are open. `/documentation-pass --close <plan>` starts a close-out by hand (US-1, US-2).
- `/implement` writes *As built* notes when a slice completes; both planners say so (US-3).
- `discussion-doc` keeps a standalone document local by default and folds it into a plan when one starts (US-4).
- The planners' grill marks ADR-worthy decisions; `/implement` writes each ADR in the PR that builds it, with a self-contained origin line; `documentation-pass` and its subagent follow `domain-modeling`'s ADR bar, path and format (US-5).
- The reading line is in `claude/devkit-workflow.md` and in the skills that read plans (US-6).
- The planners, the shared planner files and `discussion-doc` say to link every document the agent writes or asks the user to read (US-7).
- devkit's own completed plans sit under `docs/plans/_archive/` (D-18), and an ADR records why finished plans are archived, not deleted (D-13). `npm test` is green, with tests pinning each of the above.

## §1.5 Scope
*updated 2026-12-09 · revised from §3.1.2 — merge-pr runs the close-out, D-20*

In: `discussion-doc`, `documentation-pass` and its `documentation-scholar` agent, `domain-modeling`'s ADR files, `implement`, `merge-pr` step 11's close-out and `afk-merge`'s line for it, `pr-review`'s reading line, the root `README.md` link, the shared planner files, both planners' SKILL.md and templates, `claude/devkit-workflow.md`, moving devkit's completed plans, `docs/adr/0003`, tests.

Out: tracker workflows and Jira (repointing a tracker item's link to an archived plan is in, D-23); consult-peers (P-1); syncing docs to external tools (followed from each repo's own instructions).
