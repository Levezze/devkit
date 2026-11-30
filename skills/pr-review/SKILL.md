---
name: pr-review
description: Diligent end-of-cycle PR review gate. Read-only — presents findings to the user, never applies fixes. Use after /pr or whenever you want to vet a branch before merge.
---

# PR Review

The gate before merge: PRs do not merge until `pr-review` passes. It audits the PR itself, hands the same diff to peer reviewers according to the review **tier**, and folds every result into one verdict. Every reviewer works from one rubric, [`adversarial-reviewer`](../adversarial-reviewer/SKILL.md), and judges the PR against its intent (user stories `US-n`, decisions `D-n`) as well as its code.

## Read-only — NEVER apply fixes

This skill **presents findings to the user**. It does not fix things.

- Do NOT edit code, tests, configs, or documentation in response to findings.
- Do NOT push commits, amend commits, or otherwise mutate the branch, with the one exception below.
- Do NOT delegate fixes to subagents. Subagents and peers spawned during the review are for READING: brief them as analysts, not implementers.

It writes in two places only:
- its run directory under `/tmp` (below);
- `<plan>/questions.md`, which it appends to at step 10 and never otherwise edits. `pr-review` is the only reviewer that writes this file; peers and subagents return their questions to it. When step 10's guards hold, it commits that one file alone and pushes it, so a PASS that goes straight to merge keeps its questions. That commit is the only change this skill makes to the branch.

After presenting findings, **stop and wait**. The user decides what to fix and explicitly authorizes any subsequent work. "Fix all", "address P1 and P2", "implement the cascade test" in chat is the green light. Silence, "thanks", or "noted" is not.

If the user's invocation message itself contains explicit fix authorization (e.g. `/pr-review and fix anything you find`), you may proceed to fixes after presenting findings — but the default for a bare `/pr-review` invocation is read-only.

## Run directory (append-as-you-go, not write-at-end)

Long reviews truncate at two boundaries: the sub-agent → parent tool-result boundary, and the parent → user message boundary. To survive both, this skill streams findings into files as it audits. The user-facing Output block is the *last* step, synthesized from those files.

Each run gets its own owner-only directory, created at step 0:

```bash
TS=$(date -u +%Y%m%dT%H%M%SZ)
RUN=$(mktemp -d "/tmp/pr-review-<pr#>-$TS-XXXXXX") && chmod 700 "$RUN"
```

It is under `/tmp` because both built-in peers' sandboxes can read `/tmp`. The snapshots hold PR and issue bodies and rules that may come from gitignored files, so nothing goes in `/tmp` outside it. Files, written as `<run>/<name>`:

- `main.md` — the parent's own audit. Created and appended-to by the parent.
- `subagent.md` — the code-reviewer sub-agent's audit, written by the sub-agent via its `OUTPUT_FILE` protocol.
- `<peer>.md` — one raw transcript per peer reviewer (e.g. `codex.md`, `agy.md`), written by the shell redirect, not by an agent.
- `intent.md` — the PR body and the bodies of any issue or PRD it links, so peers read intent from a file instead of the network.
- `rules.md` — the project rules printed at step 2, so every reviewer, and `fix-pr-review` after them, applies the same ones.
- `rubric.md` — a copy of the adversarial-reviewer rubric, readable from any peer's sandbox.
- `final.md` — the synthesized Output block, written *before* echoing it to chat. Include this path in the chat output so the user can recover the full review if the chat message itself truncates.

Every run gets a new directory, so prior runs are preserved and can be inspected or resumed.

## When to invoke

- **Always** before merging a PR I wrote autonomously — even if "tests are green."
- When the user types `/pr-review`.
- In a multi-PR run, on each PR before it merges.

## Tiers

The tier sets how many peers review the PR alongside this skill's own audit:

| tier | peers |
|---|---|
| light | 0 |
| standard | 1 |
| deep | 2 |

Those are the built-in counts; a configured `review-peers` section (step 4) can change them, light included. An explicit argument, `--light`, `--standard` or `--deep`, sets the tier alone. Otherwise the tier is the deeper of:

- **the base tier:** a path override in the project rules (step 2), e.g. "paths under `src/billing/` are always deep"; else **standard**, or **light** when every file in `gh pr diff <pr> --name-only` is docs or copy. Instruction files an agent follows (`SKILL.md`, `CLAUDE.md`, `AGENTS.md`, prompts) are behaviour, not docs.
- **a `Tier:` line** in the slice design doc or the PR body. The PR carries both, so this can raise the tier but never lower it.

