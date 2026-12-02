---
name: delegate-build
description: "Manager-and-coder implementation loop (Claude Code only). The main agent (high effort) writes a tight spec and reviews; a low-effort subagent on the same model does the mechanical implementation, saving reasoning tokens without dropping capability. Use ONLY for voluminous-but-mechanical work behind a settled design — apply a known pattern across N files, scaffold, mechanical refactor, transcribe an agreed design. Modes: --tdd (manager writes failing tests, coder makes them green) and --spec (tight spec, coder implements). Not for exploratory, ambiguous, or judgment-heavy work."
---

# Delegate Build

You (the main agent, running at high/xhigh effort) act as the **manager**: you plan tightly and
review rigorously. A `low-effort-coder` subagent — same model, `effort: low` — does the mechanical
implementation. You save reasoning tokens on the typing-heavy part while keeping the judgment where
judgment belongs: with you.

This works only under discipline. The rest of this skill is that discipline.

## THE GATE — read this first, it is counter-intuitive

**The savings are conditional, and misapplying this skill loses money while feeling productive.**

To make low-effort implementation *safe*, you must write a spec with exact files, signatures, and
pseudo-diffs. For **logic-dense** work, writing that spec IS ~80% of the cognitive work of just
writing the code — so you save nothing and add spec-writing + review overhead on top.

**Delegate ONLY when implementation is voluminous-but-mechanical:**

- apply a known pattern across N modules/files
- scaffold boilerplate (CRUD endpoints, DTOs, adapters) from a fixed shape
- mechanical refactor across many files (rename-and-rewire, extract, signature change)
- transcribe an already-settled design into code

The test: **if writing the spec costs as much as writing the code, don't delegate — just write it.**

**Do NOT use for:** exploratory/ambiguous work (the planning *is* the work), trivial one-liners
(delegation overhead > savings), or anything needing a design decision mid-implementation.

> **Claude Code only.** The `effort`-pinned subagent and the Agent tool are Claude Code features.
> On Codex, Cursor and Antigravity there is no low-effort worker to delegate to — this skill degrades to "manager
> implements directly." Don't try to fake the delegation elsewhere.

## Step 0 — Preconditions (check before writing any spec)

- **Your own effort is high or xhigh.** Nothing in this skill raises it: you plan and review at
  whatever effort the session runs at. If the session is at low or medium effort, tell the user and
  stop — a low-effort manager over a low-effort coder is the failure this skill exists to avoid. If
  you cannot tell what effort the session runs at, ask the user before going on.
- **The `low-effort-coder` agent is available:** it appears in the Agent tool's list of agent
  types. That list is the real gate. If it is missing but `~/.claude/agents/low-effort-coder.md`
  exists, Claude Code needs a restart to load it; if the file is missing too, the user needs devkit's
  `agents` package, which ships separately from `skills`. Either way, tell the user, or implement
  directly without delegating.
- **The working tree is clean** and on a feature branch, never `main`, `production` or a release
  branch. Run git from `git rev-parse --show-toplevel`. Clean means `git status --porcelain -uall
  -- . ':!.claude/worktrees'` prints nothing; the exclude skips the coders' worktrees, which git
  lists as untracked once they exist. If the tree is dirty, ask the user to commit or move that work
  first; never stage, stash or commit it for them.
- **The slug is free:** `git branch --list 'delegate/<slug>/*'` prints nothing and
  `/tmp/delegate-<slug>.md` does not exist. Every branch this run creates lives under
  `delegate/<slug>/`, so two runs never share a name.

## Step 1 — Plan gate (blocking; you, at high effort)

Steps 1–3 are one planning pass that ends in a single spec file: the checklist below, the mode
(Step 2) and the chunks (Step 3). Nothing goes to a coder until all three are written.

Produce a spec tight enough that implementation is mechanical. It must pass this checklist — if you
can't fill it in, the task isn't ready: plan more, or don't delegate.

