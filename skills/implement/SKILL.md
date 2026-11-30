---
name: implement
description: "Build a designed slice of a plan, or a tiny fix with no plan, up to an open PR: load the slice contract (design doc, US-n, D-n, walkthrough), hand the coding to /tdd or /delegate-build, record blocker questions, and with --afk hand off to /afk-merge. Use when asked to implement, build or ship a planned slice, or a small fix."
---

# Implement

The builder at the bottom of the planning ladder. It turns a contract into commits and an open PR, and leaves no decision silent: every open choice becomes a question in the plan, and every assumption lands in the PR body. The coding itself belongs to `/tdd` and `/delegate-build`; this skill orders the work, keeps the questions, and stops.

Invocations:

- `/implement <plan> S<n>`: build one slice of a plan. `<plan>` is a slug or a plan folder path.
- `/implement <fix>`: a tiny fix with no plan (the plan-less path).
- `--afk` on either: an unattended run. AFK is only ever this argument, never inferred, because it ends in an unattended merge.

Two hard lines, in every mode:

- **Frozen scope is never built** (D-10).
- **This skill never merges** (D-15). Interactive runs stop at the open PR; AFK runs hand the PR to `/afk-merge`, which owns the merge.

Every `../<skill>/` path is relative to this skill's **real** directory: resolve it with `realpath` first, since an installed skill is a symlink into the devkit checkout.

## 0. Start

Check the live branch state before anything else (`git branch --show-current`, `git status`, `git log --oneline -5`, `git worktree list`). Work on a feature branch off the default branch, in your own worktree when the tree is dirty or another branch is checked out: `feat/S<n>-<name>` for a slice, `fix/<slug>` for a fix. A slice already `in progress` continues on its existing branch.

## 1. Load the contract

**With a plan.** Find the plan folder:

```
Run: ~/.config/devkit/bin/devkit-config docs
- If it prints instructions, follow them exactly to find where plans live; they replace the default below.
- If it prints `# source: default` and nothing else, the plan is the path given, else the folder matching the slug under `docs/plans/`.
- If the body is `none`, there is no plan folder: take the contract from what the user gives, and treat questions as the plan-less path does.
- If it fails (exit 2), stop and show the error.
```

Read README §0.1–§0.6, `prd.md` (the `US-n` this slice carries), the slice's `slice.md`, `design.md` and `walkthrough.md` when the design header links one. The layout and IDs are in [`../plan-implementation/shared/plan-folder.md`](../plan-implementation/shared/plan-folder.md) and [`numbering.md`](../plan-implementation/shared/numbering.md). The design doc's §3.n.9 units, in dependency order, are the work; the `D-n` in README §0.5 bind it.

**Eligible.** The slice's §0.3 row is `designed` or `in progress`, and every slice in its *Blocked by* is `done`. `planned`, `needs redesign (D-n)` or no `design.md` → stop and recommend `/plan-implementation <plan> S<n>`. `done` and `dropped` are final: new work there is a follow-up slice.

**Frozen scope (D-10).** Run this in the plan folder. It prints each §0.4 row whose *Not before* date is still ahead, and treats an unreadable date as frozen:

```bash
[ -f README.md ] || echo "STOP: no README.md in this folder"
[ -f README.md ] && awk -v today="$(date +%F)" '
  /^## §0\.4 / { f = 1; next }
  f && /^## / { exit }
  f && /^\|/ {
    split($0, c, "|"); id = c[2]; d = c[3]
    gsub(/^[ \t]+|[ \t]+$/, "", id); gsub(/^[ \t]+|[ \t]+$/, "", d)
    if (id == "" || id == "ID" || id ~ /^:?-+:?$/) next
    if (d !~ /^[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]$/) print "frozen: " id " (unreadable date: " d ")"
    else if (today < d) print "frozen: " id " until " d
  }' README.md && echo "frozen check done"
