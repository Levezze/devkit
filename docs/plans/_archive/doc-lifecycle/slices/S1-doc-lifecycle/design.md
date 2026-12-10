> **Archived 2026-12-09** — history, not current. Current: [`ADR 0003`](../../../../../adr/0003-finished-plans-are-archived.md), [`share/planner/plan-folder.md`](../../../../../../share/planner/plan-folder.md), [`skills/documentation-pass/SKILL.md`](../../../../../../skills/documentation-pass/SKILL.md), [`skills/merge-pr/SKILL.md`](../../../../../../skills/merge-pr/SKILL.md), [`README.md`](../../../../../../README.md). Still open: https://github.com/Levezze/devkit/issues/93

# S1 doc-lifecycle — Design

Updated: 2026-12-09
Slice: [`slice.md`](slice.md) · walkthrough: none (no unit in Walk scope) · PRD: [`../../prd.md`](../../prd.md)

Tier: standard

## §3.1.1 Goal and stories
*updated 2026-12-09 · revised from R-13 — close-out PR after the last slice, D-20*

Give devkit's working documents an end, in prose across the skills, with tests pinning each rule. A plan stays current while it is built (US-3). ADRs are chosen in the grill and written by the PR that builds each decision (US-5). After the merge that completes a plan, a close-out PR runs a full documentation pass and moves the plan to an `_archive/` folder as history (US-1, US-2). Standalone discussion docs stay local (US-4). Every agent is told what is current (US-6), and every document is linked in the chat (US-7). devkit's own completed plans move first (D-18), and an ADR records the archive rule (D-13).

## §3.1.2 Files
*updated 2026-12-09 · revised from R-13 — archive naming and close-out owner, D-19, D-20*

- `skills/domain-modeling/ADR-FORMAT.md`: changed. The `Origin:` line (D-15); the one rule other skills point at (D-7).
- `skills/documentation-pass/SKILL.md`: changed. ADR rules point at `domain-modeling`'s (D-7). A new *Close a plan* mode, `--close <plan>`, run by `merge-pr` or by hand: the close-out PR on a fresh branch, with a full pass over the feature and no approval step, edits listed in the PR body, external sync from the repo's own instructions; missing `ADR: yes` ADRs written, no new ones proposed beyond a list (D-28); open P-n and Q-n filed as one issue (D-28); then the archive move, `Archived` lines and repointed links (D-20, D-22, D-23, D-29). Run on its own without `--close`, it keeps its approval step.
- `claude/agents/documentation-scholar.md`: changed. Its ADR template and threshold replaced by a pointer to `ADR-FORMAT.md` and the three-part bar (D-7).
- `share/planner/numbering.md`: changed. A D-n row carries an `ADR` cell (D-16, D-21).
- `share/planner/rounds.md`: changed. The grill applies the ADR bar to each new D and asks with it (D-16); every document a round or card cites is linked outside code blocks (D-10).
- `share/planner/plan-folder.md`: changed. A plan is kept current while built (D-5, D-12). *Archiving a plan*: who closes it (the merge that completes it, D-20), the `_archive/` path and the `docs` section's `Archive:` line (D-19, D-29), the `Archived` line (D-22), repointed links (D-23), hosted and `docs: none` plans (D-24); the reading line (D-14, D-27).
- `share/planner/opening.md`: changed. The MAP card is followed by a link line (D-10).
- `skills/plan-implementation/templates/README.md`: changed. §0.5 table gains the `ADR` column (D-21).
- `skills/plan-implementation/SKILL.md`: changed. Step 1 adds an ADR unit for each `ADR: yes` D the slice implements; step 3 marks ADR-worthy Ds; link documents; a plan stays current while built (D-5, D-10, D-12, D-16).
- `skills/plan-feature/SKILL.md`: changed. The same lines for its grill and links, and that a plan stays current while built (D-5, D-12).
- `skills/implement/SKILL.md`: changed. §1: the reading line (D-27). §3: a blocker question that becomes a big D asks the ADR question with it; AFK writes and reports (D-16). §5 closing commit: *As built* notes when the slice completes (D-12); the PR body and report say whether this slice's merge completes the plan, so the close-out follows it (D-20).
- `skills/merge-pr/SKILL.md`: changed. Step 11: the **Roadmap row** block grows into a **Plan state** block (§3.1.4); when the merge completed the plan, start the close-out; when the last-numbered slice merged with others open, report them (D-20).
- `skills/afk-merge/SKILL.md`: changed. One line: a merge that completes a plan is followed by the close-out PR's own `/afk-merge` run (D-20).
- `skills/pr-review/SKILL.md`: changed. The reading line where it reads plan intent (D-27).
- `skills/discussion-doc/SKILL.md`: changed. A standalone document is kept local by default (D-4, D-25); folded into a plan when a planner starts from it (D-26); link every document (D-10); the reading line (D-27).
- `claude/devkit-workflow.md`: changed. The reading line (D-14, D-19).
- `docs/adr/0003-finished-plans-are-archived.md`: added. The ADR for D-13 (`ADR: yes`), with its `Origin:` line.
- `docs/plans/{consult-peers,discussion-docs,review-followups,review-loop,skill-workflow}/` → `docs/plans/_archive/<slug>/`: moved, each file with its `Archived` line (D-18).
- `docs/plans/doc-lifecycle/README.md`: changed. Its `Up:` link follows the move.
- `README.md` (repository root): changed. Its link to `docs/plans/skill-workflow/` follows the move (U1.9).
- Tests: `test/doc-lifecycle.test.mjs` added; `test/discussion-doc.test.mjs`, `test/review-followups.test.mjs` (a path in a comment), and any test pinning changed wording, changed.