- [ ] **Exact files** to change, create and delete, by path.
- [ ] **Exact signatures/types** — function sigs, schema shapes, the concrete contract.
- [ ] **Pseudo-diffs or precise edit descriptions** per file — what changes, where, to what.
  Required in `--spec`. In `--tdd` the failing tests carry the behavior, so file, signature and
  boundary level is enough.
- [ ] **Do-not-touch boundaries** — files/functions/tests the coder must not modify.
- [ ] **Acceptance criteria** — how "done" is judged.
- [ ] **Verification command** — the exact `build` / `test` / `lint` invocation that gates the work.

Write the spec to `/tmp/delegate-<slug>.md` so the coder reads it verbatim and it survives
context compaction. Write every path relative to the repository root: the coder works in its own
worktree, so an absolute path into your checkout points it at the wrong tree. `spec-template.md`, next to this SKILL.md in the installed skill
directory (not the project you are working in), is the checklist to fill in.

## Step 2 — Pick the mode

- **`--tdd`** — you write the **failing tests** (the behavior contract) and the spec; the coder
  makes them green without touching the tests. The tests replace per-file pseudo-diffs for
  behavior, so the spec can stay at file, signature and boundary level; the coder may choose
  internals inside the named files as long as the result is a general implementation. Anything
  else the tests and spec leave open is still a gap the coder reports.
  - **Write each sequential chunk's tests just before you delegate that chunk,** not all up front.
    In typed or compiled projects, tests that name symbols a later chunk creates break the build
    for the chunk in progress.
  - **Watch each chunk's tests fail before handing it off.** Run the chunk's targeted command and
    confirm the intended assertion fails for the right reason. A test that already passes against
    the old code passes every later gate while proving nothing.
  - **Commit the chunk's failing tests** through the `git-commit` skill before you delegate it.
    The coder's worktree starts from a commit, so tests that exist only in your checkout never
    reach it. If a hook refuses a commit with red tests, ask the user; never skip the hook.
  - *Precondition:* the design is already settled. Because this is transcription of a known design —
    not discovery — writing the tests up front is NOT the horizontal-slicing that `/tdd` forbids.
    That prohibition is about outrunning your headlights on an *undiscovered* design; here there's
    nothing to discover. If the design is NOT settled, you're in the wrong skill — go plan/`/tdd` first.
- **`--spec`** — you write a tight spec; the coder implements.
  - **The coder's own tests are suspect.** A low-effort worker writes exactly the shape-testing,
    breakage-insensitive tests `/tdd` condemns. So either **you** write the tests in this mode too,
    or your review scrutinizes the coder's tests as hard as its code. Don't let coder-authored tests
    pass unreviewed — a green suite of bad tests is worse than no suite.

## Step 3 — Chunk and choose cadence

Split the work, then let the **dependency structure** pick the cadence:

- **Dependent chunks (each builds on the last)** → **sequential.** Delegate chunk 1, review and
  integrate it, only then release chunk 2. This catches drift before it compounds.
- **Independent chunks (no ordering between them)** → **parallel fan-out.** Each coder works in its
  own worktree, so overlapping file lists no longer overwrite each other; the overlap surfaces as a
  conflict you resolve at integration (Step 4). Spawn several `low-effort-coder` agents in one
  message, or use a `Workflow` with `agent(prompt, {agentType: 'low-effort-coder'})`. Always name
  the agent type: an inline `{effort: 'low'}` agent is the default agent at low effort and never
  sees the coder's contract, tool limits, turn cap or worktree isolation.

**Never fire-all-then-review-once for dependent work** — a wrong turn in chunk 1 silently poisons
chunks 2..N before you look.

### Each coder gets its own worktree

The coder's committed branch is the run's record of what it did. Your checkout, index and history
are never a recovery mechanism: a rejected chunk is discarded with its branch, a partial one is
finished on its branch, and only a reviewed commit reaches your branch.

