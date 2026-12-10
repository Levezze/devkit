> **Archived 2026-12-09** — history, not current. Current: [`skills/discussion-doc/SKILL.md`](../../../../../../skills/discussion-doc/SKILL.md)

# S1 discussion-doc — Design

Updated: 2026-12-07

Slice: [`slice.md`](slice.md) · walkthrough: none (no unit in Walk scope) · PRD: [`../../prd.md`](../../prd.md)

Tier: standard

## §3.1.1 Goal and stories
*updated 2026-12-07*

Add one prose skill, `discussion-doc`, that owns how discussion documents are written and cited (US-1–US-4). The planners and three other skills point at it instead of restating format rules (US-5). Everything is prose apart from the installer's prerequisite list.

## §3.1.2 Files
*updated 2026-12-07*

- `skills/discussion-doc/SKILL.md` (D-4): added. When to use it, where the document lives, levels, the index, links, dates, readability, the chat convention, and what a calling skill keeps for itself.
- `skills/discussion-doc/template.md`: added. The one document template: header (title, key, `Updated:`, `Up:`/`Down:`), sections with date lines, where diagrams and pseudocode go.
- `skills/discussion-doc/agents/openai.yaml`: added, as every skill has.
- `share/planner/numbering.md`: changed. Planner documents are a discussion-doc set whose keys are the existing §0–§4; section dates follow the skill.
- `share/planner/rounds.md`: changed. A round's questions cite the § and quote the lines they mean; *Going back*'s marker shares the date line.
- `share/planner/plan-folder.md`: changed. Plan documents follow `discussion-doc` except the dates of `slice.md`, `transcript.md` and context maps (D-12); readable material has a home (D-15); a document below a § keys as that § plus a letter (D-17); `docs: none` writes every document to one local scratch folder (D-9, D-16).
- `share/planner/opening.md`: changed. Context maps are exempt from "link, don't paste" (D-10); `docs: none` creates no plan folder rather than nothing (D-9).
- `skills/write-a-prd/prd-template.md`, `skills/plan-feature/xl.md`: changed. The PRD and destination shapes carry `Updated:` and section date lines (D-12).
- `skills/write-a-prd/SKILL.md`, `skills/prd-to-issues/SKILL.md`: changed. `docs: none` writes the PRD and slices to the local scratch folder (D-16).
- `skills/implement/SKILL.md`, `skills/fix-pr-review/SKILL.md`: changed. One line each: a plan-file edit updates the section's date line and `Updated:` (D-18).
- `skills/plan-implementation/SKILL.md` step 5, `skills/plan-feature/SKILL.md` step 5, `skills/write-a-prd/publishing.md`: changed. `docs: none` wording says "no plan folder" / "no source file in a repo", so it agrees with the local copies (D-9).
- `claude/devkit-workflow.md`: changed. `/discussion-doc` joins the *any time* list.
- `skills/plan-implementation/templates/README.md`, `design.md`: changed. `Updated:` header line and the first section date lines.
- `skills/plan-implementation/SKILL.md`, `skills/plan-feature/SKILL.md`: changed. One line each: the documents and the conversation follow `discussion-doc`.
- `skills/pseudocode/SKILL.md`, `skills/grilling/SKILL.md`, `skills/diagnosing-bugs/SKILL.md`: changed. One line each: with a discussion document open, write into it and cite it (D-11). `grilling` and `diagnosing-bugs` name the skill rather than link it, so installing them doesn't bring it; the repo's install-closure tests require a linked sibling to come along.
- `src/packages.js`: changed. `discussion-doc` becomes a prerequisite of `plan-implementation`, `plan-feature` and `pseudocode`.
- `README.md`: changed. The skill table and the shared-docs line.
- `test/setup-skills.test.mjs`: changed. The planners and `pseudocode` bring `discussion-doc`.
- `test/discussion-doc.test.mjs`: added. Pins the skill's rules and the pointers to it, and checks that a dated heading still parses in `implement`'s §0.4 and `merge-pr`'s §0.3 readers.
- `test/implement-resume.test.mjs`, `test/fix-pr-review-blocks.test.mjs`: changed. A dated design doc still yields its units and `Built:` line; a dated README is still the §0.6 questions file.

