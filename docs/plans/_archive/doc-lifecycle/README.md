> **Archived 2026-12-09** — history, not current. Current: [`ADR 0003`](../../../adr/0003-finished-plans-are-archived.md), [`share/planner/plan-folder.md`](../../../../share/planner/plan-folder.md), [`skills/documentation-pass/SKILL.md`](../../../../skills/documentation-pass/SKILL.md), [`skills/merge-pr/SKILL.md`](../../../../skills/merge-pr/SKILL.md), [`README.md`](../../../../README.md). Still open: https://github.com/Levezze/devkit/issues/93

# Document lifecycle

Updated: 2026-12-09
Up: [discussion-docs](../discussion-docs/README.md), which made the discussion-doc skill this plan gives an end

Working documents (discussion docs and plans) get an end. A plan stays current while it is built. When its last slice merges, a close-out PR brings the feature's docs up to date and moves the plan to an `_archive/` folder as history. ADRs are chosen in the grill and written by the PR that builds each decision. Discussion docs stay local unless they become a plan. One ADR rule for every skill, and one reading rule for every agent.

## §0.1 Where we are
*updated 2026-12-09*

- **Step:** archived, 2026-12-09
- **Next action:** merge S1. Its merge completes the plan, so `/merge-pr` starts the close-out PR (`/documentation-pass --close`, D-20), which archives this plan.
- **Waiting on:** nothing
- **Slices still needing a design:** none
- **Views:** none (tracking and publish are default)

## §0.2 Card
*updated 2026-12-09*

```
PLAN  doc-lifecycle                            feature · size M (guess)
─────────────────────────────────────────────────────────────────────────────
Route      plan-implementation
Due        none
Repos      devkit                                 (from: request)
Exists     plan end state (§0.1 Step: complete); two conflicting ADR rules
           (domain-modeling vs documentation-pass); no close-out; maps
           already kept local through .git/info/exclude

Docs       docs/plans/doc-lifecycle/   (detected: docs/plans/ in this repo)
Tracking   none
Publish    plan folder only
Review     deep: none · standard: all (instruction files) · light: none
           security floor on every tier
Walk       deep units
Estimates  off

Ends when  design (+ walkthrough) written → PRD delta → views updated
```

## §0.3 Roadmap
*updated 2026-12-09*

```mermaid
flowchart TD
  subgraph now["Now · no date"]
    S1["S1 doc-lifecycle"]
  end
```

One slice, S1, in the Now bucket with no date.

| Slice | Bucket | Stories | Blocked by | Status | Tracker | Published |
|---|---|---|---|---|---|---|
| S1 doc-lifecycle | Now | US-1, US-2, US-3, US-4, US-5, US-6, US-7 | — | done | | |

## §0.4 Frozen scope
*updated 2026-12-09*

| ID | Not before | Why |
|---|---|---|

## §0.5 Decisions
*updated 2026-12-09*