- **Base.** The chunk's base is your branch's `HEAD` when you delegate it, a commit that holds
  everything the chunk needs: earlier chunks and, in `--tdd`, its failing tests. Siblings in a
  fan-out share one base. The commit is immutable and lives on your branch, so it is the baseline
  every review diffs against.
- **Branch.** `delegate/<slug>/c<N>-r<k>`: chunk N, attempt k. The coder creates it from the base
  as its first act, so the run never depends on where Claude Code bases a worktree or what it names
  the branch.
- **Ledger.** Append one line per attempt to the spec file's `## Run ledger`: branch, base SHA and
  status (`delegated`, `accepted <tip>`, `integrated <commit>`, `discarded`). After a compaction,
  re-read the ledger and rebuild the rest from `git branch --list 'delegate/<slug>/*'` and
  `git worktree list --porcelain`.

Delegate by spawning the coder with `isolation: "worktree"` (its agent definition sets the same, so
a forgotten parameter still isolates it):

> Implement chunk N of the spec at `/tmp/delegate-<slug>.md`, `<--tdd | --spec>` mode. Follow the
> contract in your agent definition. Manager checkout: `<absolute path>`. Base: `<base SHA>`.
> Branch: `delegate/<slug>/c<N>-r<k>`.
> (`--tdd`: the tests are frozen. `--spec`: write tests only where the spec asks.)
> Verification: `<run: setup command, then the chunk's command>` | `<skip>`.
> Report edits as path:line, the verification you ran or skipped, and your toplevel, branch and
> tip SHA.

A fresh worktree holds no ignored files: no installed dependencies, `.env` or build output. Name
the setup command in the verification line, or say skip and run the check yourself in Step 4.
Parallel coders also say skip when their checks share a port, a test database or another resource
outside the worktree.

## Step 4 — Review gate (you, at high effort; NON-optional)

A low-effort coder **will** produce more slop than you would. The review is the safety mechanism,
not a formality. Skipping or skimming it defeats the entire point of the skill.

For each returned chunk, work from its branch, never from the coder's report:

1. **Find it.** `git rev-parse delegate/<slug>/c<N>-r<k>` is the tip; `git worktree list
   --porcelain` gives the worktree that holds the branch. No branch: the coder stopped before
   creating it, so delegate the chunk again. A branch with no worktree (Claude Code may remove a
   clean one when the agent ends): `git worktree add <path> <branch>` gives it one.
2. **Commit leftovers.** If `git -C <worktree> status --porcelain -uall` prints anything, the coder
   stopped before committing (turn cap, crash). It is all the coder's: commit it there with
   `git -C <worktree> add -A && git -C <worktree> commit --no-verify -m "wip: leftover"`.
3. **Check ancestry.** `git merge-base --is-ancestor <base> <tip>` must succeed. If it fails, the
   branch was rebuilt off the base: discard the attempt.
4. **Read the whole change.** `git diff --name-status <base> <tip>` lists every created (A),
   deleted (D) and changed path, and `git diff <base> <tip>` shows content, mode and symlink
   changes. A created file appears in full, so a creation-only chunk reviews like any other.
   - Did it do what the spec said — and **only** that? (drift, scope creep, files it shouldn't
     have touched)
   - **Anti-gaming check:** is this a *general implementation*, or a *test-shaped shim*? Look for
     hardcoded expected outputs, special-cased test inputs, `try/catch` that swallows, or a
     silenced/loosened assertion. A green suite is necessary, not sufficient — your own project
     rules ("never patch a test to pass", "green after a destructive refactor is suspicious")
     apply doubly here.
   - **`--tdd`: the tests are untouched.** `git diff --quiet <base> <tip> -- <test paths>` must
     succeed. Any change to a frozen test fails the attempt.