When two sources of one kind disagree (the design doc and the PR body, or two path overrides), the deeper tier wins.

A dead peer is replaced by the next available peer not yet launched, in the configured order, and the verdict notes the swap. **If the tier's peer count can't be met after fallback, the verdict is `FAIL (peer shortfall)`**: deep with one available peer, or standard with none. Say which peers were missing or dead. A shortfall is not a fix round: nothing in the code can meet it, so the verdict stays `FAIL (peer shortfall)` even when there are findings too, and the review lists those findings as usual.

## Process

0. **Set up.** Run from a checkout of the PR's head branch: `gh pr view <pr> --json number,title,headRefName,baseRefName,baseRefOid,headRefOid,isCrossRepository,url`. If the current branch isn't `headRefName`, use the worktree `git worktree list` shows for it, or stop and ask. That checkout is `<worktree>`, and every git, file and `devkit-config` command in this skill runs in it.

   Run this as one shell call, with `<pr>` the PR number and `<run>` the run directory:

   ```bash
   N=<pr>; RUN="<run>"; mkdir -p "$RUN/pr"
   WT=$(realpath "<worktree>")
   BASE=$(gh pr view "$N" --json baseRefName -q .baseRefName)
   BASE_OID=$(gh pr view "$N" --json baseRefOid -q .baseRefOid)
   HEAD_OID=$(gh pr view "$N" --json headRefOid -q .headRefOid)
   HEAD_REF=$(gh pr view "$N" --json headRefName -q .headRefName)
   FORK=$(gh pr view "$N" --json isCrossRepository -q .isCrossRepository)
   REPO=$(gh pr view "$N" --json url -q .url | sed 's#/pull/[0-9]*$##')
   norm() { printf '%s\n' "$1" | sed -E 's#^[a-z+]+://##; s#^[^@/]*@##; s#^([^/:]+):#\1/#; s#\.git/*$##; s#/+$##' | tr 'A-Z' 'a-z'; }
   SRC="$REPO.git"; git -C "$WT" remote > "$RUN/pr/remotes" || echo "STOP: cannot list remotes"
   while IFS= read -r rem; do
     [ "$(norm "$(git -C "$WT" config --get "remote.$rem.url")")" = "$(norm "$REPO")" ] && { SRC=$rem; break; }
   done < "$RUN/pr/remotes"
   git -C "$WT" fetch -q "$SRC" "$BASE_OID" || echo "STOP: cannot fetch the base"
   [ "$FORK" = true ] || git -C "$WT" fetch -q origin "$HEAD_REF" || echo "STOP: cannot fetch the head"
   MERGE_BASE=$(git -C "$WT" merge-base "$BASE_OID" HEAD) || echo "STOP: no merge base"
   [ "$(git -C "$WT" rev-parse HEAD)" = "$HEAD_OID" ] || echo "STOP: HEAD is not the PR head"
   git -C "$WT" status --porcelain --untracked-files=no -- . ':!.devkit/workflow.local.md' > "$RUN/pr/status" || echo "STOP: git status failed"
   sed 's/^/STOP: local edit: /' "$RUN/pr/status"
   save() { printf '%s\n' "$2" > "$RUN/pr/$1"; }
   save N "$N"; save WT "$WT"; save BASE "$BASE"; save BASE_OID "$BASE_OID"; save HEAD_OID "$HEAD_OID"
   save HEAD_REF "$HEAD_REF"; save FORK "$FORK"; save MERGE_BASE "$MERGE_BASE"
   ```

   - The base comes from the PR's own repository, which in a contributor's clone is often not `origin`: through the remote whose URL names it, whatever the transport, else the URL `gh` reports. `<base>` is `$BASE_OID`, the base commit GitHub compares against; every reviewer and the resolver use that SHA.
   - A fork PR's head branch is not on `origin`, so it is never fetched or pushed, and step 10 lands no questions.
   - The last checks confirm `<worktree>` holds exactly the commit under review, with no local edits to anything a reviewer reads.
   - Any `STOP` line → stop and show it. For a wrong HEAD or a local edit, tell the user that you and the peers would review different code from the PR; a clean `gh pr checkout <pr>` fixes it.

   Shell variables don't survive between calls, and branch names are the contributor's to pick (`feat/$(…)` is valid), so never paste one into a command. Each later block loads what it uses from `<run>/pr/`, e.g. `L() { cat "<run>/pr/$1"; }; WT=$(L WT); HEAD_REF=$(L HEAD_REF)`, and expands it only in double quotes. `<headRefOid>` in prose is `$HEAD_OID`.

   Create the run directory (above), then `<run>/main.md` with this canonical skeleton — agents and the resume mechanism rely on the exact section names:

   ```markdown
   # /pr-review PR #<n> — main audit

   - PR: <owner/repo>#<n> — <title>
   - Branch: <head ref> into <baseRefName>
   - Reviewed head: <headRefOid>
   - Base: <baseRefName> @ <MERGE_BASE>
   - Run: <run>

   ## Intent sources

   ## Tier and peers

   ## Grep gates

   ## Files reviewed

   ## Findings (append as discovered)

   ## Synthesis notes
   ```

