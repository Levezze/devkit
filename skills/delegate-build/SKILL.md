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
- **The checkout is clean and the run is reserved:** run the block below from your checkout, on
  a feature branch (never `main`, `production` or a release branch), with a slug of lowercase
  letters, digits and hyphens.

The block checks the tree is clean, and stops if `git status` fails. It ignores registered worktrees, which git lists as untracked
when they sit inside the checkout. Then it reserves the run: `mkdir` of `/tmp/delegate-<slug>`
either succeeds or fails, so two runs never share a run directory or the `delegate/<slug>/` branch
namespace. On `STOP`, ask the user about a dirty tree (never stage, stash or commit it for them),
or pick another slug. On success it prints `RUN=`: that path is `<run>` in every later block. Its
`ledger` records your branch and checkout, so a later block can tell when it runs somewhere else.
Its `frozen` file lists the frozen tests (Step 3).

```bash
SLUG="<slug>"; RUN="/tmp/delegate-$SLUG"
TOP=$(git rev-parse --show-toplevel 2>/dev/null) || TOP=""
BR=$(git symbolic-ref --quiet --short HEAD 2>/dev/null) || BR=""
case $SLUG in ""|*[!a-z0-9-]*) SLUG="" ;; esac
if [ -z "$SLUG" ]; then echo "STOP: the slug must be lowercase letters, digits and hyphens"
elif [ -z "$TOP" ] || [ -z "$BR" ] || ! cd "$TOP"; then echo "STOP: not on a branch in a git checkout"
else
  ST=$(git diff --cached --name-only && git -c core.quotePath=false status --porcelain=v1 -uall --no-renames) || ST="git status failed"
  DIRTY=$(printf '%s\n' "$ST" | while IFS= read -r l; do [ -n "$l" ] || continue
    p=${l#???}; case $l in ("?? "*/) git worktree list --porcelain | grep -Fxq "worktree $TOP/${p%/}" && continue ;; esac; printf '%s\n' "$l"; done)
  if [ -n "$DIRTY" ]; then printf 'STOP: the checkout is not clean:\n%s\n' "$DIRTY"
  elif ! mkdir -m 700 "$RUN" 2>/dev/null; then echo "STOP: $RUN exists: another run holds this slug"
  elif [ -n "$(git for-each-ref --format=x "refs/heads/delegate/$SLUG")" ]; then rmdir "$RUN"; echo "STOP: branches under delegate/$SLUG exist"
  else printf 'manager-branch %s\nmanager-toplevel %s\n' "$BR" "$TOP" > "$RUN/ledger" && : > "$RUN/frozen" && echo "RUN=$RUN"; fi
fi
```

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

Write the spec to `<run>/spec.md` so the coder reads it verbatim and it survives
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
finished on its branch, and only a reviewed tree reaches your branch.

- **Chunk base.** Before you capture it, commit every file you wrote that the chunk needs, through
  the `git-commit` skill: tests in either mode, fixtures, a shared type. The coder's worktree
  starts from a commit, so a file that exists only in your checkout never reaches it. If a hook
  refuses a commit with red tests, ask the user; never skip the hook. The chunk base is then your
  `HEAD`, holding earlier chunks too; fan-out siblings share one. It never changes for the chunk,
  whatever attempt you are on.
- **Attempt start.** Attempt 1 starts at the chunk base. A retry starts at the base to restart, or
  at a rejected attempt's tip to build on it, and is still reviewed against the chunk base, so an
  edit it inherits is caught.
- **Branch.** `delegate/<slug>/c<N>-r<k>`: chunk N, attempt k. The coder creates it from the
  attempt start as its first act, so the run never depends on where Claude Code bases a worktree
  or what it names the branch.
- **Frozen tests.** `<run>/frozen` holds one `<SHA> <path>` line per test you wrote, in either
  mode, the SHA being the chunk base that first held it. To extend a frozen test for a later
  chunk, commit the extension on its own and move its baseline with the block at the end of this
  section. Never name the file to the coder.
- **Ledger.** `<run>/ledger` holds every attempt, each review's `onto` and `tip`, and every
  outcome. After a compaction, re-read it
  and rebuild the rest from `git for-each-ref 'refs/heads/delegate/<slug>/*'` and
  `git worktree list --porcelain`.

Before each spawn, record the attempt with its chunk base and start:

