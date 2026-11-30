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
- **The working tree is clean** (`git status --porcelain` prints nothing), on a feature branch or
  in a worktree of its own. Then every later change is yours or a coder's, which is what makes the
  snapshots below attributable. If the tree is dirty, ask the user to commit or move that work
  first; never stage, stash or commit it for them.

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

Write the spec to a file (e.g. `/tmp/delegate-<slug>.md`) so the coder reads it verbatim and it
survives context compaction. `spec-template.md`, next to this SKILL.md in the installed skill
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

- **Dependent chunks (each builds on the last)** → **sequential.** Delegate chunk 1, review the diff,
  only then release chunk 2. This catches drift before it compounds.
- **Independent chunks (no ordering between them)** → **parallel fan-out**, but only when their
  file lists are disjoint. Coders share one working tree, so two chunks that both touch a file
  (a shared index, a route table) overwrite each other. Serialize overlapping chunks.
  To fan out, either spawn multiple `low-effort-coder` agents at once, or use a `Workflow` with `agent(prompt, {agentType:
  'low-effort-coder'})`. Always name the agent type: an inline `{effort: 'low'}` agent is the
  default agent at low effort and never sees the coder's contract, tool limits or turn cap.
  Disjoint files are not enough for verification: parallel coders running checks in one tree race
  on build output, caches, ports and test databases, and one coder's half-done edit can break
  another's typecheck. A parallel coder runs a check only when it builds nothing shared and touches
  no shared resource (a single lint target, a pure unit test file in an interpreted language).
  Otherwise the coders skip verification and you run every check serially after the fan-out.
  Then review the merged result.

**Never fire-all-then-review-once for dependent work** — a wrong turn in chunk 1 silently poisons
chunks 2..N before you look.

Before each delegation, snapshot every file that differs from `HEAD` (your `--tdd` tests, earlier
accepted chunks). The snapshot lives outside git, so it touches neither the index nor the history,
and nothing the coder does can change it:

```bash
snap="$(mktemp -d)"   # once per run: owner-only. Write its path at the top of the spec file.
git status --porcelain -uall > "$snap/chunk<N>.status"
git ls-files -z -m -o --exclude-standard \
  | xargs -0 sh -c 'for p; do [ -e "$p" ] && printf "%s\0" "$p"; done' _ \
  | tar --null -cf "$snap/chunk<N>.tar" -T -
mkdir "$snap/chunk<N>" && tar -xf "$snap/chunk<N>.tar" -C "$snap/chunk<N>"
```

A file's baseline is its copy in `$snap/chunk<N>/` if it has one, otherwise `HEAD`. The pipeline
works with nothing dirty and skips deleted paths. For a parallel fan-out, take one snapshot before
spawning. Delegate by spawning the coder
with the spec file path, the mode, the chunk, and the verification decision:

> Implement chunk N of the spec at `/tmp/delegate-<slug>.md`, `<--tdd | --spec>` mode. Follow the
> contract in your agent definition: exactly the spec, stop-and-report on ambiguity, no commits.
> (`--tdd`: the tests are frozen. `--spec`: write tests only where the spec asks.)
> Verification: `<run: the chunk's command>` | `<skip: the manager runs checks after the fan-out>`.
> Report edits as file:line and the verification you ran or skipped.

Always state the verification line. In a parallel fan-out where checks must wait (above), it says
skip, so two coders never build in the same tree at once.

## Step 4 — Review gate (you, at high effort; NON-optional)

A low-effort coder **will** produce more slop than you would. The review is the safety mechanism,
not a formality. Skipping or skimming it defeats the entire point of the skill.

For each returned chunk, check the diff against the spec:

- Did it do what the spec said — and **only** that? (drift, scope creep, files it shouldn't have touched)
- **Anti-gaming check:** is this a *general implementation*, or a *test-shaped shim*? Look for
  hardcoded expected outputs, special-cased test inputs, `try/catch` that swallows, or a silenced/
  loosened assertion. A green suite is necessary, not sufficient — your own project rules ("never
  patch a test to pass", "green after a destructive refactor is suspicious") apply doubly here.
- **`--tdd`: the tests are untouched.** Each test file must match its baseline
  (`diff -r "$snap/chunk<N>/<test path>" <test path>`). Any change is a contract breach: restore
  the baseline copy and treat the chunk as failed.
- Run the chunk's verification command yourself. Don't trust the coder's report that it passed — confirm.
  Use the chunk's targeted command: in sequential `--tdd` later chunks' tests don't exist yet, and
  the full-suite command is the final gate in Step 5.

On drift, re-instruct cheaply: point the coder at the *specific* deviation ("line 42 hardcodes the
return; implement the general case") rather than re-explaining the whole task. Continue the same
coder (it keeps its context) rather than spawning a new one.

- **Two failed fixups on one chunk → take it over yourself.** More review rounds cost more than the
  delegation saved.
- **The coder stopped early** (a spec gap, or it ran out of turns without a report): diff each
  changed file against its baseline. Keep the edits that match the spec, and revert rejected hunks
  by editing them out. Copy the whole baseline back only when every change in that file goes.
  Delete created files that don't match. Then fix the spec and re-delegate only the remainder.
- **Paths outside the chunk's list changed** (compare `git status --porcelain -uall` with the saved
  status). git shows that a path changed, not who changed it: it may be this coder, a sibling, or
  the user. Revert only what you can attribute to this coder (its report or transcript names the
  edit), and report the rest to the user.

## Step 5 — Finish

Once chunks pass review, run the full gates yourself: the spec's verification command, then the
project's build and full test/e2e per its rules. Only when all are green, commit via the
`git-commit` skill / `git-master` (the coder never commits). Then delete the snapshot directory.

## Anti-patterns

- **Delegating before the spec is tight.** Garbage in, slop out — and low effort won't rescue a
  loose spec, it will confidently run off the road.
- **Reviewing loosely.** The review is where the correctness comes from. A rubber-stamp review
  converts token savings into shipped bugs.
- **Letting the coder plan or make design calls.** It's at low effort — it plans badly. Every design
  decision is yours.
- **Delegating logic-dense or ambiguous work.** You'll pay the spec cost with no implementation
  savings, then pay again in review cycles. Just write it yourself.