`share/planner/resume.md` is no longer changed: nothing resumes a close-out; the merge that completes the plan starts it (D-20).

## §3.1.3 Types
*updated 2026-12-09 · revised from R-13 — `Archived` line, D-19, D-22*

Three text contracts, each pinned by a test:

- **The `ADR` cell.** README §0.5 becomes `| ID | Decision | Argued in | Date | ADR |`, the last cell `yes` or empty. A table without the column reads as no ADR. Nothing parses §0.5 today (checked), so the column breaks no reader.
- **The `Archived` line.** The first line of each file in an archived plan, above its title: `> **Archived YYYY-MM-DD** — history, not current. Current: <links to the ADRs and docs the plan produced, or "the code">`.
- **The `Origin:` line.** In an ADR, under its text: `Origin: <plan path> D-n — <one-line summary of the decision>`.

## §3.1.4 Functions and utilities
*updated 2026-12-09*

One extended: `merge-pr` step 11's **Roadmap row** block, which today prints only the merged slice's status (`roadmap: S<n> <status>`), also prints the plan state from the same §0.3 table: `last: S<m>` (the highest-numbered slice not `dropped`), `open: <slice IDs not done or dropped | none>`, and `plan: complete` when none are open. Its existing output line stays as it is, so callers that read it keep working. Reused: the `.git/info/exclude` block from `opening.md` §4 for local discussion docs.

## §3.1.5 Refactors first
*updated 2026-12-09*

None.

## §3.1.6 Reuse vs build
*updated 2026-12-09*

Everything reuses what devkit has: `git mv`, the exclude block, `documentation-pass` and its `documentation-scholar` subagent, `/pr` and the review loop for the close-out PR, `gh issue edit` for repointing an issue's links. No new tool.

## §3.1.7 Data
*updated 2026-12-09 · revised from R-13 — `_archive/`, D-19*

The one data move is U1.9: five completed plans move under `docs/plans/_archive/`. History follows with `git mv`; the paths that name them are a comment in `test/review-followups.test.mjs`, this plan's `Up:` line and the root `README.md` (line 316, `docs/plans/skill-workflow/`); U1.9 repoints them all by a search for each old path. Two of the five have stale §0.1 text: `review-loop` still says "PR open" with P-1–P-3 parked, and `skill-workflow` says "review and merge G" though G merged (#47). Both are finished (their PRs merged); the `Archived` line marks them, and review-loop's P-1–P-3 go into one follow-up issue (D-28).