5. **Shape the branch.** Every change on the branch is the coder's, so attribution is never in
   doubt. In its worktree, revert each path outside the chunk's list to the base (`git -C
   <worktree> restore --source=<base> --staged --worktree -- <path>`, which also removes a file the
   coder created), make any small fix by hand, and commit. Re-read the diff from the new tip.
6. **Verify.** Run the chunk's verification command yourself in the worktree, after its setup
   command. Don't trust the coder's report that it passed — confirm. Use the chunk's targeted
   command: in sequential `--tdd` later chunks' tests don't exist yet, and the full-suite command
   is the final gate in Step 5.

On drift, send a fixup to a fresh coder as attempt `r<k+1>`, based on the rejected attempt's tip
to build on it, or on the chunk's base to restart. Point it at the *specific* deviation ("line 42
hardcodes the return; implement the general case") rather than re-explaining the whole task. A
fresh attempt, not a resumed coder: whether a resumed agent keeps its worktree is undocumented.
Earlier attempts stay on their branches until cleanup.

- **Two failed fixups on one chunk → take it over yourself,** in the last attempt's worktree on
  its branch. More review rounds cost more than the delegation saved.
- **The coder stopped early** (a spec gap, or the turn cap): review what its branch holds exactly
  as above. Keep it and finish the chunk on the branch, or discard the attempt. Then fix the spec
  before delegating the remainder.

### Integrate an accepted chunk

1. **Your checkout is clean.** Run the Step 0 status check and `git diff --cached --name-only`;
   both print nothing. Anything there is someone else's: ask the user, and touch none of it.
2. **Bring your branch into the chunk.** If your `HEAD` is no longer an ancestor of the tip (a
   fan-out sibling landed first), merge your branch into the coder's branch in its worktree
   (`git -C <worktree> merge <your HEAD SHA>`), resolve any conflict there, then review the
   resolution and verify again. Conflicts are always resolved in the coder's worktree, never in
   your checkout.
3. **Apply it.** `git diff --binary HEAD <tip> | git apply` writes the chunk into your working
   tree unstaged (creations, deletions, modes and symlinks included); `git diff --name-only HEAD
   <tip>` lists its paths. Step 1's clean check is what keeps it off anyone else's edits.
4. **Commit** exactly those paths through the `git-commit` skill / `git-master` (the coder's
   commits are transport; this one runs the hooks). A hook that rejects it leaves the chunk
   applied in your checkout: it is accepted work now, so fix forward and commit again. Then
   `git diff --quiet <tip> HEAD` must succeed: the commit holds exactly the tree you reviewed.
   If it fails, read `git diff <tip> HEAD`; a formatter hook's rewrite or your own fix is fine,
   anything else means someone edited the files meanwhile, so stop and ask the user. Never
   rewrite the commit. Mark the ledger `integrated <commit>`. Fan-out siblings integrate one at
   a time, each against the new `HEAD`.

## Step 5 — Finish

Once every chunk is integrated, run the full gates yourself in your checkout with the Step 0 status
check clean, so what passes is what is committed: the spec's verification command, then the
project's build and full test/e2e per its rules. A gate fix is your own commit through the
`git-commit` skill.

**Clean up** after the last commit, and only for this run's branches. For each branch in
`git branch --list 'delegate/<slug>/*'`, whose work is integrated or discarded: find its worktree in
`git worktree list --porcelain`, confirm `git -C <worktree> status --porcelain -uall` prints
nothing (commit leftovers there first if you still need to read them), then `git worktree unlock
<worktree>` (Claude Code locks the worktrees it creates; ignore "not locked"), `git worktree remove
--force <worktree>` (force only covers ignored build output), and `git branch -D <branch>`. Claude
Code sweeps a worktree a coder left before creating its branch.

## Anti-patterns

- **Delegating before the spec is tight.** Garbage in, slop out — and low effort won't rescue a
  loose spec, it will confidently run off the road.
- **Reviewing loosely.** The review is where the correctness comes from. A rubber-stamp review
  converts token savings into shipped bugs.
- **Letting the coder plan or make design calls.** It's at low effort — it plans badly. Every design
  decision is yours.
- **Delegating logic-dense or ambiguous work.** You'll pay the spec cost with no implementation
  savings, then pay again in review cycles. Just write it yourself.