| ID | Decision | Argued in | Date | ADR |
|---|---|---|---|---|
| D-1 | The card in §0.2. Started as `plan-implementation` (R-1); rerouted to `plan-feature` with four slices (R-4); back to `plan-implementation` with one slice (R-5). | §0.2, R-1, R-4, R-5 | 2026-12-09 | |
| D-2 | One slice, one PR. The change is markdown in skills and shared planner files; splitting it by topic would multiply review loops without making any review smaller. | R-4 | 2026-12-09 | |
| D-3 | The skill keeps its name, `discussion-doc`. The planners use its format; a plan's own files (README, PRD, slices, designs, level-down documents) are that plan's discussion, with no separate discussion tree beside them. (agent's call, both peers) | R-3 | 2026-12-09 | |
| D-4 | Working documents are temporary. A standalone discussion doc stays local by default, kept out of git the way context maps are. When it becomes a plan, it is folded into the plan. A plan is committed while it is live, because worktrees and other agents need it on the default branch, and is deleted from the tree at close; git history keeps it. *(Deletion at close superseded by D-13: closed plans are kept as history.)* | R-3, R-4 | 2026-12-09 | |
| D-5 | When a slice's PR completes the slice but not the plan, `/implement` brings the plan up to date in that PR: the slice's design doc describes what was built, with the PR's deviations folded in, and a changed decision gets its own D-n. Both planners state this too. | R-4 | 2026-12-09 | |
| ~~D-6~~ | ~~`documentation-pass` owns the close-out. When a plan's last slice merges, a fresh subagent compares the plan, the merged PRs' deviations and the code, and proposes ADRs, glossary terms and guide edits, each with a reason. The agent decides and presents them to the user, unless the run is explicitly full AFK; they land through a reviewed PR like everything else. Then links into the plan become permalinks and the plan folder is deleted.~~ Superseded by D-16 and D-17. | R-1 (Q-8), R-3, R-4 | 2026-12-09 | |
| D-7 | One ADR rule for every skill: `domain-modeling`'s three-part bar, `docs/adr/`, and `ADR-FORMAT.md`. `documentation-pass` and its subagent follow it instead of their own threshold, path and template. (agent's call, both peers) | R-3 | 2026-12-09 | |
| D-8 | The reading rule (code, tests, guides and ADRs are current truth; a live plan records intent, and its §0.1 and §0.3 say what is built) goes in the installed workflow section and is stated in the skills that read plans. | R-1 (Q-6) | 2026-12-09 | |
| D-9 | No separate `Planning: closed` marker. A live plan already has §0.1 *Step*; a closed plan is marked by its path and a header line (D-13), not deleted. Supersedes the marker proposed with Q-5. (agent's call, both peers) | R-3 | 2026-12-09 | |
| D-10 | Every document a planner or `discussion-doc` writes or asks the user to read is linked in the chat as a clickable markdown link with its absolute path, `[name](/abs/path)`, outside any code block, every time it is mentioned for reading: on creation, in the MAP and checkpoint cards (a link line after the card, since a path inside a code block can't be clicked), and in rounds that cite it. Stated in the `plan-*` skills, the shared planner files and `discussion-doc`. | R-6 | 2026-12-09 | |
| D-11 | The agent whose PR completes the plan closes it: the last one out locks the door. | R-7 | 2026-12-09 | |
| D-12 | When a slice completes, `/implement` adds an *As built* note to each unit of its design doc that the build changed, from the PR's deviations, instead of rewriting the design. Refines D-5. | R-7 | 2026-12-09 | |
| D-13 | Closed plans are kept as history. At close the plan folder moves to `docs/plans/closed/<slug>/`, so every search hit carries `closed/` in its path; each plan file gets one line at its top, `Closed <date> — history, not current. Current: <links to the ADRs and docs it produced>`; links that used the old path (in the repository, its issues and tracker items) are repointed at the moved plan, never at the current docs. Supersedes D-4's deletion clause. *(Path and line word: D-19.)* | R-7, R-8, R-9 | 2026-12-09 | yes |
| D-14 | The installed workflow section (`claude/devkit-workflow.md`, written into each agent's global instruction file) carries one line: anything under `docs/plans/closed/` is a historical plan, checked against the code before it is taken as fact. The skills that read plans say it too. Refines D-8. | R-8 | 2026-12-09 | |
| D-15 | An ADR makes sense on its own. Its origin line names the plan decision with a one-line summary of it, `Origin: <plan path> D-n — <summary>`, so an agent never needs to open the old plan. | R-8 | 2026-12-09 | |
| D-16 | ADRs are decided in planning. When the grill turns an answer into a D-n, it applies the ADR bar and marks the row `ADR: yes` in front of the user. The PR that implements the decision writes the ADR, from the D as it stands then, as one of the slice's units. A big decision made during the build comes to the user as a blocker question, and the ADR question with it; under full AFK the agent decides, writes the ADR and lists it in its final report. Supersedes D-6. | R-9, R-10 | 2026-12-09 | |
| ~~D-17~~ | ~~The PR that builds the plan's last open slice closes the plan in its closing commit: the move and header lines (D-13), and a full `documentation-pass` over the feature (guides, READMEs, explanations, contracts), its edits applied in the same PR without waiting and listed in the PR body. Nothing in this waits for the user: the PR goes through the usual `/pr-review` → `/fix-pr-review` → `/merge-pr` loop, `/afk-merge` included, and that review is the gate. External doc sync (Confluence and the like) follows the repo's own instructions. Run on its own, `/documentation-pass` keeps its approval step. When another slice is still in flight, the PR doesn't close the plan and its report names the slice whose PR will; `merge-pr`'s check after a merge reports a complete plan left unclosed. Supersedes D-6.~~ Superseded by D-20. | R-10, R-11 | 2026-12-09 | |
| D-18 | devkit's own completed plans move to `docs/plans/closed/` in this PR, with their header lines, as the first use of D-13. (agent's call, R-9; not objected) | R-9 | 2026-12-09 | |
| D-19 | Finished plans go to an `_archive/` folder. The default is beside the plans, `<parent>/_archive/<slug>/` (here `docs/plans/_archive/<slug>/`); a repo whose `docs` config names another archive place uses that. The line atop each file reads `Archived`. Agents leave `_archive/` out of searches for current behavior. Replaces `closed/` and `Closed` in D-13, D-14 and D-18. | R-12, R-13 | 2026-12-09 | |
| D-20 | The merge that completes the plan starts its close-out, in a separate PR: the last one out locks the door. After merging a slice, the merging agent reads the roadmap on the default branch. When every slice is `done` or `dropped`, no close-out PR is open and the plan is not archived, it opens the close-out PR on a fresh branch: a full `documentation-pass` over the feature (guides, READMEs, explanations, contracts), the move to `_archive/` with the `Archived` lines, and links repointed. When the merged slice is the plan's last (its highest-numbered slice not `dropped`) and others are still open, it tells whoever it reports to (the user, an orchestrator, or the agent that spawned it) which ones, and that the close-out follows the last of them; nothing waits, since that later merge starts it. Nothing in the close-out waits for the user: its edits are listed in the PR body, and the PR goes through the usual review loop. In an `/afk-merge` run it gets its own `/afk-merge` run; interactively it goes through `/pr-review` → `/fix-pr-review` → `/merge-pr` with the usual confirmation. `/documentation-pass --close <plan>` starts a close-out by hand. External doc sync (Confluence and the like) follows the repo's own instructions; run on its own, `/documentation-pass` keeps its approval step. Supersedes D-17; refines D-11. | R-13, cold read | 2026-12-09 | |
| D-21 | A D row marks an ADR in a fifth §0.5 column, `ADR`, `yes` or empty; a table without the column reads as no. (agent's call, R-12; not objected) | R-12 | 2026-12-09 | |
| D-22 | The `Archived` line is the first line of every file in an archived plan, a blockquote above the title: `> **Archived YYYY-MM-DD** — history, not current. Current: <links to the ADRs and docs it produced, or "the code">`. (agent's call, R-12; not objected) | R-12 | 2026-12-09 | |
| D-23 | Links to an archived plan are repointed at its new path, never at the current docs: in the repository by a search for the old path; in issues and tracker items through the link library's keys (`PRD`, `S<n>`, `plan tracker`), with `gh issue edit` or the tracker's tool. (agent's call, R-12; not objected) | R-12 | 2026-12-09 | |
| D-24 | A hosted plan gets the `Archived` line on its pages and is not moved; with `docs: none` there is nothing to archive. (agent's call, R-12; not objected) | R-12 | 2026-12-09 | |
| D-25 | A standalone discussion doc is kept local with `opening.md` §4's `.git/info/exclude` block, naming its folder; a place the user names follows the user's choice. (agent's call, R-12; not objected) | R-12 | 2026-12-09 | |
| D-26 | Folding a discussion doc into a plan: the planner carries its settled points into the PRD and §0.5, its open points into §0.6, and names it in the transcript's context line. The local doc is left for the user, never committed. (agent's call, R-12; not objected) | R-12 | 2026-12-09 | |
| D-27 | The reading line is stated in the installed workflow section, `plan-folder.md` (read by both planners and resume), `implement` §1, `pr-review` where it reads plan intent, and `discussion-doc`. (agent's call, R-12; not objected) | R-12 | 2026-12-09 | |
| D-28 | What the close-out does besides the docs: it writes any ADR marked `ADR: yes` that no PR wrote, and proposes no new ones (a decision it thinks deserves one is listed in the PR body and report). The `Archived` line's *Current* links are those ADRs and the docs the close-out edited; for a plan with no `ADR` column, the ADRs and docs that exist for the feature, else "the code". Each P-n still parked and Q-n still open is filed as one follow-up issue (where `tracking` says, else a GitHub issue), linked from the `Archived` line, so archiving buries nothing. (agent's call, cold read) | cold read | 2026-12-09 | |
| D-29 | A repo moves its archive with one line in its `docs` config section, `Archive: <path>`; the plan then goes to `<path>/<slug>/`. Without it, `_archive/` sits beside the plans (D-19). (agent's call, cold read) | cold read | 2026-12-09 | |

## §0.6 Open questions
*updated 2026-12-09*

| ID | Question | Asked in | Status |
|---|---|---|---|
| Q-5 | When does planning close? | R-1 | superseded by D-9, D-13, D-20 |
| Q-6 | Where does the reading rule go? | R-1 | → D-8 |
| Q-7 | What happens to a discussion doc inside a plan folder? | R-1 | → D-3, D-4 |
| Q-8 | Who decides which plan decisions become ADRs at close? | R-1 | → D-16 (the D-6 answer is superseded) |
| Q-9 | Close devkit's own completed plans in this PR? | R-1 | "yes", given for a banner; reframed as Q-10 now that closing means deleting |
| Q-10 | devkit's completed plans (`discussion-docs`, `review-loop` and others): run the new close-out on them inside this PR, or as the close-out's first real use after it merges? (blocker: false; recommended: after merge, as its own PR, so this PR's review covers the rule and that PR's review covers what it deletes) | opening | → D-18 |
| Q-11 | Does the ADR list hold the close-out's merge until the user has seen it? | R-8 | N/A: ADRs moved to planning (D-16) |
| Q-12 | Does the end-of-plan documentation pass wait for the user's approval? (asked as "Q-11" in R-10) | R-10 | → D-17: no waiting (kept in D-20) |
| Q-13 | How does a D row mark an ADR? (recommended: a fifth §0.5 column `ADR`, `yes` or empty; a table without it reads as no) | design §3.1.3 | → D-21 |
| Q-14 | Where does a closed plan go? (recommended: `closed/` inserted before the slug, `<parent>/closed/<slug>/`, so it works for `docs/plans/<slug>` and `<root>/<type>/<slug>` alike) | design §3.1.2 | → D-19: `_archive/` ("_archive is excellent") |
| Q-15 | Where does the `Closed` line go? (recommended: first line of every file in the plan, as a blockquote, above the title) | design §3.1.3 | → D-22 |
| Q-16 | How are links repointed? (recommended: in-repo by a search for the old path; issues and tracker items through the link library's keys (`PRD`, `S<n>`, `plan tracker`) with `gh issue edit` or the tracker's tool; always to the moved plan, never to the current docs) | design §3.1.2 | → D-23 |
| Q-17 | Hosted and `docs: none` plans? (recommended: hosted gets the `Closed` line on its pages and no move; `docs: none` has nothing to close) | design §3.1.2 | → D-24 |
| Q-18 | How is a standalone discussion doc kept local? (recommended: the `opening.md` §4 exclude block with the doc's folder path; a place the user names follows the user's choice) | design §3.1.4 | → D-25 |
| Q-19 | What does folding a discussion doc into a plan mean? (recommended: the planner carries its settled points into the PRD and §0.5, its open points into §0.6, and names it in the transcript's context line; the local doc is left for the user, never committed) | design §3.1.2 | → D-26 |
| Q-20 | Who closes a plan `merge-pr` reported unclosed? (recommended: `/plan-* resume`, whose step 6 runs the close-out on a branch and opens the PR through `/pr`, then the normal review loop) | design §3.1.2 | → D-20: the last slice owns the close-out, in its own PR; open slices are reported to whoever it reports to |
| Q-21 | Which skills state the reading line? (recommended: the installed workflow section, `plan-folder.md` (so both planners and resume), `implement` §1, `pr-review` where it reads plan intent, and `discussion-doc`) | design §3.1.2 | → D-27 |
| Q-22 | Should the "close-out PR already open / plan already archived" guard live only in `documentation-pass --close` step 1 (as built), or also in `merge-pr` step 11 before it starts the close-out (as design U1.6 put it)? (blocker: false; options: documentation-pass only / both) | pr-review, PR #91 | open |
| Q-23 | When `--close` repoints links to an archived plan, should it rewrite the `Origin:` line inside existing ADRs, or leave ADRs untouched? (blocker: false; options: repoint as a link-maintenance exception / leave ADRs alone; as built after review: left alone, under "never edit existing ADRs") | pr-review, PR #91 | open |
| Q-24 | Should `merge-pr`'s merged-worktree cleanup keep a worktree that holds a local standalone discussion doc (`docs/discussions/`)? (blocker: false; options: leave as is / add it to the keep-check) | pr-review, PR #91 | open |

## §0.7 Deferred on purpose
*updated 2026-12-09*

| ID | Topic | Why parked | Unblocks when |
|---|---|---|---|
| P-1 | `advisor` as a consult-peers peer for a Claude host | Raised during this plan's consult; a consult-peers change, not a document-lifecycle one. It sees the host's whole chat, so it is not an independent reading, and it needs an opt-in in the machine-only `consult-peers` section. | a follow-up issue or plan for consult-peers |

## §0.8 Documents
*updated 2026-12-09*

- `prd.md` — §1, user stories US-n
- `slices/S1-doc-lifecycle/slice.md` — what to build · `design.md` — §3.1 · `walkthrough.md` — §4.1
- `transcript.md` — every round, verbatim
- `*.map.md` — context maps of committed code, never committed