## §3.1.8 Tests
*updated 2026-12-09 · revised from R-13 — close-out in merge-pr and documentation-pass, D-20*

Wording pins in `test/doc-lifecycle.test.mjs`, one `describe` per unit, each written first and failing before its unit is built:

- ADR rule: `documentation-pass` and the scholar name `domain-modeling`'s `ADR-FORMAT.md` and no other ADR directory or template; `ADR-FORMAT.md` defines `Origin:` (US-5).
- Grill: `rounds.md` applies the bar to each new D; the README template's §0.5 has the `ADR` column; `plan-implementation` step 1 adds an ADR unit (US-5).
- implement: *As built* notes at slice completion; the ADR question with a big build-time D; on the last slice, the close-out named as following the merge (US-3, US-5).
- documentation-pass *Close a plan* mode: `--close <plan>`; no approval step; edits in the PR body; external sync from repo instructions; missing `ADR: yes` ADRs; open P-n and Q-n in one issue; the archive move, `Archived` lines and repointed links; standalone keeps approval (US-1, US-2).
- merge-pr step 11, behaviour: the **Plan state** block run against fixture READMEs prints `last:`, `open:` and `plan: complete` correctly (one slice; out-of-order finishes; a `dropped` last slice; no §0.3 table), and its `roadmap:` line is unchanged. Wording: a completed plan starts the close-out; the last-numbered slice with others open reports them (US-1, US-2).
- plan-folder *Archiving a plan*: `_archive/`, the `Archive:` line, the `Archived` line, repointing, hosted and `docs: none`; plan-folder and both planners say a plan stays current while built (US-1, US-3).
- discussion-doc: local by default through the exclude block; folded into a plan; links (US-4, US-7).
- Planners and shared files: link every document outside code blocks; MAP card link line (US-7).
- Reading line in `claude/devkit-workflow.md` and the skills D-27 names, including leaving `_archive/` out of searches (US-6).
- The repository itself: no plan folder outside `_archive/` has §0.1 *Step* `complete`; every file under `docs/plans/_archive/` starts with an `Archived` line; `docs/adr/0003` has an `Origin:` line (D-13, D-18).

`npm test` green is the gate.

## §3.1.9 Units
*updated 2026-12-09 · as built; revised from R-13 — close-out moved to merge-pr and documentation-pass, ADR unit added, D-20, D-13*

```mermaid
flowchart TD
  U1["U1.1 one ADR rule"] --> U2["U1.2 grill marks ADRs"]
  U2 --> U3["U1.3 implement: as built, ADRs"]
  U5["U1.5 plan-folder: archiving a plan"] --> U4["U1.4 documentation-pass --close"]
  U1 --> U4
  U4 --> U6["U1.6 merge-pr plan state + close-out"]
  U7["U1.7 discussion-doc local + links"]
  U5 --> U8["U1.8 reading line + links in planners"]
  U5 --> U9["U1.9 archive devkit's completed plans"]
  U1 --> U10["U1.10 ADR 0003: plans are archived"]
```

The ADR rule and the archiving rule come first; `documentation-pass` uses both, and `merge-pr` starts it. The discussion-doc change, the reading line, the move and the ADR stand on their own.

