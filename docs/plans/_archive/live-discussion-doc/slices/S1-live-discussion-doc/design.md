> **Archived 2026-12-11** — history, not current. Current: [`skills/discussion-doc/SKILL.md`](../../../../../../skills/discussion-doc/SKILL.md). Still open: [#112](https://github.com/Levezze/devkit/issues/112)

# S1 live-discussion-doc — Design

Updated: 2026-12-11
Slice: [`slice.md`](slice.md) · walkthrough: none (no unit in Walk scope) · PRD: [`../../prd.md`](../../prd.md)

Tier: standard   (the deepest tier among the units in §3.1.9)

## §3.1.1 Goal and stories
*updated 2026-12-11*

Make the live discussion document a step the agent takes, not a principle it may skip (US-1 to US-6). Each acceptance check is a test in `test/discussion-doc.test.mjs` (§3.1.8).

## §3.1.2 Files
*updated 2026-12-11*

- `skills/discussion-doc/SKILL.md` — changed: description, new *When to open one*, *Where it lives* worktree rule (replaces "never in a worktree"), *Folded into a plan* pre-card transcript and Q-ids, *Links* within a doc, *Readable by default* claim tags, *In the conversation* several indexes and the *Start here* table.
- `skills/discussion-doc/template.md` — changed: `.1 Summary` → `.1 Start here`.
- `share/planner/opening.md` — changed: §1 writes the standalone doc from the first step; the approval step folds it in.
- `share/planner/rounds.md` — changed: a question cites one or more §s; pre-card rounds go to the doc's transcript.
- `skills/consult-peers/SKILL.md` — changed: §5 gets a *Where the answer goes* paragraph (separate from the advisor wording a parallel fix edits).
- `skills/merge-pr/SKILL.md` — changed: cleanup prose names the move of discussion docs to the main checkout and the rerun. The shell block is unchanged.
- `test/discussion-doc.test.mjs` — changed: the main-checkout test becomes the worktree-home test (a contract change, D-9); new pins per §3.1.8.

## §3.1.3 Types
*updated 2026-12-11*

N/A: prose only.

## §3.1.4 Functions and utilities
*updated 2026-12-11*

Reused: `syncSkillMetadata(root, { apply: true })` from `src/skill-sync.js` regenerates `openai.yaml` without touching installed links.

## §3.1.5 Refactors first
*updated 2026-12-11*

None.

## §3.1.6 Reuse vs build
*updated 2026-12-11*

The fold rule (*Folded into a plan*) and the cleanup's keep rule for discussion docs (`merge-pr` step, `**/discussions/**/*.md`) already exist; this slice calls them from named steps rather than adding new machinery.

## §3.1.7 Data
*updated 2026-12-11*

N/A.

## §3.1.8 Tests
*updated 2026-12-11*

Prose pins in `test/discussion-doc.test.mjs`, written red first:

- description names the unasked trigger; *When to open one* names planning, a consult, a long answer and questions, and the first substantive message (US-1, US-6);
- template `.1 Start here` with a pending-questions table header (US-2);
- *In the conversation* says one or more indexes; *Links* says sections link within a document; claim tags optional (US-2);
- `opening.md` writes a standalone doc and transcript before the card and folds them in with Q-ids unchanged (US-3);
- `consult-peers` §5 writes into an open doc once every reading is back, or opens one (US-4);
- *Where it lives* makes the worktree the home and says so; `merge-pr` moves discussion docs to the main checkout and reruns (US-5).

## §3.1.9 Units
*updated 2026-12-11*

| Unit | Goal | Stories | Depends on | Tier | HITL/AFK |
|---|---|---|---|---|---|
| U1.1 | `discussion-doc`: trigger step and description, worktree home, several indexes, links within a doc, claim tags, `Start here` template | US-1, US-2, US-5, US-6 | — | standard | AFK |
| U1.2 | `opening.md` and `rounds.md`: pre-card doc and transcript, folded on approval | US-3 | U1.1 | standard | AFK |
| U1.3 | `consult-peers` §5: the answer goes into the doc | US-4 | U1.1 | standard | AFK |
| U1.4 | `merge-pr`: move kept discussion docs to the main checkout, then rerun the cleanup | US-5 | U1.1 | standard | AFK |

Built: U1.1, U1.2, U1.3, U1.4

*As built:* U1.3 and U1.4 name the `discussion-doc` skill instead of linking its file, since a link would make it a file every manual install of `consult-peers` or `merge-pr` must carry. `claude/devkit-workflow.md` and `README.md` also say a doc opens unasked.

*As built (review round 1, PR #108):* the opening writes into the discussion doc already open (a consult's, or one the user points at) before starting a new one, and its scale round takes the next free Q-ids. `merge-pr` also moves the docs of the session's own merged worktree, finds the main checkout by the guarded rule, moves whole folders, and moves nothing when the repository has no main checkout. `consult-peers` §5 places the answer one level down in a plan folder and falls back to the chat without `discussion-doc`. `grilling`, `diagnosing-bugs` and `pseudocode` open a doc by *When to open one* instead of only on request. A committed transcript writes local file links relative to the repository root.

*As built (review round 2, PR #108):* `merge-pr` moves the session's own worktree's docs last, after the close-out and the report, and never runs the cleanup block again from that worktree; for any other kept worktree it runs the block again only when every file under its `discussions/` folders moved, and otherwise keeps it and names what stayed. `consult-peers` keeps the session file's path in the chat, never in the doc. A committed transcript writes local file links relative to its own folder. A consult opens a doc only when its answer is long or holds questions, and only the current plan's folder counts as the open doc.

*As built (review round 3, PR #108):* a discussion file whose name is taken in the main checkout moves under a free name (`<name>.from-<branch>`), and a folder's Markdown moves last with a stop at the first failed move, so a partial move still leaves Markdown that keeps the worktree. Q-3 asks the user whether to keep that rule; refinements of it are deferred to issue #111.

## §3.1.10 PRD and slice delta
*updated 2026-12-11*

None: the PRD and `slice.md` were written in this session from the design.