```bash
RUN="<run>"; BR="<branch>"
BASE=$(git rev-parse --verify --quiet "<base>^{commit}") || BASE=""
FROM=$(git rev-parse --verify --quiet "<from>^{commit}") || FROM=""
if [ -z "$BASE" ] || [ -z "$FROM" ]; then echo "STOP: the chunk base or the attempt start is not a commit"
elif ! git merge-base --is-ancestor "$BASE" "$FROM"; then echo "STOP: the attempt start does not descend from the chunk base"
elif grep -q "^attempt $BR " "$RUN/ledger"; then echo "STOP: $BR is already in the ledger: use the next attempt number"
else printf 'attempt %s base=%s from=%s\n' "$BR" "$BASE" "$FROM" >> "$RUN/ledger" && echo "attempt $BR from=$FROM"; fi
```

Then spawn the coder with `isolation: "worktree"` (its agent definition sets the same, so a
forgotten parameter still isolates it):

> Implement chunk N of the spec at `<run>/spec.md`, `<--tdd | --spec>` mode. Follow the contract in
> your agent definition. Manager checkout: `<absolute path>`. Start: `<from SHA>`.
> Branch: `delegate/<slug>/c<N>-r<k>`.
> (`--tdd`: the tests are frozen. `--spec`: write tests only where the spec asks.)
> Verification: `<run: setup command, then the chunk's command>` | `<skip>`.
> Report edits as path:line, the verification you ran or skipped, and your toplevel, branch and
> tip SHA.

A fresh worktree holds no ignored files: no installed dependencies, `.env` or build output. Name
the setup command in the verification line, or say skip and run the check yourself in Step 4.
Parallel coders also say skip when their checks share a port, a test database or another resource
outside the worktree.

Claude Code may place a coder's worktree inside your checkout, under `.claude/worktrees`. A commit
hook or linter that walks the whole tree may then scan it; if the user's does, tell them. A
worktree this skill re-attaches goes under `<run>`, outside the checkout.

To move a frozen test's baseline, write the test's path alone on one line to
`<run>/rebaseline-path` with your file tool, never through the shell. Then pass your commit that
extended it and the new chunk base. The block stops unless the file was unchanged from its old baseline up to your commit
and unchanged after it, so nothing but your extension moves the baseline.

```bash
RUN="<run>"; P=""; IFS= read -r P < "$RUN/rebaseline-path"
MB=$(sed -n 's/^manager-branch //p' "$RUN/ledger"); TOP=$(sed -n 's/^manager-toplevel //p' "$RUN/ledger")
CUR=$(git symbolic-ref --quiet --short HEAD 2>/dev/null) || CUR=""
NOW=$(git rev-parse --show-toplevel 2>/dev/null) || NOW=""
EXT=$(git rev-parse --verify --quiet "<commit>^{commit}") || EXT=""
NEW=$(git rev-parse --verify --quiet "<base>^{commit}") || NEW=""
OLD=$(P="$P" awk '{ i = index($(0), " "); if (substr($(0), i + 1) == ENVIRON["P"]) print substr($(0), 1, i - 1) }' "$RUN/frozen")
if [ -z "$TOP" ] || [ "$NOW" != "$TOP" ] || [ "$CUR" != "$MB" ] || ! cd "$TOP"; then echo "STOP: this is $CUR in $NOW; the ledger says $MB in $TOP: ask the user"
elif [ -z "$P" ] || [ -z "$EXT" ] || [ -z "$NEW" ] || [ -z "$OLD" ] || [ "$OLD" != "${OLD%%[!0-9a-f]*}" ]; then echo "STOP: $P has no single baseline, or a commit is missing"
elif ! git merge-base --is-ancestor "$OLD" "$EXT" || ! git merge-base --is-ancestor "$EXT" "$NEW"; then echo "STOP: the extension is not between the old baseline and the new chunk base"
elif ! git diff --quiet "$OLD" "$EXT^" -- ":(literal)$P"; then echo "STOP: $P changed after its baseline and before your extension: show the user git diff $OLD $EXT^ -- $P"
elif ! git diff --quiet "$EXT" "$NEW" -- ":(literal)$P"; then echo "STOP: $P changed after your extension"
else P="$P" N="$NEW" awk '{ i = index($(0), " "); if (substr($(0), i + 1) == ENVIRON["P"]) print ENVIRON["N"] " " ENVIRON["P"]; else print }' "$RUN/frozen" > "$RUN/frozen.new" && mv "$RUN/frozen.new" "$RUN/frozen" && echo "baseline of $P is $NEW"; fi
```

## Step 4 — Review gate (you, at high effort; NON-optional)