| Unit | Goal | Stories | Depends on | Tier | HITL/AFK |
|---|---|---|---|---|---|
| U1.1 | One ADR rule: `ADR-FORMAT.md` gains `Origin:`; `documentation-pass` and `documentation-scholar` point at it | US-5 | — | standard | AFK |
| U1.2 | The grill marks ADR-worthy Ds (`rounds.md`, `numbering.md`, README template's `ADR` column); `plan-implementation` step 1 adds an ADR unit per `ADR: yes` D; `plan-feature` says the same | US-5 | U1.1 | standard | AFK |
| U1.3 | `/implement`: *As built* notes at slice completion; the ADR question with a big build-time D, AFK writes and reports; the PR body and report say whether this slice's merge completes the plan | US-3, US-5 | U1.2 | standard | AFK |
| U1.4 | `documentation-pass --close <plan>`: the close-out PR on a fresh branch; full pass, no approval, edits in the PR body, external sync from repo instructions; missing `ADR: yes` ADRs; open P-n and Q-n filed as one issue; then the archive move, `Archived` lines, repointed links; standalone keeps approval | US-1, US-2 | U1.1, U1.5 | standard | AFK |
| U1.5 | `plan-folder.md` *Archiving a plan*: the merge that completes the plan starts it; `_archive/` and the `Archive:` line; the `Archived` line; repointed links; hosted and `docs: none`; a plan kept current while built, said also in both planners' SKILL.md | US-1, US-3 | — | standard | AFK |
| U1.6 | `merge-pr` step 11: the **Plan state** block (§3.1.4); a merge that completes the plan starts the close-out, once no close-out PR is open and the plan isn't archived; the last-numbered slice merging with others open reports them to whoever it reports to; `afk-merge` gives the close-out PR its own run | US-1, US-2 | U1.4 | standard | AFK |
| U1.7 | `discussion-doc`: local by default through the exclude block; folded into a plan when a planner starts from it; link every document | US-4, US-7 | — | standard | AFK |
| U1.8 | The reading line (`_archive/` is history, left out of searches for current behavior) in `claude/devkit-workflow.md` and the skills D-27 names; planners and shared files link every document, the MAP card with a link line | US-6, US-7 | U1.5 | standard | AFK |
| U1.9 | Move devkit's five completed plans to `docs/plans/_archive/`, each file with its `Archived` line; repoint the links to them (root `README.md` included); file review-loop's P-1–P-3 as one follow-up issue | — (D-18) | U1.5 | standard | AFK |
| U1.10 | `docs/adr/0003-finished-plans-are-archived.md`: why finished plans are archived as history rather than deleted or left in place, with its `Origin:` line | — (D-13, `ADR: yes`) | U1.1 | standard | AFK |

*As built:* U1.3 — the PR body's new `Close-out:` line lives in `skills/implement/pr-body.md`, which §3.1.2 didn't list.
*As built:* U1.6 — the block keeps its name, **Roadmap row**, rather than becoming *Plan state*, so the tests and callers that find it by name keep working; it gained the `last:`, `open:` and `plan:` lines. `src/packages.js` now installs `documentation-pass` with `merge-pr`, `domain-modeling` with `documentation-pass`, `implement` and `plan-implementation`, and `share/planner` with `documentation-pass` and `discussion-doc`; `test/setup-skills.test.mjs`'s merge-pr install list grew to match.
*As built:* U1.8 — the reading line got its own section in `plan-folder.md`, *Reading a plan*; `opening.md` §1 also points a planner at folding a discussion doc in.
*As built:* U1.9 — no relative link in the five plans pointed outside them, so only the root README, a test comment and this plan's `Up:` line were repointed. Merged PR bodies and follow-up issues that name the old paths are history and were left as written: D-23 repoints a plan's own view links, and these plans had none. Their open items were filed as #89 and #90.

Built: U1.1, U1.2, U1.3, U1.5, U1.4, U1.6, U1.7, U1.8, U1.9, U1.10

## §3.1.10 PRD and slice delta
*updated 2026-12-09*

- `prd.md` §1.2: the close-out subagent replaced by the agent that merges the last slice (D-20).
- `prd.md` §1.3: US-1 and US-6 say `_archive/` (D-19); US-2 rewritten for the close-out PR after the last slice, and being told about open slices (D-20).
- `prd.md` §1.4: the close-out outcome rewritten (D-20); the ADR for D-13 added.
- `prd.md` §1.5: `merge-pr` step 11 runs the close-out instead of reporting it.
- `slices/S1-doc-lifecycle/slice.md`: *What to build* and the close-out and archive criteria rewritten (D-19, D-20); *Tier* final.
- Cold read (10 findings) → D-20 refined (the merge that completes the plan starts the close-out; no waiting), D-28, D-29; §3.1.2, §3.1.4, §3.1.7, §3.1.8 and U1.3–U1.6, U1.9 revised; `prd.md` §1.2, §1.4, §1.5 and `slice.md` criteria 1–2 follow.
- No story moved between slices; S1 is the only slice, and every US-n is carried by a unit above.
