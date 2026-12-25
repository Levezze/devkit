---
name: "review:documentation"
description: Holistic documentation audit. Runs documentation-scholar over CLAUDE.md, docs/, README, and ADRs against the current codebase and the invoking chat's context. Returns findings + a plan; waits for approval before applying. With --close <plan>, runs a finished plan's close-out PR instead, without waiting. Use after major refactors, architecture decisions, when CLAUDE.md feels cluttered/stale, or when /merge-pr closes a plan.
disable-model-invocation: false
---

# Documentation Pass

Every `../` path below is relative to this skill's **real** directory: resolve it with `realpath` first, since an installed skill is a symlink into the devkit checkout.

Audit-and-update workflow for project documentation. Use after major refactors, architecture decisions, or when `CLAUDE.md` is starting to feel bloated, mutable, or stale.

## How it works

Run on its own, this skill **does not edit files in its first turn.** It produces a findings + suggestions + apply plan, surfaces them in chat, and waits for explicit user approval. Only on a follow-up turn does it apply the changes. `--close <plan>` is the exception: it applies its edits in a PR, and the PR's review is the gate (*Close a plan*).

The skill delegates the audit to the `documentation-scholar` subagent. The subagent does NOT have access to the conversation that invoked the skill, so the orchestrator must pass it a summary of the current chat's relevant decisions and changes.

## Rules of thumb for `CLAUDE.md`

`CLAUDE.md` is loaded into every session for this project. It is the most expensive surface to bloat. Two filters apply on every audit:

**1. No mutable or temporary state.** File paths, route lists, specific module names, "current schema", architecture snapshots — these change with normal feature work. They belong in code (where they're authoritative), in feature docs, or in an ADR (frozen once written, or once its plan's close-out merges). Examples to remove on sight:

- `## Important API Endpoints` listing every route
- "Current schema" sections enumerating models
- Lists of every module / every flag / every environment variable
- "We just added X" running notes

**2. Only content relevant to ≥90% of chats.** If a piece of guidance only matters when working on one feature, one workflow, or one subsystem, it does not belong here. Things that DO belong:

- Stack and tooling (the runtime, ORM, validator, linter)
- Workflow rules followed every session (branch protection, commit conventions, "never edit X without doing Y")
- Hard-won "stop making this mistake" guidance (e.g. "Cloud Build assigns random regions, always check ALL regions")
- Project-specific scripts an agent must use correctly (seed scripts, dev auth bypass, dev users, migrations on merge)
- Environment file inventory and what each is for

When in doubt: would the next ten chats all benefit from this line? If no, cut.

## Rules for `docs/`, `README.md`, `docs/README.md`

- Reflect *current* state truthfully. Prune stale "we plan to..." or "we used to...".
- Avoid exhaustive enumeration that goes stale (every route, every model, every flag). Describe the *shape* and point at the source of truth (`prisma/schema.prisma`, the routes file).
- `README.md` and `docs/README.md` are entry points. If they reference structure that has moved, fix the references.
- File paths in prose are brittle. Reference by concept ("the questionnaire service"), not by coordinate (`src/.../questionnaire.service.ts:42`), unless the path is the whole point.

## ADR rules

ADRs follow one rule, `domain-modeling`'s [`ADR-FORMAT.md`](../domain-modeling/ADR-FORMAT.md): when one is offered (its three-part bar: hard to reverse, surprising without context, the result of a real trade-off), where it lives (`docs/adr/`, numbered `0001-slug.md`) and its format: an ADR stands alone, with no link to a plan.

- **An ADR is frozen once its plan's close-out merges**, or once written when no plan made it ([`ADR-FORMAT.md`](../domain-modeling/ADR-FORMAT.md) *An ADR stands alone*). Until then it is edited to match the decision as built; after, a superseded decision gets a new ADR that says so and names the old one.
- A decision the invoking chat made that meets the three-part bar is proposed as a new ADR. One that misses any part of it is not.
- A plan's grill already marks its ADR-worthy decisions (`ADR: yes` in README §0.5), and the PR that builds each one writes it. Don't propose a second ADR for one of those.

## Brittle-doc anti-patterns the audit flags

- File paths in prose ("see `src/foo/bar.ts:42`") — move with refactors.
- "Current X is Y" snapshots — point at the source instead.
- Exhaustive enumeration meant to be comprehensive — desyncs silently.
- Roadmap content masquerading as docs — belongs in an issue.
- Outdated migration history embedded in the README.
- Examples that import from paths that no longer exist.

## Workflow

1. **Orchestrator summarizes the chat.** In one paragraph, capture: what was refactored or built in this conversation, what architectural decisions were made, what new patterns were established, what was deprecated. This is the input documentation-scholar cannot otherwise see.