A low-effort coder **will** produce more slop than you would. The review is the safety mechanism,
not a formality. Skipping or skimming it defeats the entire point of the skill.

Work from the attempt's branch, never from the coder's report. Run this block from your checkout;
it writes nothing unless your branch and checkout match the ledger. It finds the branch's
worktree, or re-attaches it under `<run>` when its directory is gone, and confirms the worktree is
its own repository on that branch before writing there. It commits whatever the coder left
uncommitted, checks ancestry, and merges your branch into the coder's when a sibling or one of
your own commits landed after the chunk base, so what you review is what you integrate. It
records and prints the worktree, the chunk `base`, your `HEAD` as `onto`, and the `tip`; then every
changed path, both sides of a rename apart; `SUBMODULE:` for a gitlink change; and `FROZEN
CHANGED:` for a frozen test that differs from its baseline. `onto` is the chunk base until
something lands on your branch. After that the diff from `onto` is the chunk's own change, where
the diff from the base would also show the sibling's.

```bash
RUN="<run>"; BR="<branch>"
MB=$(sed -n 's/^manager-branch //p' "$RUN/ledger"); TOP=$(sed -n 's/^manager-toplevel //p' "$RUN/ledger")
BASE=$(awk -v b="$BR" '$(1) == "attempt" && $(2) == b { sub(/^base=/, "", $(3)); print $(3) }' "$RUN/ledger")
CUR=$(git symbolic-ref --quiet --short HEAD 2>/dev/null) || CUR=""
NOW=$(git rev-parse --show-toplevel 2>/dev/null) || NOW=""
if [ -z "$TOP" ] || [ "$NOW" != "$TOP" ] || [ "$CUR" != "$MB" ] || ! cd "$TOP"; then echo "STOP: this is $CUR in $NOW; the ledger says $MB in $TOP: ask the user"
elif [ -z "$BASE" ]; then echo "STOP: $BR has no attempt in $RUN/ledger"
elif ! git rev-parse --verify --quiet "refs/heads/$BR" >/dev/null; then echo "STOP: no branch $BR: the coder stopped before creating it; delegate the chunk again"
else
  WT=$(git worktree list --porcelain | awk -v b="branch refs/heads/$BR" '/^worktree /{ w = substr($(0), 10) } $(0) == b { print w }')
  if [ -n "$WT" ] && [ ! -d "$WT" ]; then git worktree unlock "$WT" 2>/dev/null; git worktree remove --force "$WT" && WT=""; fi
  [ -n "$WT" ] || { WT="$(mktemp -d "$RUN/wt.XXXXXX")/wt" && git worktree add -q "$WT" "$BR"; } || WT=""
  WTOP=$(cd "$(git -C "$WT" rev-parse --show-toplevel 2>/dev/null)" 2>/dev/null && pwd -P) || WTOP=""
  WREAL=$(cd "$WT" 2>/dev/null && pwd -P) || WREAL=""
  ONTO=$(git rev-parse HEAD)
  if [ -z "$WT" ] || [ -z "$WREAL" ] || [ "$WTOP" != "$WREAL" ] || [ "$(git -C "$WT" branch --show-current)" != "$BR" ]; then echo "STOP: no worktree of its own holds $BR (${WT:-none}): ask the user"
  elif git -C "$WT" rev-parse --verify --quiet MERGE_HEAD >/dev/null; then echo "STOP: a merge is in progress in $WT: resolve it, make a transport commit, run this again"
  elif ! LEFT=$(git -C "$WT" status --porcelain -uall); then echo "STOP: git status failed in $WT: ask the user"
  elif [ -n "$LEFT" ] && ! { git -C "$WT" add -A && git -C "$WT" -c core.hooksPath=/dev/null commit -q --no-verify --no-gpg-sign -m "wip: leftover"; }; then echo "STOP: could not commit the leftovers in $WT: ask the user"
  elif [ -n "$(git -C "$WT" status --porcelain -uall 2>&1)" ]; then echo "STOP: $WT still has uncommitted changes: ask the user"
  elif ! git merge-base --is-ancestor "$BASE" "$(git -C "$WT" rev-parse HEAD)"; then echo "STOP: $BR does not descend from its chunk base: discard the attempt"
  elif ! git merge-base --is-ancestor "$BASE" "$ONTO"; then echo "STOP: your branch no longer contains the chunk base: ask the user"
  elif ! git merge-base --is-ancestor "$ONTO" "$(git -C "$WT" rev-parse HEAD)" && ! git -C "$WT" -c core.hooksPath=/dev/null merge -q --no-ff --no-verify --no-gpg-sign --no-edit "$ONTO"; then
    if git -C "$WT" rev-parse --verify --quiet MERGE_HEAD >/dev/null; then echo "STOP: merging your branch into $BR conflicts: resolve it in $WT, make a transport commit, run this again"
    else echo "STOP: the merge into $BR did not start: fix the error above, run this again"; fi
  else
    TIP=$(git -C "$WT" rev-parse HEAD)
    printf 'review %s onto=%s tip=%s\n' "$BR" "$ONTO" "$TIP" >> "$RUN/ledger"
    printf 'worktree: %s\nbase: %s\nonto: %s\ntip: %s\n' "$WT" "$BASE" "$ONTO" "$TIP"
    git -c core.quotePath=false diff --no-renames --ignore-submodules=none --name-status "$ONTO" "$TIP"
    git diff --no-color --no-renames --ignore-submodules=none --raw "$ONTO" "$TIP" | grep -E '^:[0-7]+ 160000 |^:160000 ' | sed 's/^/SUBMODULE: /'
    while IFS= read -r L || [ -n "$L" ]; do P=${L#* }; [ "$P" = "$L" ] || git diff --quiet "${L%% *}" "$TIP" -- ":(literal)$P" || echo "FROZEN CHANGED: $P"; done < "$RUN/frozen"
  fi
fi
```

