> **Archived 2026-12-11** — history, not current. Current: [`skills/discussion-doc/SKILL.md`](../../../../skills/discussion-doc/SKILL.md). Still open: [#112](https://github.com/Levezze/devkit/issues/112)

# Live discussion doc — PRD

Updated: 2026-12-11
Up: [README](README.md)

## §1.1 Problem and why now
*updated 2026-12-11*

In a planning session in another repository (2026-12-10), a `/consult-peers` run and a `/plan-feature` opening put three long turns of material into the chat: two consolidated peer answers, an options comparison, a draft start card and ten or more questions. The developer had nothing to read beside the chat and no indexes to answer against, so the conversation stalled until they asked for a document. The skills state the principle but no step calls it: nothing writes a document before the start card, a consult answer is a chat message, `discussion-doc` triggers only on request, and its main-checkout rule collides with a worktree harness that blocks writes outside the worktree.

## §1.2 Who
*updated 2026-12-11*

- **The developer** reads the material beside the chat (an IDE, the desktop app's file pane) and answers by index.
- **The agent running a planner or a consult** writes the document and the questions.
- **The agent cleaning up after a merge** (`merge-pr`) removes merged worktrees.

## §1.3 User stories
*updated 2026-12-11*

- **US-1** — As the developer, when a planning conversation or a consult starts producing material, I want a document opened at the first substantive message without my asking, and kept updated, so I can read beside the chat and answer by index.
- **US-2** — As the developer, when the agent asks me something, I want the question to cite one or more indexes and quote the lines it means, the document to open with a *Start here* section listing every pending question linked to its section, and sections to link to each other, so I find what waits on me.
- **US-3** — As the developer, when a planner runs before its card is approved, I want the survey, the scale round and the card in a document whose rounds are kept verbatim, folded into the plan when I approve, with question ids unchanged, so nothing is lost or written twice.
- **US-4** — As the developer, when `/consult-peers` answers, I want the answer written into the open document, or a new one when it is long or has questions for me, so a consult doesn't land only in the chat.
- **US-5** — As the developer working in a worktree session, I want the document in the worktree, where the harness lets the agent write and my file pane can open it, and moved to the main checkout before the worktree is removed, so it is readable and not lost.
- **US-6** — As an agent in any synced harness (Claude Code, Codex, Cursor, Antigravity), I want one trigger rule and one template, so every planning session yields a document of the same shape.

## §1.4 Outcome
*updated 2026-12-11*

- `discussion-doc` has a *When to open one* step and its description names the unasked trigger (US-1, US-6).
- The template's first section is `.1 Start here` with a pending-questions table; *In the conversation* allows several indexes; *Links* covers links between sections of one document (US-2).
- `share/planner/opening.md` writes a standalone doc and transcript before the card and folds them in on approval (US-3).
- `consult-peers` §5 writes its answer into an open doc, or opens one when long or holding questions (US-4).
- `discussion-doc` *Where it lives* makes the worktree the home in a worktree session, and `merge-pr` moves a kept worktree's discussion docs to the main checkout (US-5).
- `npm test` pins each rule (US-1 to US-6).

## §1.5 Scope
*updated 2026-12-11*

- **In:** skill prose in `discussion-doc` (SKILL.md, template), `share/planner/opening.md`, `share/planner/rounds.md`, `consult-peers` §5, `merge-pr` cleanup prose; their tests.
- **Out:** changes to `merge-pr`'s cleanup shell block; a harness that deletes a worktree on its own (not ours to control; the doc then goes with it, and the agent says so when it opens one there).
