---
name: "build:implement"
description: "Build a designed slice of a plan, or a small change with no plan, up to an open PR, then go on to /pr-review: load the slice contract (design doc, US-n, D-n, walkthrough), code it through /tdd or a low-effort coder, record blocker questions, and with --afk hand off to /afk-merge. Use when asked to implement, build or ship a planned slice. Also typed /implement."
---

# Implement

Build what was agreed, up to an open PR, and leave no decision silent: every open choice becomes a question, and the PR says how the change meets what the user asked for.

- `/implement <plan> S<n>`: one slice of a plan. `<plan>` is a slug or a plan folder.
- `/implement <change>`: a small change with no plan (*Plan-less path* below). `/build:chore`, `/build:fix` and `/build:refactor` run on this path and take the place of §3's coding, while its commits and checks stay: take the one that fits, or stay with §3 when it isn't installed.
- `--afk` on either: an unattended run. Only this argument makes a run unattended, never your own reading of the situation, because it ends in a merge nobody watches.

In every mode:

- **Frozen scope is never built.**
- **This skill never merges** (D-15). `/merge-pr` does, or `/afk-merge` with `--afk`.
- **Hand on a clean tree.** `git status --porcelain` prints nothing before a delegate, `/pr` and `/afk-merge`: they read what is committed.

Every `../` and `scripts/` path is relative to this skill's real directory: resolve it with `realpath` first, since an installed skill is a symlink.

## 0. Start

Look at the live state first: `git branch --show-current`, `git status`, `git log --oneline -5`, `git worktree list`. Work on a feature branch off the default branch (`feat/S<n>-<name>`, `fix/<slug>`), in a worktree of your own when the tree is dirty or another branch is checked out. A slice already `in progress` goes on where its branch is.

**Request log.** Open or continue this work's log as [`../../share/planner/request-log.md`](../../share/planner/request-log.md) says, in every mode and size. From here to the end, a message from the user goes into the log before you answer it or act on it: the log survives a compaction, your memory doesn't.

## 1. Load the contract

**A slice of a plan:** do what [`planned-slice.md`](planned-slice.md) says. It finds the plan, checks that the slice may be built, and says what the plan's own files need at each step below.

**Plan-less path (a small change).** No plan folder. What the user said is the contract, and the change is one unit. Interactive: ask one or two questions, each with your recommendation, then build. `--afk`: ask nothing, and take the reading that is easiest to undo. It turns out to need a plan (it outgrows one sitting, changes a contract others use, or nobody has decided how it should behave) → recommend `/plan-implementation`; with `--afk`, finish the part that stands on its own, and put the rest into the PR or the report with what you propose. Before §5, look at *Where the branch stands* below, with three empty lines.

**The minimum.** Settle what this PR must hold, what can be its own PR and what can wait, as [`request-log.md`](../../share/planner/request-log.md) *When* says: asked once, together with your other questions. A tiny fix asks nothing; `--afk` posts its split and starts.

**Where the branch stands.** The script below tells you, whenever a step asks for it. Write its input with your file tool into a `mktemp` file, `<args>`, three lines, empty where there is nothing to say (on the plan-less path all three are): the slice's design doc; the skipped unit IDs; the units you built that a hosted plan doesn't record. Make it once per run and rewrite only lines 1 and 2: line 3 is the only record a hosted plan leaves. Then, from the repository root:

```bash
sh "<this skill>/scripts/state.sh" "<args>"
```