1. **Intent sources.** Read the PR title and body, the issue it closes (`gh pr view <pr> --json number,body,closingIssuesReferences`), and the PRD the issue names. Write those bodies to `<run>/intent.md`. Then find where plans live, as the base branch says:

   ```
   cd "$WT" && ~/.config/devkit/bin/devkit-config docs --project-ref "<base>"
   ```
   - If it prints instructions, follow them exactly to find where plans live; they replace the default below.
   - If it prints `# source: default` and nothing else, plans live under `docs/plans/`.
   - If the body is `none`, there is no plans location: use only a plan folder the PR or issue links inside `<worktree>`, and search for none.
   - If it fails (exit 2), stop and show the error.

   The plan folder is the one the PR body or the issue links (a PR body's Assumptions & Deviations block names its questions file), else the one there matching the branch or the issue. From it, take the slice design doc, the PRD with its user stories (`US-n`), the decisions (`D-n`) and `questions.md`. A plan file inside `<worktree>` counts only when it is tracked at the PR head: `git -C "$WT" cat-file -e "$HEAD_OID:<path>"` succeeds, and step 0's clean check makes the checkout copy the PR's. Skip an untracked or ignored one, since it is local state rather than the PR's intent. A plan file outside `<worktree>` is beyond a sandboxed peer's reach: copy it into `<run>` and list the copy, but only when it lies under the location found above. Any other path, such as one the PR body links elsewhere, needs the user's go-ahead before you read or copy it. `<plan>` below is that folder as a normalized path relative to `<worktree>` (no `..`, no `.` segment, no leading or trailing `/`). The PR picks these paths, so if `<plan>` or any `<path>` contains `"`, `$`, a backtick, `\` or a newline, stop and show it to the user rather than put it in a command. List every path under `## Intent sources`, `<run>/intent.md` first. With no plan folder (a hotfix), `intent.md` is the whole intent.

2. **Project rules.** Read them as the base branch has them, so the PR under review can't rewrite the rules it is judged by:

   ```
   cd "$WT" && ~/.config/devkit/bin/devkit-config review-rules --project-ref "<base>"
   ```
   - If it prints instructions, follow them exactly; they add project-specific checks, grep gates and tier overrides to the rubric.
   - If it prints `# source: default` and nothing else, there are no project rules; the rubric applies alone.
   - If the body is `none`, project rules are switched off; the rubric applies alone.
   - If it fails (exit 2), stop and show the error.

   Write what it printed to `<run>/rules.md`. If `gh pr diff <pr> --name-only` lists anything under `.devkit/`, add a Note: "review-rules read from `<base>`; this PR's `.devkit/` changes take effect after merge."

3. **Tier.** Apply the precedence in **Tiers** and record the tier and the rule that chose it under `## Tier and peers`.

4. **Peers.** Run this on every tier, light included:

   ```
   cd "$WT" && ~/.config/devkit/bin/devkit-config review-peers
   ```
   - If it prints instructions, follow them exactly: they name the peers, their order, their invocations, their liveness checks and the peers per tier, replacing the default below.
   - If it prints `# source: default` and nothing else, read [`PEERS.md`](PEERS.md) in this folder now and follow it.
   - If the body is `none`, peers are switched off: launch none, and note that config turned peers off. The tier's count is 0.
   - If it fails (exit 2), stop and show the error.

   The tier's peer count comes from what that printed. When it is 0, launch nothing and go to step 5.

   Copy the rubric into the run directory from this skill's real folder, so a symlinked install still finds its sibling: `cp "$(dirname "$(realpath <this SKILL.md>)")/../adversarial-reviewer/SKILL.md" "<run>/rubric.md"`. Fill these placeholders in every launch line and liveness check, in a configured section as in `PEERS.md`. If a value contains `"`, `$`, a backtick, `\` or a newline, stop and show it to the user instead: inside the launch line it would run as shell.

   | placeholder | value |
   |---|---|
   | `<worktree>` | the checkout from step 0 |
   | `<base>` | `$BASE_OID` from step 0 |
   | `<head>` | `headRefOid` from step 0 |
   | `<output-file>` | `<run>/<peer>.md` |
   | `<rubric>` | `<run>/rubric.md` |
   | `<intent>` | every path under `## Intent sources`, plus `<run>/rules.md`, comma-separated |

   Launch the tier's peer count from the available peers, first in order first, all in the background so they work while you audit. Record each launched peer and its output path under `## Tier and peers`.

5. **Read the diff in full** (`gh pr diff <pr>`), then the touched files in full: diffs hide context.

6. **Sub-agent audit** (Claude Code: the `code-reviewer` agent; in a harness without subagents, skip this step and let your own audit cover it). Run it in parallel with steps 7–8. The brief MUST include:
   - the rubric path, the intent paths and `<run>/rules.md`;
   - a literal line `OUTPUT_FILE: <run>/subagent.md`, so the agent streams findings and questions to disk per its protocol;
   - a reminder to return ONLY a short status (path, per-severity counts, question count, verdict), not the findings themselves.

7. **Grep gates.** Append a one-line result for each gate to `## Grep gates` as it runs; do not batch.
   - **File-size gate (always run).** Flag any file the PR pushes *across* ~1000 lines (≤1000 on the base ref, >1000 on the head ref), and any already-oversized file it grows. Crossing is a decomposition smell, not an auto-fail: "this file crossed ~1k lines; decompose first, or is there a structural reason to keep it whole?"
     ```bash
     L() { cat "<run>/pr/$1"; }; WT=$(L WT); BASE_OID=$(L BASE_OID)
     gh pr diff "$(L N)" --name-only | while IFS= read -r f; do
       [ -f "$WT/$f" ] || continue   # skip deletions
       before=$(git -C "$WT" show "$BASE_OID:$f" 2>/dev/null | wc -l | tr -d ' ')
       after=$(wc -l < "$WT/$f" | tr -d ' ')
       awk -v b="${before:-0}" -v a="$after" -v f="$f" \
         'BEGIN{ if (a>1000) printf "%s: %d -> %d%s\n", f, b, a, (b<=1000?"  <-- CROSSED 1k":"") }'
     done
     ```
   - **Project gates.** Run every grep gate the project rules name.

8. **Own audit.** Read the rubric and apply all of it, plus the project rules. Be hostile: the PR is guilty until proven innocent. Append each touched file's path to `## Files reviewed` *before* auditing it; this is the coverage log the resume mechanism reads. **Append each finding to `## Findings` as you find it**, one per `Edit` call, as `- file:path:line — <category> — <severity> — <note>`. Hold nothing in memory for the end.

9. **Peer results.** For each launched peer, wait for it to finish, then run its liveness check before reading it for content.
   - **Dead run** (including one that reviewed the wrong checkout): note it and its cause, launch the next available peer not yet launched, and check that one in turn. A dead transcript's empty findings are not agreement; never fold them in.
   - **Live run:** fold its findings in, deduped against your own, the sub-agent's and the other peers', and labelled by source. Independent agreement is strong signal. A single-source finding still gets the same scrutiny: read the file before agreeing. A peer whose output format has no Intent conformance or Questions block (codex's review mode) still counts; your own audit fills those blocks.
   - Count the live peers against the tier. Short after fallback → `FAIL (peer shortfall)` (see **Tiers**).

10. **Questions.** Collect the questions from your audit, the `## Questions` section of `<run>/subagent.md`, and every live peer. Drop any already in `questions.md` as the PR head commit has it (`git -C "$WT" show "<headRefOid>:<plan>/questions.md"`), not the local copy: a block that never landed is still new, so a rerun can't clear it. The outcome is one `Questions file:` line in the Output block, which `merge-pr` and `afk-merge` read before merging:
    - **No new questions:** write nothing anywhere. `Questions file: none`.
    - **No plan folder, or one that isn't a file in `<worktree>`** (another repo, a web doc): list the questions in the Output block only. `Questions file: outside this checkout — <where the plan lives>`.
    - **A fork PR:** list them in the Output block only. `Questions file: not landed — fork PR, its head branch is not on origin <path>`. Stop and ask.
    - **Otherwise** run all of these first, with `Q="$WT/<plan>/questions.md"`. If any fails, append nothing: list the questions in the Output block, record `Questions file: not landed — <which check failed> <path>`, and stop and ask.
      1. `git -C "$WT" branch --show-current` is `HEAD_REF`, and it isn't the repo's default or a protected branch;
      2. `git -C "$WT" rev-parse HEAD` equals `git -C "$WT" rev-parse "origin/$HEAD_REF"`, so a push publishes nothing but this commit;
      3. `git -C "$WT" status --porcelain -- "$Q"` prints nothing (no staged or unstaged edits; an absent file passes);
      4. no symlink on the way: `[ "$(realpath "$(dirname "$Q")")" = "$(dirname "$Q")" ] && [ ! -L "$Q" ] && { [ ! -e "$Q" ] || [ -f "$Q" ]; }`.

      Then append the new questions under one heading, leaving every existing entry as it is:

      ```markdown
      ## From pr-review — PR #<n>, <TS>
      - <question> — options: <a> / <b> (raised by <source>)
      ```

      Commit that file alone and push it:

      ```bash
      git -C "$WT" add -- "$Q" && git -C "$WT" commit -q -m "docs(plan): record pr-review questions for PR #<n>" -- "$Q" \
        || { git -C "$WT" reset -q HEAD -- "$Q"; echo "commit failed"; }
      ```

      `git commit -- "$Q"` commits only that path and leaves anything else staged as it was.
      - **Commit failed:** the block stays appended and uncommitted. `Questions file: not landed — commit failed <path>`.
      - **Committed:** `git -C "$WT" push -q origin "HEAD:$HEAD_REF"`. On success, `Questions file: committed <sha> <path>`, with the full SHA from `git -C "$WT" rev-parse HEAD` and `<path>` as `<plan>/questions.md`, relative to the repo root; the push starts a new CI run on the PR. On failure, `Questions file: not landed — committed <sha> locally, push failed <path>`, and ask the user to push it or reset it.

      After any `not landed`, stop and ask the user how to land it: their own edits in that file are theirs to commit, not yours. Merging is refused until it lands.

11. **Synthesize.** Read `<run>/main.md`, `<run>/subagent.md` and the live peers' files from disk. Write the Output block to `<run>/final.md`, then echo it to chat. The verdict is:
    - `FAIL (peer shortfall)` when the tier's peer count wasn't met after fallback, whatever else was found;
    - otherwise `FAIL` for any Critical or Smell finding not explicitly accepted by the user, any user story `broken`, or any in-scope user story `not addressed`;
    - otherwise `PASS`.

### Resuming an interrupted review

If a prior `/pr-review` run was killed mid-flight, its run directory is still on disk with a partial `main.md` and possibly `subagent.md`. To resume:

- The user pastes the run directory path (or its `main.md` path) back into chat with an instruction like "resume from this".
- Read the partial `main.md`. `## Tier and peers` says which peers ran and where their transcripts are. Use `## Files reviewed` as the coverage log: files listed there have been audited (clean audits leave findings empty but the path still appears). Continue with files not on that list, appending to the *same* file. Do not create a new run directory — that would orphan the partial work.
- The `## Files reviewed` log is best-effort: if the previous run crashed mid-file, re-auditing that file is cheap insurance. Prefer redundant work over missed coverage.
- The sub-agent can be resumed the same way: pass the existing `<run>/subagent.md` path as `OUTPUT_FILE:` and instruct it to read what's already there and continue.

## Empirical gate during synthesis

The rubric's empirical gate binds every source, peers and sub-agent included. A peer finding that claims a syntax error, a missing API or model, or an import that can't work ships only after a tool run proves it. If the PR's suite is green, flag the contradiction instead of folding the finding in ("codex says SyntaxError, but the suite is green — discarded after `py_compile` confirmed valid").

## Re-review recommendation

Separate from the PASS/FAIL verdict, judge whether a **second, fresh review pass adds value** or is wasted effort. This is not the same as the mandatory re-review-after-fixes on a FAIL (that always happens). It answers: given what this review actually saw, how much should the user trust a *single* pass before merging?

Output one of two recommendations with **reasoning that cites the three drivers**:

- **REDUNDANT** — a second pass would almost certainly surface nothing new. Merge on this review.
- **RECOMMENDED** — coverage confidence is low enough that an independent pass (after fixes, or by a fresh reviewer/agent) is worth the cost before merge.

Weigh three drivers. Any one can push to RECOMMENDED on its own; they compound.

1. **Issue count & severity.** Many findings — especially Criticals or Smells — mean the PR is churny and the fix pass will mutate it substantially; the post-fix state is effectively unreviewed → RECOMMENDED. Zero or a few trivial Notes → leans REDUNDANT.
2. **Complexity.** Core/auth/payments/billing, DB migrations, concurrency/transactions, security-sensitive paths, or wide blast radius (a change many call sites depend on) → RECOMMENDED even if this pass came back clean — clean-on-complex is exactly where a single reviewer misses things. Mechanical, docs, config, isolated/leaf changes → leans REDUNDANT.
3. **Size.** Large diffs (rough guide: many files touched, several hundred+ changed lines, or any file crossing the ~1k gate) lower per-line attention and raise the odds of an unreviewed corner → RECOMMENDED. Small, tight diffs → leans REDUNDANT.

State the call as a real judgement, not a checkbox sum — e.g. "RECOMMENDED: 3 Smells in a migration + transaction path; fixes will rewrite the hot section and the diff is 600+ lines across 14 files — one pass is not enough confidence." Or "REDUNDANT: 1 doc typo, 40-line config-only diff, no logic — a second pass would find nothing."

## Output

Write the block below to `<run>/final.md` first, then echo it to chat. End the chat message with a line `Full review: <run>/final.md` so the user can recover the unabridged version if the chat-side message truncates.

Tag each finding a peer raised or corroborated with its source, e.g. `(codex)`, `(agy)`, `(codex + agy + self)`, so the reader sees independent agreement at a glance. In Notes, give one status line per peer launched: `<peer>: <n> findings folded | dead run (<cause>), replaced by <next> | dead run (<cause>), no replacement`, and `<peer>: not available` for each configured peer that was skipped. Never omit a line for a launched peer — a silently-dropped run is how "reviewed by multiple readers" gets asserted on the strength of one.

```
PR #<n> — Review

(Do not include any leading slash-command token like `/pr-review` in this output. The user pastes review output back into other sessions and a leading slash would be re-interpreted as a skill invocation.)

Verdict: PASS | FAIL | FAIL (peer shortfall)

Tier: light | standard | deep — <the rule that chose it> — peers <live>/<required>

Reviewed head: <sha>

Base: <baseRefName> @ <merge-base sha>

Questions file: none | committed <sha> <path> | not landed — <reason> <path> | outside this checkout — <where>

Re-review: REDUNDANT | RECOMMENDED — <one-line reasoning citing issue count/severity, complexity, and size>

Critical (must fix before merge):
- [findings]

Smells (must fix or justify):
- [findings]

Architecture:
- [findings]

Coverage:
- [findings]

Intent conformance:
- US-<n> — met | broken | not addressed — <evidence>
- Unrecorded deviations: <or "none">

Questions:
- [new questions, or "none"]

Notes:
- [peer status lines]
- [non-blocking observations]
```

If FAIL: do not merge. Surface the findings to the user and to the implementing agent. Re-run /pr-review after fixes.

If `FAIL (peer shortfall)`: there is nothing for `fix-pr-review` to fix, and a re-run will fail the same way. Name what would meet the tier: install or repair a peer, configure `review-peers`, or pick a lower tier explicitly. Any findings listed still need fixing once the tier can be met.

If PASS: green-light merge. State the basis for the pass — do not just say "looks good."

## Anti-patterns in this skill

- **Skimming**: reading only the diff. Diffs hide regressions in untouched files. Read the touched files in full.
- **Bulk-passing**: passing 10 PRs in a row without finding anything. Either I'm running this on trivial PRs (in which case why am I running it?) or I'm not looking carefully.
- **Self-defense**: writing the review and then arguing why my own choices were correct. Switch posture: I am reviewing someone else's work. The implementer is not me.
- **Ratifying**: matching the framing of the PR description. The PR description tells me what the author *thinks* the change does; the diff tells me what it actually does. Trust the diff.
- **Counting a dead peer**: folding a transcript in without its liveness check, or reporting a tier as met on the strength of one.
- **Taking the PR's word for its own review**: reading rules, the docs location or peer commands from the branch under review. Rules and docs come from `<base>`; peers only from your own config.