Then read `git diff <onto> <tip>` in full. A created file appears whole, so a creation-only chunk
reviews like any other.

- Did it do what the spec said — and **only** that? (drift, scope creep, files it shouldn't have
  touched)
- **Anti-gaming check:** is this a *general implementation*, or a *test-shaped shim*? Look for
  hardcoded expected outputs, special-cased test inputs, `try/catch` that swallows, or a
  silenced/loosened assertion. A green suite is necessary, not sufficient — your own project rules
  ("never patch a test to pass", "green after a destructive refactor is suspicious") apply doubly
  here.
- **`FROZEN CHANGED:` fails the attempt,** whether the coder made the edit or inherited it from the
  attempt it started on.
- **`SUBMODULE:`** is never integrated as is: ask the user.

**Shape the branch.** Every change on it is the coder's, so attribution is never in doubt. In its
worktree, revert each path outside the chunk's list with `git -C <worktree> restore
--source=<onto> --staged --worktree -- <path>`, which also removes a file the coder created. Make
any small fix by hand, then make a transport commit, `git -C <worktree> -c core.hooksPath=/dev/null
commit --no-verify --no-gpg-sign`: the coder's branch is transport, and the hooks run on your own
commit. Every commit that advances the branch (shaping, a
fix, a conflict resolution, a takeover) moves the tip, so run the review block again and use the
`tip` it prints from then on.

**Verify.** Run the chunk's verification command yourself in the worktree, after its setup command.
Don't trust the coder's report that it passed — confirm. Use the chunk's targeted command: in
sequential `--tdd` later chunks' tests don't exist yet, and the full-suite command is the final
gate in Step 5.

On drift, send a fixup to a fresh coder as attempt `r<k+1>`, started at the rejected attempt's tip
to build on it or at the chunk base to restart. Point it at the *specific* deviation ("line 42
hardcodes the return; implement the general case") rather than re-explaining the whole task. A
fresh attempt, not a resumed coder: whether a resumed agent keeps its worktree is undocumented.

- **Two failed fixups on one chunk → take it over yourself,** in the last attempt's worktree on
  its branch. More review rounds cost more than the delegation saved.
- **The coder stopped early** (a spec gap, or the turn cap): the review block has committed what
  it left. Finish the chunk on the branch, or discard the attempt. Then fix the spec before
  delegating the remainder.
- **Discard an attempt** by appending `status <branch> discarded` to the ledger. Once no later
  attempt still has to start from its tip, run the cleanup block below for it.

### Integrate an accepted chunk

Pass the `tip` from your last review-block run. The block stops unless all of these hold: it runs
on the branch and checkout the ledger recorded; your `HEAD` and the attempt's branch are exactly
the `onto` and `tip` that review recorded (otherwise run the review block again); the checkout is
clean; no submodule changes; and no changed path has a newline in its name. An empty change is
recorded and nothing is applied. Otherwise it writes the chunk into your working tree unstaged
(`git-commit` stops on anything already staged), with a patch no diff setting can reshape, and
lists every path in `<run>/paths`, both sides of a rename included.

```bash
RUN="<run>"; BR="<branch>"; TIP="<tip>"
MB=$(sed -n 's/^manager-branch //p' "$RUN/ledger"); TOP=$(sed -n 's/^manager-toplevel //p' "$RUN/ledger")
LAST=$(awk -v b="$BR" '$(1) == "review" && $(2) == b { l = $(3) " " $(4) } END { print l }' "$RUN/ledger")
CUR=$(git symbolic-ref --quiet --short HEAD 2>/dev/null) || CUR=""
NOW=$(git rev-parse --show-toplevel 2>/dev/null) || NOW=""
if [ -z "$TOP" ] || [ "$NOW" != "$TOP" ] || [ "$CUR" != "$MB" ] || ! cd "$TOP"; then echo "STOP: this is $CUR in $NOW; the ledger says $MB in $TOP: ask the user"
else
  ST=$(git diff --cached --name-only && git -c core.quotePath=false status --porcelain=v1 -uall --no-renames) || ST="git status failed"
  DIRTY=$(printf '%s\n' "$ST" | while IFS= read -r l; do [ -n "$l" ] || continue
    p=${l#???}; case $l in ("?? "*/) git worktree list --porcelain | grep -Fxq "worktree $TOP/${p%/}" && continue ;; esac; printf '%s\n' "$l"; done)
  if [ "$LAST" != "onto=$(git rev-parse HEAD) tip=$TIP" ]; then echo "STOP: your HEAD or the tip is not what the last review of $BR saw: run the review block again"
  elif [ "$(git rev-parse --verify --quiet "refs/heads/$BR")" != "$TIP" ]; then echo "STOP: $BR is not at the reviewed tip: run the review block again"
  elif [ -n "$DIRTY" ]; then printf 'STOP: the checkout is not clean: ask the user:\n%s\n' "$DIRTY"
  elif git diff --no-color --no-renames --ignore-submodules=none --raw HEAD "$TIP" | grep -Eq '^:[0-7]+ 160000 |^:160000 '; then echo "STOP: the chunk changes a submodule: ask the user"
  elif git diff --quiet --ignore-submodules=none HEAD "$TIP"; then printf 'status %s empty\n' "$BR" >> "$RUN/ledger"; echo "EMPTY: nothing to integrate"
  elif ! git diff -z --no-renames --ignore-submodules=none --name-only HEAD "$TIP" > "$RUN/paths.z"; then echo "STOP: could not list the changed paths: ask the user"
  elif ! LC_ALL=C tr -d '\n' < "$RUN/paths.z" | cmp -s - "$RUN/paths.z"; then echo "STOP: a changed path has a newline in its name, or the scan failed: ask the user"
  elif ! LC_ALL=C tr '\0' '\n' < "$RUN/paths.z" > "$RUN/paths"; then echo "STOP: could not write $RUN/paths: ask the user"
  elif ! git diff --no-ext-diff --no-textconv --no-color --ignore-submodules=none -U3 --src-prefix=a/ --dst-prefix=b/ --binary HEAD "$TIP" | git apply --whitespace=nowarn; then echo "STOP: git apply failed and changed nothing: ask the user"
  else echo "APPLIED: commit the paths in $RUN/paths"; fi
fi
```

On `APPLIED`, commit exactly the paths in `<run>/paths` through the `git-commit` skill /
`git-master` (the file is its `<list>`); this commit runs the hooks. A hook that rejects it leaves
the chunk applied in your checkout: it is accepted work now, so fix forward and commit again. Then
check the commit holds exactly the tree you reviewed:

```bash
RUN="<run>"; BR="<branch>"; TIP="<tip>"
MB=$(sed -n 's/^manager-branch //p' "$RUN/ledger"); TOP=$(sed -n 's/^manager-toplevel //p' "$RUN/ledger")
CUR=$(git symbolic-ref --quiet --short HEAD 2>/dev/null) || CUR=""
NOW=$(git rev-parse --show-toplevel 2>/dev/null) || NOW=""
if [ -z "$TOP" ] || [ "$NOW" != "$TOP" ] || [ "$CUR" != "$MB" ] || ! cd "$TOP"; then echo "STOP: this is $CUR in $NOW; the ledger says $MB in $TOP: ask the user"
else
  HT=$(git rev-parse --verify --quiet "refs/heads/$MB^{tree}") || HT=""
  TT=$(git rev-parse --verify --quiet "$TIP^{tree}") || TT=""
  if [ -z "$HT" ] || [ -z "$TT" ]; then echo "STOP: cannot read the tree of $MB or of $TIP: ask the user"
  elif [ "$HT" = "$TT" ]; then printf 'status %s integrated %s\n' "$BR" "$(git rev-parse "refs/heads/$MB")" >> "$RUN/ledger"; echo "INTEGRATED"
  else echo "DIFFERS from the reviewed tip:"; git -c core.quotePath=false diff --no-renames --ignore-submodules=none --name-status "$TIP" "refs/heads/$MB"; fi
fi
```

On `DIFFERS`, read `git diff <tip> HEAD`. A formatter hook's rewrite or your own fix is fine:
append `status <branch> integrated <commit>` to the ledger. Anything else means someone edited the
files meanwhile, so stop and ask the user. Never rewrite the commit. Fan-out siblings integrate
one at a time; the next one's review block merges your new `HEAD` in.

**Clean up the chunk** as soon as it is integrated, before any later gate runs: a stale worktree
inside your checkout may be scanned by repo-wide linters and tests. Pass `<refs>` as
`refs/heads/delegate/<slug>/c<N>-*` for every attempt of one chunk, or one attempt's full ref. For
each branch the block removes the worktree that still holds it, if any (`--force` discards the
verification output left there; everything in it is integrated or discarded), then deletes the
branch. It never runs `git worktree prune`, which would also drop another worker's offline
worktree.

```bash
RUN="<run>"; PAT="<refs>"
TOP=$(sed -n 's/^manager-toplevel //p' "$RUN/ledger")
if [ -z "$TOP" ] || ! cd "$TOP"; then echo "STOP: no checkout recorded in $RUN/ledger"
else
  git for-each-ref --format='%(refname:short)' "$PAT" | while IFS= read -r BR; do
    WT=$(git worktree list --porcelain | awk -v b="branch refs/heads/$BR" '/^worktree /{ w = substr($(0), 10) } $(0) == b { print w }')
    if [ -n "$WT" ]; then git worktree unlock "$WT" 2>/dev/null; git worktree remove --force "$WT" || { echo "STOP: could not remove $WT"; continue; }; fi
    git branch -q -D "$BR" && echo "removed $BR"
  done
fi
```

## Step 5 — Finish

Once every chunk is integrated and cleaned up, run the full gates yourself in your checkout: the
spec's verification command, then the project's build and full test/e2e per its rules. Run them
with the checkout clean, so what passes is what is committed. A gate fix is your own commit
through the `git-commit` skill.

After your last commit, check the frozen tests against their baselines once more, since a hook
rewrite or a gate fix can reach them after review:

```bash
RUN="<run>"
MB=$(sed -n 's/^manager-branch //p' "$RUN/ledger"); TOP=$(sed -n 's/^manager-toplevel //p' "$RUN/ledger")
CUR=$(git symbolic-ref --quiet --short HEAD 2>/dev/null) || CUR=""
NOW=$(git rev-parse --show-toplevel 2>/dev/null) || NOW=""
if [ -z "$TOP" ] || [ "$NOW" != "$TOP" ] || [ "$CUR" != "$MB" ] || ! cd "$TOP"; then echo "STOP: this is $CUR in $NOW; the ledger says $MB in $TOP: ask the user"
else while IFS= read -r L || [ -n "$L" ]; do P=${L#* }; [ "$P" = "$L" ] || git diff --quiet "${L%% *}" HEAD -- ":(literal)$P" || echo "FROZEN CHANGED: $P"; done < "$RUN/frozen"; echo "frozen check done"; fi
```

A `FROZEN CHANGED:` line is allowed only for an extension you made on purpose; name it to the
user. For anything else, show the user `git diff <SHA> HEAD -- <path>`.

Then run the cleanup block with `refs/heads/delegate/<slug>/*` to sweep any attempt still left, and
remove `<run>`. Claude Code may also leave the worktree of a coder that stopped before creating its
branch; `git worktree list` shows it on a branch outside `delegate/<slug>/`.

## Anti-patterns

- **Delegating before the spec is tight.** Garbage in, slop out — and low effort won't rescue a
  loose spec, it will confidently run off the road.
- **Reviewing loosely.** The review is where the correctness comes from. A rubber-stamp review
  converts token savings into shipped bugs.
- **Letting the coder plan or make design calls.** It's at low effort — it plans badly. Every design
  decision is yours.
- **Delegating logic-dense or ambiguous work.** You'll pay the spec cost with no implementation
  savings, then pay again in review cycles. Just write it yourself.
