> **Archived 2026-12-09** — history, not current. Current: [`README.md`](../../../../README.md), [`claude/devkit-workflow.md`](../../../../claude/devkit-workflow.md)

# Skill workflow: module specs

What each remaining module must deliver. Decisions (`D-n`) and modules are defined in [README.md](README.md); this file is the contract each module's PR is reviewed against. Where a spec and a decision disagree, the decision wins and the spec is wrong.

## Shared rules for every module

- **Config hook pattern.** A skill reads config only at the step that needs it, as a command:

  ```markdown
  Run: ~/.config/devkit/bin/devkit-config <section>
  - If it prints instructions, follow them exactly; they replace the default below.
  - If it prints `# source: default` and nothing else, use the default below.
  - If the body is `none`, the step is switched off by config: skip it.
  - If it fails (exit 2), stop and show the error.
  ```

  The built-in default stays in the skill, so a stranger with no config gets a working skill. Never read config files directly, and never read more than one layer.
- **Privacy.** No company, client, product, repo, person, domain, email, Notion ID or key in any committed file. Examples use `example.com`, `acme`, `web/api/engine`. Grep the diff before opening a PR.
- **Cross-harness.** Skills are read by Claude Code, Codex, Cursor and Antigravity. Claude-only features (Agent tool, effort pins) are marked as such, with a fallback.
- **Size.** Follow `writing-for-agents`. Shared procedure lives in one file that several skills read, never two copies.

## B — `/setup-devkit` and `/setup-project`

**`/setup-devkit`** interviews the user about their machine-wide defaults and writes `~/.config/devkit/workflow.md` (or `$DEVKIT_CONFIG_HOME` / `$XDG_CONFIG_HOME/devkit`; ask the resolver which path it reads).
- Sections it may write: `docs`, `tracking`, `publish`, `review-peers`, `review-rules`. Usually only `review-peers` and machine-wide defaults for the others.
- `review-peers`: the peer list in fallback order (detect `codex`, `agy` and others on PATH), each with CLI, model, invocation and liveness check; peers per tier (light 0 / standard 1 / deep 2, D-11; the user may raise standard to 2); the rule that the peer matching the running harness is skipped.
- A section the user wants switched off is written as `none`.
- Shows the full file and asks before writing. Re-running edits the existing file section by section, never silently overwrites.

**`/setup-project`** runs inside a repo and writes either:
- `.devkit/workflow.md`, committed: for a team that shares the workflow; or
- `.devkit/workflow.local.md`, personal: first line is the D-6 marker `<!-- devkit:local — never commit -->`, and the skill adds the path to `.git/info/exclude` (resolve it with `git rev-parse --path-format=absolute --git-path info/exclude`, which is correct in worktrees).

It also offers to ignore `*.map.md` context maps: in `.gitignore` when the config is committed and shared, otherwise in `.git/info/exclude`, verified with `git check-ignore`.

It asks which, explaining the trade-off (a client repo usually wants local). It interviews section by section with examples for each shape: tracking in Notion / Jira / Linear / Pocock GitHub flow / local / none; publishing to GitHub issues / Confluence / Notion / none; docs in `docs/plans/` / a shared docs repo / Google Drive. A section set to `none` stops fall-through (D-4).

**Both:** finish by running `devkit-config --doctor` and showing its output. `install.js` cannot run agent skills; it only prints a hint to run them. With no TTY on stdin, the installer never prompts (this includes the existing Context7 key prompt).

**Out of scope for the PR:** running either skill against the author's own machine or projects. That happens after merge, with the user's go-ahead.

## D — review

> Shipped in #38. Where this spec and #38 differ, D-3, D-11, D-12 and D-16 in the README record what shipped: blocker questions, the no-block override, the rubric copied into the run directory, questions recorded by `fix-pr-review` in README §0.6 or `questions.md`, and the `merge-pr` gate.

**`adversarial-reviewer`** (new skill). Works on any target: a diff, a PR, a plan doc, an idea.
- Reads the intent sources when they exist: the slice design doc, user stories (`US-n`), decisions (`D-n`), and the questions file. With no plan (hotfix), it uses the PR description.
- Answers two questions: is it built well, and does it do what was asked? Output includes an **Intent conformance** block: per `US-n`, met / broken / not addressed, and any deviation no recorded decision covers.
- Returns findings and new questions to its caller. It never writes the questions file (D-12).

**`pr-review`:**
- **Tier** comes from, in order: an explicit argument (`--light` / `--standard` / `--deep`); a `Tier:` line in the slice design doc or PR body; `review-rules` path overrides; otherwise standard (light for docs/copy-only diffs).
- **Peer count** per tier comes from `devkit-config review-peers`. A dead peer falls back to the next configured one, noted in the verdict. The review fails only when the tier's count can't be met after fallback (D-11, the user's Q9 answer).
- **Built-in default for `review-peers`:** the peer list is codex then agy, each if installed, with the invocations and liveness greps currently in `claude/CLAUDE.md`, skipping the peer that matches the running harness; tier counts are light 0 / standard 1 / deep 2.
- Every peer gets the `adversarial-reviewer` rubric plus the intent-source paths. Whether peers get the rubric's path or an inlined copy depends on Q-1: test empirically whether `codex` and `agy --sandbox` can read the skill through their installed symlinks (`~/.codex/skills/…`, `~/.gemini/config/skills/…`, whose targets are inside the devkit checkout), and record the result in the PR.
- Project rules come from `devkit-config review-rules`. Move the repo-specific examples (ADR numbers, ORM names, mock paths) out of `pr-review` and `fix-pr-review` into generic wording.
- `pr-review` is the only writer of the questions file. `fix-pr-review` addresses review findings only; it never resolves or deletes the human questions in it.

**`claude/CLAUDE.md`:** the reviewer CLI flags, models and liveness scripts leave; a two-line rule points at `/pr-review`. This file is loaded every turn, so the cut matters.

## E — planning split (on PR #25's branch, D-1)

> Shipped in #25, with the link library (D-17) added.

Split `/planning` into three skills plus one shared file:
- **Shared opening** (one file both planners read, at a sibling-relative path inside the skills directory, since all skills install side by side): a short intent grill → a **context map** → a read-and-ask pause, where the user reads the map and asks questions before the second grill.
  - Context map: `<plan>/<name>.map.md`, gitignored by that pattern, first line stamps the commit it describes (`snapshot of <sha>`). Macro-to-micro mermaid plus the code snippets that matter. It is the only uncommitted plan artifact (D-9). Before writing one, run `git check-ignore`; if it isn't ignored, add the pattern to `.git/info/exclude` and say so.
- **`plan-feature`**: multi-slice or foggy work. Full grill using `grilling` and `domain-modeling` → living PRD with stable user-story IDs `US-1, US-2, …` → Now (due date) / Next / Later roadmap as mermaid, with date-gated scope: in scope but not before date X is frozen for `implement` (D-10) → draft slices. XL mode adds wayfinder's ideas as local markdown: a named destination, a "not yet specified" list, an "out of scope" list (D-14).
- **`plan-implementation`**: one slice. Micro context map + pause → code plan → `pseudocode` walkthrough → grill → slice design doc + PRD delta → update the tracking view and the published slice issue (D-7, D-8). S/M single-slice work enters here directly, skipping `plan-feature`, so the pause is never paid twice.
- **`pseudocode`**: standalone; pseudocode per unit of work, then questions to the user. Callable any time.
- **Q&A transcript:** every grill round is appended verbatim to `<plan>/transcript.md` as it happens (it cannot be rebuilt after compaction). Committed.
- **Estimation:** coarse roadmap by default. #25's day estimates, buffers and overrun reports become opt-in, on request only.
- **Config:** planners read `docs` (where the plan folder lives), `tracking` (create/update the tracker view, linking back to the folder) and `publish` (D-7, D-8).
- **`write-a-prd` and `prd-to-issues`** stay standalone (D-13), lose their GitHub hardcoding and publish through `devkit-config publish`; the default is "publish nothing, keep it in the plan folder". Two modes: standalone (today's interview) and publish-from-plan (given a plan folder or PRD, skip the interview and only format and publish). `plan-feature` calls them in publish-from-plan mode, so the user is never interviewed twice.
- **Prerequisite:** `domain-modeling` and `grill-with-docs` are vendored on their own branch, which lands before E merges.
- `/planning` itself goes away in this PR (it never merged), replaced by the split.

## F — `implement` (after D and E)

- **Plan-less path (tiny fix):** one or two clarifying questions up front, no plan folder, assumptions go straight into the PR body's Assumptions & Deviations section.
- Thin orchestrator (~100–150 lines). It loads the slice contract (design doc, `US-n`, `D-n`, walkthrough) and hands coding to `/tdd` or `/delegate-build`. It does not duplicate them.
- Keeps the plan's open questions (README §0.6 in a planner plan, else `<plan>/questions.md`, the same places `fix-pr-review` writes), each marked `blocker: true|false` as D-12 defines: blocker → ask (interactive) or record, take the most reversible option and mark it `assumed:` (AFK); non-blocker → record.
- Interactive: stops at the end of each unit of work to show new questions.
- AFK: never stops; writes the line `Questions: do not block merge` into the active slice's design doc (D-12), so review doesn't stall on a question; writes an **Assumptions & Deviations** section into the PR body; hands off to `afk-merge`.
- Never builds date-gated scope. Never merges (D-15).
- `implement` records the questions file's path in the PR body's Assumptions & Deviations block (and in `afk-merge`'s run-state file), so a later session, including `merge-pr --production`, can find it.
- `afk-merge` and `merge-pr` print the questions file and the Assumptions & Deviations block in their final report when the PR has one.

## G — cleanup (last)

- Retire with a one-line pointer stub, each stub marked not model-invoked (`disable-model-invocation: true`, and `allow_implicit_invocation: false` in Codex metadata) so it costs no context: `grill-me` → `grilling`, `ubiquitous-language` → `domain-modeling`, `review-code` → `adversarial-reviewer`. Update references to them.
- Remove the vendored `wayfinder` copy (the user's Q4 decision); README points to Matt Pocock's upstream skill, which stays installable from there (D-14).
- Q-2 table for the user: `evaluate`, `teach`, `to-questionnaire`, `wait-what`, `ask`, `document`, `triage`, with purpose and last use; the user marks keep or retire.
- Sizing router: tiny fix → `implement`; one slice → `plan-implementation`; several slices or foggy → `plan-feature`. Shipped in #45 as `claude/devkit-workflow.md`, the section the installer adds to instruction files, not in `claude/CLAUDE.md`.
- Run `/sync-skills`.

**As built.** The user decided Q-2 (D-18): `evaluate` and `document` retire as stubs too, their roles moving into `implement` and `pr-review`; `teach`, `to-questionnaire`, `wait-what` and `ask` stay, user-invoked only; `triage` stays, adapted from Matt Pocock's (devkit's skill directory fallback, `GLOSSARY.md`), and the README lists it under the optional GitHub tracking mode with the upstream `wayfinder`. `pr-review` gains two checks, defined in the `adversarial-reviewer` rubric so every peer applies them: the intent section of a PR `/implement` opened (recognised by its `Questions file:` line), and docs drift the `Docs:` line doesn't cover (it covers drift only by naming the updated doc or a concrete out-of-scope reason). Both are smells, judged in proportion; an intent section with no plan, issue or recorded request to check against is reported `unverified`, not a finding. A manual install of a planner brings what it calls (the resolver, `write-a-prd`, `prd-to-issues`, `pseudocode`, `setup-project`, and for `plan-feature` also `plan-implementation` and `grilling`), and a retired stub brings the skills it names. Stubs are `SKILL.md` plus generated `agents/openai.yaml`; the generator mirrors `disable-model-invocation: true` as `allow_implicit_invocation: false`, so a regeneration keeps it.
