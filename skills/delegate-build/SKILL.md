---
name: delegate-build
description: "Manager-and-coder implementation loop. The main agent (high effort) writes a tight spec and reviews; a low-effort subagent on the same model does the mechanical implementation, saving reasoning tokens without dropping capability. Use ONLY for voluminous-but-mechanical work behind a settled design — apply a known pattern across N files, scaffold, mechanical refactor, transcribe an agreed design. Modes: --tdd (manager writes failing tests, coder makes them green) and --spec (tight spec, coder implements). Not for exploratory, ambiguous, or judgment-heavy work."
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
> On Codex/Cursor there is no low-effort worker to delegate to — this skill degrades to "manager
> implements directly." Don't try to fake the delegation elsewhere.

## Step 0 — Preconditions (check before writing any spec)

- **Your own effort is high or xhigh.** Nothing in this skill raises it: you plan and review at
  whatever effort the session runs at. If the session is at low or medium effort, tell the user and
  stop — a low-effort manager over a low-effort coder is the failure this skill exists to avoid.
- **The `low-effort-coder` agent is installed** (`~/.claude/agents/low-effort-coder.md`, or it shows
  in the Agent tool's list). It ships in devkit's `agents` package, separate from `skills`. If it is
  missing, tell the user to install that package, or implement directly without delegating.

## Step 1 — Plan gate (blocking; you, at high effort)

Produce a spec tight enough that implementation is mechanical. It must pass this checklist — if you
can't fill it in, the task isn't ready: plan more, or don't delegate.

- [ ] **Exact files** to change (and files to create), by path.
- [ ] **Exact signatures/types** — function sigs, schema shapes, the concrete contract.
- [ ] **Pseudo-diffs or precise edit descriptions** per file — what changes, where, to what.
- [ ] **Do-not-touch boundaries** — files/functions/tests the coder must not modify.
- [ ] **Acceptance criteria** — how "done" is judged.
- [ ] **Verification command** — the exact `build` / `test` / `lint` invocation that gates the work.

Write the spec to a file (e.g. `/tmp/delegate-<slug>.md`) so the coder reads it verbatim and it
survives context compaction. `spec-template.md`, next to this SKILL.md in the installed skill
directory (not the project you are working in), is the checklist to fill in.

## Step 2 — Pick the mode

- **`--tdd`** — you write the **failing tests** (the behavior contract) plus a thin spec; the coder
  makes them green without touching the tests.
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
  Then review the merged result.

**Never fire-all-then-review-once for dependent work** — a wrong turn in chunk 1 silently poisons
chunks 2..N before you look.

Delegate by spawning the coder with the spec file path + the mode + the specific chunk:

> Implement chunk N of the spec at `/tmp/delegate-<slug>.md`, `--tdd` mode. Follow the contract in
> your agent definition: exactly the spec, don't touch tests, stop-and-report on ambiguity, no
> commits. Report edits as file:line and the verification command you ran.

## Step 4 — Review gate (you, at high effort; NON-optional)

A low-effort coder **will** produce more slop than you would. The review is the safety mechanism,
not a formality. Skipping or skimming it defeats the entire point of the skill.

For each returned chunk, check the diff against the spec:

- Did it do what the spec said — and **only** that? (drift, scope creep, files it shouldn't have touched)
- **Anti-gaming check:** is this a *general implementation*, or a *test-shaped shim*? Look for
  hardcoded expected outputs, special-cased test inputs, `try/catch` that swallows, or a silenced/
  loosened assertion. A green suite is necessary, not sufficient — your own project rules ("never
  patch a test to pass", "green after a destructive refactor is suspicious") apply doubly here.
- Run the chunk's verification command yourself. Don't trust the coder's report that it passed — confirm.
  In sequential `--tdd`, later chunks' tests are still red by design, so each chunk needs its own
  targeted command; the full-suite command is the final gate in Step 5.

On drift, re-instruct cheaply: point the coder at the *specific* deviation ("line 42 hardcodes the
return; implement the general case") rather than re-explaining the whole task.

## Step 5 — Finish

Once chunks pass review and the full verification is green **by your own run**, commit via the
`git-commit` skill / `git-master` (the coder never commits). Then the usual gates — the project's
build, full test/e2e per its rules — before declaring done.

## Anti-patterns

- **Delegating before the spec is tight.** Garbage in, slop out — and low effort won't rescue a
  loose spec, it will confidently run off the road.
- **Reviewing loosely.** The review is where the correctness comes from. A rubber-stamp review
  converts token savings into shipped bugs.
- **Letting the coder plan or make design calls.** It's at low effort — it plans badly. Every design
  decision is yours.
- **Delegating logic-dense or ambiguous work.** You'll pay the spec cost with no implementation
  savings, then pay again in review cycles. Just write it yourself.