2. **Orchestrator spawns `documentation-scholar`** with a prompt that includes:
   - The chat-context summary from step 1.
   - A directive to inspect: `CLAUDE.md`, `docs/` (recursive), `README.md`, `docs/README.md`, and the ADRs in `docs/adr/` (or a bounded context's own `docs/adr/`, as `ADR-FORMAT.md` *Numbering* says).
   - A directive to also inspect: `git log --oneline -30`, `gh pr list --state merged --limit 10` (or equivalent), to see what actually shipped recently.
   - The rules from this SKILL.md (CLAUDE.md filters, ADR rules, anti-patterns).
   - The output contract (see step 3).

3. **Subagent returns a structured response:**
   - **Findings**: per-file. What's stale, what violates the rules, what's missing.
   - **Suggested edits**: specific, line-referenced. Cuts and rewrites, not vague "consider revising".
   - **Proposed new ADRs**: title + status + 1-2 line rationale each. Full ADR drafts come in the apply phase, not the audit phase.
   - **Apply plan**: ordered list of file operations the user can approve as a unit or piecewise.

4. **Orchestrator surfaces the response to the user verbatim** and waits for explicit "go" / "apply" / "approve A and C, drop B" before doing anything else. No auto-apply.

5. **On approval, orchestrator delegates the apply** to documentation-scholar (or applies directly, depending on scope). Each ADR added gets its own write; CLAUDE.md / README edits go through Edit, not Write, to preserve unrelated content.

## Close a plan

`/documentation-pass --close <plan>` is the close-out of a finished plan ([`plan-folder.md`](../../share/planner/plan-folder.md) *Archiving a plan*, installed at `~/.config/devkit/share/planner/plan-folder.md`). `/merge-pr` runs it after the merge that completes the plan; anyone can run it by hand. It brings the feature's docs up to date and archives the plan, in one PR. It doesn't wait for approval: every edit is listed in the PR body, and the PR's review is the gate.

1. **Check.** Read the plan's README §0.3 on the default branch: every slice `done` or `dropped` (a status counts by its first word, in any case, ended by anything but a letter or digit, as `/merge-pr` reads it: `dropped (D-n)` and `done.` count, `donemaybe` doesn't), and for an XL plan nothing left under `destination.md` §2.3 *Not yet specified*. Stop, saying why, when one is still open, when the plan already sits in an archive folder, or when an open PR already has the branch `docs/close-<slug>`. Two merges that finish together can both pass this; the second then fails on the branch name, which is the stop it needs. A hosted plan, or one under `docs: none`, follows *Archiving a plan*'s *Hosted and `docs: none` plans*: the docs pass still runs, and step 7 only adds the `Archived` line to a hosted plan's pages.
2. **Branch.** A fresh branch `docs/close-<slug>` off the updated default branch, in its own worktree.
3. **The documentation pass.** A full pass over the feature as a whole, as the *Workflow* above runs it, with two changes: the summary in its step 1 is built from the plan (the PRD, every slice's design with its *As built* notes, README §0.5) and the merged PRs' *Assumptions & Deviations*, not from a chat; and the edits are applied at once, with no approval round. Its scope is the docs a reader of the feature uses: guides, READMEs, explanations, contracts, `CLAUDE.md` and `AGENTS.md`. Spawn `documentation-scholar` for the audit where you can; where you can't (you are a subagent yourself, or on another agent CLI), do the audit yourself by the same rules.
4. **External docs.** Syncing docs to an outside tool (Confluence and the like) follows the repo's own instructions, in its `CLAUDE.md`, `AGENTS.md` or `docs` config. With none, skip it; never guess at one.
5. **ADRs.** A D that replaces a struck through (superseded) D with an ADR takes over that ADR, so one decision keeps one ADR, whether or not the replacing D is marked: the struck D's ADR is the path in its `ADR` cell, or, written under the earlier rule with the cell left at `yes`, the one whose `Origin:` line names it (remove that line). Move that path into the replacing D's `ADR` cell, in place of any `yes`, and update that ADR to the replacing D. When the replacing D's cell already holds a path of its own, it keeps it, and the struck D's ADR gets the Status line `- Status: Superseded by ADR-NNNN` naming that one instead. Then write each ADR the plan marked `ADR: yes` that no PR wrote (its D's `ADR` cell still says `yes`), from the D as it stands, and put its path in the cell. An ADR written under the earlier rule ends with an `Origin:` line naming its D and left the cell at `yes`: when one names this D, put its path in the cell and remove that line instead of writing a second. A struck through D gets no ADR of its own. Bring each of the plan's other ADRs in line with the D as it finally stands (a superseded one gets only its Status line): this is the last edit an ADR gets before it is frozen. Propose no new ADRs: a decision you think deserves one goes in the PR body and the report for the user to judge.
6. **Open items.** File every P-n still parked and every Q-n still open as one follow-up issue, `Open items from plan <slug>`, where the `tracking` config says, else as a GitHub issue, with neutral one-line summaries.
7. **Archive.** `git mv` the plan folder to its archive path (`<parent>/_archive/<slug>/`, or the `docs` section's `Archive:` path), add the `Archived` line atop each markdown file (with `Still open: <issue>` when step 6 filed one), and set README §0.1's *Step* to `archived`. Then repoint every link to the old path, as *Archiving a plan* says. ADRs link to no plan, so they hold nothing to repoint. The link library (`links.local.md`) and context maps are never committed, so this fresh worktree doesn't have them: read the link library from the old plan folder in the checkout you started from.
8. **PR.** Commit through `/git-commit` and open the PR through `/pr`: its body lists each doc edit, each ADR written or updated, the ADR candidates, the issue filed and the move. Then the usual loop: in an `/afk-merge` run, its own `/afk-merge <PR URL>` run; otherwise `/pr-review` → `/fix-pr-review` → `/merge-pr`, which asks before merging where the session has no merge authority. Once it merges, move the local files left at the old path in that starting checkout (`links.local.md`, `*.map.md`) into the archive folder with a plain `mv`, keeping each file's path relative to the plan folder: a slice's `S<n>.map.md` goes from `<old path>/slices/S<n>-<name>/` to the same `slices/S<n>-<name>/` under the archive. They stay out of git there too.

## Output contract

Run on its own, without `--close`:

- First turn: **plan only**, in chat. No file writes in the audit phase.
- Follow-up turn after explicit user approval: **apply**.
- Never modify an ADR that is frozen (see *ADR rules*).
- Never write a new ADR without the user's go-ahead on it specifically.

Context: $ARGUMENTS