```

This slice frozen → stop and say until when. A frozen `US-n` → every unit carrying it is skipped and listed as `not built` in the PR body. Designing frozen work is fine; building it is not.

**Status.** Set the slice's §0.3 status to `in progress` and README §0.1 to `build in progress`, next action `build U<n>.<u>`; then update tracking as [`../plan-implementation/shared/views.md`](../plan-implementation/shared/views.md)'s *each checkpoint and close* row says.

**Plan-less path (tiny fix).** No plan folder is created. Interactive: ask one round of one or two clarifying questions, each with your recommendation, then build. AFK: ask nothing; take the most reversible reading. Either way every assumption goes in the PR body's **Assumptions & Deviations** section. The fix is one unit. If it outgrows one sitting or changes a contract, recommend `/plan-implementation` (interactive) or record it as a deviation (AFK).

## 2. Questions

Every open choice the build meets is a question, marked as D-12 and [`../adversarial-reviewer/SKILL.md`](../adversarial-reviewer/SKILL.md) **Blocker questions** define it:

- `blocker: true`: without the answer you can't tell whether the change meets the user's intent, a user story or an acceptance criterion.
- `blocker: false`: everything else.

Record each one where the plan keeps its open questions, in exactly the place and format [`../fix-pr-review/SKILL.md`](../fix-pr-review/SKILL.md) **Open questions are not findings** uses: a row in README §0.6 with the next free `Q-<n>` in a planner plan, else `<plan>/questions.md`. Only the source changes: *Asked in* reads `implement, U<n>.<u>`; in `questions.md` the heading is `## From implement — S<n>, <date>`. Never answer, reword or delete an existing entry. With no plan folder, questions go in the PR body only.

- **Interactive:** a blocker is asked before any code builds on it, and the work waits for the answer. Non-blockers are shown at the unit's checkpoint.
- **AFK:** never stop on a question. For a blocker, take the most reversible option and record under the question `assumed: <option> — <why>` (inside the §0.6 question cell, or as an indented line in `questions.md`, as fix-pr-review's format puts it). Non-blockers are recorded only.

## 3. Build each unit

For each unit in order, skipping frozen ones:

1. **Hand off the coding.** Default `/tdd`. Use `/delegate-build` only for a unit that is voluminous but mechanical (its own gate decides), and only in Claude Code; elsewhere use `/tdd`. With a plan, the design doc and walkthrough are tdd's approved plan (its step 1): interfaces from §3.n.3–§3.n.4, behaviours from §3.n.8 and the walkthrough's *Test cases*. Anything they leave open is a question (§2), not a new approval round. Skipping TDD for one of its exceptions (trivial, visual) is stated in one line.
2. **AFK stand-ins.** Neither sub-skill stops the run. Where `/tdd` asks for approval, the contract stands in. Where `/delegate-build`'s preconditions would ask (effort unknown, agent missing), use `/tdd` instead.
3. **HITL units.** Interactive: stop and ask the user for the human step. AFK: skip the unit and its dependents, list them as `not built` in the PR body, and point README §0.1's next action at it.
4. **Commit** through `/git-commit`, citing the unit and stories (`U2.3`, `US-4`). Plan files you edited (§0.1, §0.6, `questions.md`) go in the same commit when the plan lives in this repo; a plan in another repo is committed by that repo's workflow, and you tell the user.
5. **Checkpoint.** Update README §0.1's next action. Interactive: show the unit's result, any deviation from the design doc, and the unit's new questions (blockers first), then wait for the go. AFK: continue.

A deviation from the design doc (a changed signature, a moved file, a test the walkthrough didn't name) is recorded for the PR body. A deviation that changes a story or a `D-n` is a blocker question.

## 4. Open the PR

**AFK first writes the plan line**, when the plan lives in this repository. Write the line `Questions: do not block merge`, alone on its line, into the active slice's `design.md` (once), commit it and push. `pr-review` honours it only there or in the plan's README/PRD, only from the PR head's tree, and only on a same-repository PR.

Open the PR yourself through `/pr` against the default branch, never through `/afk-merge`'s bare `/pr`. The body also carries:

- the slice: `slice.md` and `design.md` paths, so the review finds the plan;
- the `Tier:` line, copied from the design doc's `Tier:` line when it has one;
- this section, always, `none` where empty:

```markdown
## Assumptions & Deviations

Questions file: <repo-relative path to README.md (§0.6) or questions.md, prefixed with the repo name when the plan lives elsewhere | none — no plan folder>
- Q-<n> (blocker, assumed): <neutral one-line summary> — assumed <option>
- Q-<n> (not blocking): <neutral one-line summary>
- assumption: <plan-less assumption> — <why>
- deviation: <what differs from design.md §3.n.m> — <why>
- not built: U<n>.<u> — <frozen until <date> | HITL>
```

The PR body may be public: question summaries name no person or workspace, and the body carries no link or value taken from config or `links.local.md`.

## 5. Stop, or hand off

**Interactive.** Stop at the open PR. Show its URL, the Assumptions & Deviations section, and the plan's open questions, blockers first. Suggest `/pr-review`.

**AFK.** When the plan line can't reach the review (no plan folder, or a plan outside the PR's repository), run `/afk-merge --no-question-block`; otherwise `/afk-merge`. It records the questions file from the PR body in its run-state and prints it in its final report.

**Close.** Report the PR URL, the units built and not built, every question with its id and status, and README §0.1's next action.