It prints `remote`, `push remote`, `base` (the repository the PR merges into), `base branch`, `head` (the repository the branch lives in), `unshipped` (commits the base doesn't have) and `open PR` with its `PR URL`; for a slice also its units and the `next` step. `unknown` means nobody could say. On a `STOP`, show it and ask; `more than one open PR` → ask the user which one carries this work.

## 2. Questions

Every open choice you meet is a question. `blocker: true`: without the answer you can't tell whether the change does what the user wants, or meets a story or acceptance criterion. `blocker: false`: everything else.

Record it where the plan keeps its open questions, in the place and format [`../fix-pr-review/SKILL.md`](../fix-pr-review/SKILL.md) *Open questions are not findings* gives, with `implement, U<n>.<u>` as where it was asked (in `questions.md`, under `## From implement — S<n>, <date>`). Without a plan it goes in the PR body. Never answer one for the user, and never reword or delete an entry.

- **Interactive:** ask a blocker before any code builds on it, and wait. Record the answer word for word and quote it back. Show the others at the unit's checkpoint.
- **`--afk`:** never stop for one. For a blocker take the option that is easiest to undo and write `assumed: <option> — <why>` with it, where that format puts it.

## 3. Build each unit

In order, for each unit:

1. **Code it** through `/tdd`. With a plan, the design doc and the walkthrough are its approved plan; what they leave open is a question (§2), not a new round of approval. Skipping TDD for one of its exceptions takes one line saying which. A unit that is much typing and no thinking (a known pattern over many files, behind a settled design) can go to a cheaper coder instead, in Claude Code only, and does when the user asked for that and it fits: [`delegate.md`](delegate.md).
2. **With `--afk`** neither of them stops the run: the contract stands in for `/tdd`'s approval, and where delegating would need an answer, use `/tdd`.
3. **Commit** through `/git-commit`, naming the unit and its stories (`U2.3`, `US-4`). With a plan, first add the unit's ID to the `Built:` line under the design doc's §3.n.9, a line of its own that you add if it is missing (`Built: U2.1, U2.3`), in the unit commit itself, so that the record survives a squash merge, with the other plan edits of [`planned-slice.md`](planned-slice.md) *While you build*; for a hosted plan, add it to the run-local `Built:` record (line 3 of `<args>`), never to the hosted plan. Then check the request log: `~/.config/devkit/bin/devkit-requests`.
4. **Checkpoint.** Interactive: show the result, what differs from the design, and the new questions, blockers first, then go on. Only a blocker waits.

What differs from the design (a changed signature, a moved file, an extra test) is a deviation: note it for the PR body. One that changes a story or a `D-n` is a blocker question.

## 4. Docs impact

In every mode and size: search the README, `CLAUDE.md` / `AGENTS.md`, the ADRs and the plan for the commands, flags, files and behaviour you touched, and correct what is no longer true.

## 5. Open the PR

Run the request log's check, and build every `this PR` row still open; for one you can't finish, see [`request-log.md`](../../share/planner/request-log.md) *Closing*. Then:

1. **The closing commit** holds the docs, and with a plan what [`planned-slice.md`](planned-slice.md) *The closing commit* lists.
2. **Push:** run `state.sh` now (§1 *Where the branch stands*). Write the values of its `remote:`, `push remote:` and `base branch:` lines, without the labels, into a new `mktemp` file, `<push>`, one per line, with line 1 empty when `remote:` is empty. Then:

   ```bash
   sh "<this skill>/scripts/push.sh" "<push>"
   ```

   Three stops need the user in every mode, `--afk` included, and until they answer nothing is pushed, opened or updated: the base branch is `production` (they confirm a PR against production for this very PR), the push remote is `.` (the branch is set to push nowhere hosted: which remote?), or it has several push URLs (which repository?). Then push there yourself; the head is that remote's repository.

3. **Open it yourself.** The body is [`pr-body.md`](pr-body.md)'s.
   - **`open PR: #<n>`:** `gh pr edit <PR URL> --body-file <file>`, by URL, so that it can't land on another repository's PR of that number.
   - **`none`:** through `/pr`, against the `base branch` in the `base` repository.
   - **`unknown`:** look with `gh pr list --repo <base> --head <branch> --base <base branch> --state open --json number,url,headRepositoryOwner,headRepository`, and count only a PR whose head owner and repository are the `head`. `base` or `head` is `unknown` too → ask the user which repositories.

   Its URL goes on the request log's `pr:` line.

## 6. Go on, or hand off

**Close.** Report first: the PR's URL, the units built and not built, the request log's open rows by level (run its check first), every question with its status, the docs you changed, and for a plan what [`planned-slice.md`](planned-slice.md) *The report* adds.

**Interactive.** Show the PR body's `## Assumptions & Deviations` and `## Not built` too. Ask an open blocker question now and wait. Otherwise go on to `/pr-review` in the same turn, for exactly this PR: `gh pr view <N> --json url -q .url` must print the URL you just reported; when it prints another, stop and show both.

**AFK.** Read `gh pr view <PR URL> --json isCrossRepository -q .isCrossRepository`. Run `/afk-merge <PR URL> --no-question-block` when the plan line can't reach the review: no plan folder, a plan outside the PR's repository, or a fork's PR (`true`, or no answer). Otherwise run `/afk-merge <PR URL>`. Always give the URL: a branch name can match a fork's branch too.