## §3.1.3 Types
*updated 2026-12-07*

None.

## §3.1.4 Functions and utilities
*updated 2026-12-07*

The rules the skill states, and where the planners keep their documents. The plan README cites this section for D-5–D-8, D-10 and D-12–D-15; the rules also carry D-3, and D-4, D-11, D-16 and D-17 are in §3.1.2:

- **Levels** (D-3, D-14). Start with one document, key `1`. Add a level below when a part needs more detail than the reader of the level above wants: pseudocode, explorations, alternatives. The level above keeps a summary and a diagram of how the parts interact, and links down. A level added above later takes `0`.
- **Index** (D-3). Key, then section: `## 2a.3 Title`, `### 2a.3.1`. Letters tell apart documents at one level. A new section takes the next free number; a removed one keeps its heading as `(removed)`. Never renumber. Across files or repos, cite the file too.
- **Location** (D-5). Where the user says; else `docs/discussions/<slug>/` in the repo the session runs in, matching an existing docs layout; outside a repo, `./<slug>/`. Committing is the user's call.
- **Files.** `<key>-<name>.md` in one folder per discussion (`1-overview.md`, `2a-upload.md`).
- **Links.** Header `Up:` and `Down:` lines. Relative paths on disk; `<repo>:<path>` as plain code, never a link target, when the other document lives in a repo that isn't checked out beside this one.
- **Dates** (D-6, D-12). `Updated:` in the header, `*updated YYYY-MM-DD*` under each `##` heading, from `date`, changed whenever that section changes. A plan's `slice.md` carries none: its body is also the published issue's, and git dates it.
- **Template** (D-13). One template for every level; a level drops the sections it doesn't need.
- **Readable** (D-7, D-10). Short prose, mermaid with one plain line after it, short fenced pseudocode with a language tag, `path:line` links in place of pasted code, tables for comparisons. Context maps stay local, so they may keep their code excerpts.
- **Chat.** Content goes in the document. A message names what changed by index, then each question cites an index and quotes at most three lines in a blockquote.
- **Record.** A dated record of the discussion, not documentation of the built system; nobody edits it after the work moves on.
- **Called by a skill** (D-8, D-15). The caller decides the folder and may keep its own keys and files (the planner keeps §0–§4, its transcript and decision log); everything else comes from here. A planner's readable material goes in the PRD §1.6/§1.7 at plan level and in `design.md` under the § it explains at slice level, and moves a level down when it outgrows its section.

## §3.1.5 Refactors first
*updated 2026-12-07*

None.

## §3.1.6 Reuse vs build
*updated 2026-12-07*

Reuse the planner's existing § scheme as the planner's keys instead of renumbering (D-3).

## §3.1.7 Data
*updated 2026-12-07*

None. Existing plans are not migrated.

## §3.1.8 Tests
*updated 2026-12-07*

- The installer brings `discussion-doc` with `plan-implementation`, `plan-feature` and `pseudocode` for every environment (US-5).
- `test/discussion-doc.test.mjs`: the skill states the index, level, link, date, mermaid-fallback, `path:line` and chat rules (US-1–US-4); `numbering.md`, `plan-folder.md` and the five skills point at it (US-5); `implement`'s frozen-scope reader and `merge-pr`'s roadmap reader still read a section with a date line under its heading (D-6).
- `implement`'s *Already built* reader and `fix-pr-review`'s questions-file check still work on dated documents (D-6).

## §3.1.9 Units
*updated 2026-12-07*

| Unit | Goal | Stories | Depends on | Tier | HITL/AFK |
|---|---|---|---|---|---|
| U1.1 | The `discussion-doc` skill and template | US-1, US-2, US-3, US-4 | — | standard | AFK |
| U1.2 | Planner shared files and templates defer to it | US-5 | U1.1 | standard | AFK |
| U1.3 | `pseudocode`, `grilling`, `diagnosing-bugs` and the planners' SKILL.md point at it | US-1, US-5 | U1.1 | standard | AFK |
| U1.4 | Installer prerequisites, README, tests | US-5 | U1.1 | standard | AFK |

Built: U1.1, U1.2, U1.3, U1.4

## §3.1.10 PRD and slice delta
*updated 2026-12-07*

None.
