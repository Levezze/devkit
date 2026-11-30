---
name: pr-review
description: Diligent end-of-cycle PR review gate. Read-only — presents findings to the user, never applies fixes. Use after /pr or whenever you want to vet a branch before merge.
---

# PR Review

The gate before merge: PRs do not merge until `pr-review` passes. It audits the PR itself, hands the same diff to peer reviewers according to the review **tier**, and folds every result into one verdict. Every reviewer works from one rubric, [`adversarial-reviewer`](../adversarial-reviewer/SKILL.md), and judges the PR against its intent (user stories `US-n`, decisions `D-n`) as well as its code.

## Read-only — NEVER apply fixes

This skill **presents findings to the user**. It does not fix things.

- Do NOT edit code, tests, configs, or documentation in response to findings.
- Do NOT push commits, amend commits, or otherwise mutate the branch.
- Do NOT delegate fixes to subagents. Subagents and peers spawned during the review are for READING: brief them as analysts, not implementers.

It writes in two places only:
- scratch files under `/tmp/` (the findings files below);
- `<plan>/questions.md`, which it appends to at step 10 and never otherwise edits. `pr-review` is the only reviewer that writes this file. Peers and subagents return their questions to it. It does not commit the file: the next commit on the branch carries it, from `fix-pr-review` or the implementer.

After presenting findings, **stop and wait**. The user decides what to fix and explicitly authorizes any subsequent work. "Fix all", "address P1 and P2", "implement the cascade test" in chat is the green light. Silence, "thanks", or "noted" is not.

If the user's invocation message itself contains explicit fix authorization (e.g. `/pr-review and fix anything you find`), you may proceed to fixes after presenting findings — but the default for a bare `/pr-review` invocation is read-only.

## Findings files (append-as-you-go, not write-at-end)

Long reviews truncate at two boundaries: the sub-agent → parent tool-result boundary, and the parent → user message boundary. To survive both, this skill streams findings into `/tmp/` files as it audits. The user-facing Output block is the *last* step, synthesized from those files.

Compute a single timestamp at the start of the run: `TS=$(date -u +%Y%m%dT%H%M%SZ)`. Use it for all paths below.

- `/tmp/pr-review-<pr#>-<TS>-main.md` — the parent's own audit. Created and appended-to by the parent.
- `/tmp/pr-review-<pr#>-<TS>-subagent.md` — the code-reviewer sub-agent's audit, written by the sub-agent via its `OUTPUT_FILE` protocol.
- `/tmp/pr-review-<pr#>-<TS>-<peer>.md` — one raw transcript per peer reviewer (e.g. `-codex.md`, `-agy.md`), written by the shell redirect, not by an agent.
- `/tmp/pr-review-<pr#>-<TS>-intent.md` — the PR body and the bodies of any issue or PRD it links, so peers read intent from a file instead of the network.
- `/tmp/pr-review-<pr#>-<TS>-rules.md` — the project rules printed at step 2, so every reviewer applies the same ones.
- `/tmp/pr-review-<pr#>-<TS>-final.md` — the synthesized Output block, written *before* echoing it to chat. Include this path in the chat output so the user can recover the full review if the chat message itself truncates.

Each file uses a fresh timestamp, so prior runs are preserved and can be inspected or resumed.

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

Those are the built-in counts; a configured `review-peers` section (step 4) can change them. Pick the tier by the first rule that applies:

1. An explicit argument: `--light`, `--standard` or `--deep`.
2. A `Tier:` line in the slice design doc or the PR body.
3. A path override in the project rules (step 2), e.g. "paths under `src/billing/` are always deep".
4. Otherwise **standard**, or **light** when every file in `gh pr diff <pr> --name-only` is docs or copy. Instruction files an agent follows (`SKILL.md`, `CLAUDE.md`, `AGENTS.md`, prompts) are behaviour, not docs.

A dead peer is replaced by the next available one in the configured order, and the verdict notes the swap. **If the tier's peer count can't be met after fallback, the review FAILS**: deep with one available peer, or standard with none. Say which peers were missing or dead.

## Process

0. Compute the run timestamp and the findings-file paths. Create the main file with this canonical skeleton — agents and the resume mechanism rely on the exact section names:

   ```markdown
   # /pr-review PR #<n> — main audit

   - PR: <owner/repo>#<n> — <title>
   - Branch: <head ref>
   - Timestamp: <TS>

   ## Intent sources

   ## Tier and peers

   ## Grep gates

   ## Files reviewed

   ## Findings (append as discovered)

   ## Synthesis notes
   ```

1. **Intent sources.** Read the PR title and body, the issue it closes (`gh pr view <pr> --json number,body,closingIssuesReferences`), and the PRD the issue names. Write those bodies to the `-intent.md` file. Then find the plan folder: the PR body or the issue usually links it, and a PR body's Assumptions & Deviations block names its questions file. If neither does, run:

   ```
   ~/.config/devkit/bin/devkit-config docs
   ```
   - If it prints instructions, follow them exactly to find where plans live; they replace the default below.
   - If it prints `# source: default` and nothing else, look under `docs/plans/` for a folder matching the branch or the issue.
   - If it prints `none`, there is no plan folder; skip this lookup.
   - If it fails (exit 2), stop and show the error.

   From the plan folder, take the slice design doc, the PRD with its user stories (`US-n`), the decisions (`D-n`) and `questions.md`. List every path under `## Intent sources`, `-intent.md` first. With no plan folder (a hotfix), `-intent.md` is the whole intent.

2. **Project rules.** Run:

   ```
   ~/.config/devkit/bin/devkit-config review-rules
   ```
   - If it prints instructions, follow them exactly; they add project-specific checks, grep gates and tier overrides to the rubric.
   - If it prints `# source: default` and nothing else, there are no project rules; the rubric applies alone.
   - If it prints `none`, project rules are switched off; the rubric applies alone.
   - If it fails (exit 2), stop and show the error.

   Write what it printed to the `-rules.md` file.

3. **Tier.** Apply the precedence in **Tiers** and record the tier and the rule that chose it under `## Tier and peers`.

4. **Peers.** Skip this step on the light tier. Otherwise run:

   ```
   ~/.config/devkit/bin/devkit-config review-peers
   ```
   - If it prints instructions, follow them exactly: they name the peers, their order, their invocations, their liveness checks and the peers per tier, replacing the default below.
   - If it prints `# source: default` and nothing else, read [`PEERS.md`](PEERS.md) in this folder now and follow it.
   - If it prints `none`, peers are switched off: review as if the tier were light, and note that config turned peers off.
   - If it fails (exit 2), stop and show the error.

   Every peer gets the rubric's path and the intent paths:
   - `<rubric>` is `../adversarial-reviewer/SKILL.md` next to this skill's folder, made absolute with `realpath`. Check that the file exists. If it doesn't, or a peer reports it can't read it, copy the rubric to `/tmp/pr-review-<pr#>-<TS>-rubric.md` and pass that path instead.
   - `<intent>` is every path under `## Intent sources`, plus the `-rules.md` file.

   Launch the tier's peer count from the available peers, first in order first, all in the background so they work while you audit. Record each launched peer and its output path under `## Tier and peers`.

5. **Read the diff in full** (`gh pr diff <pr>`), then the touched files in full: diffs hide context.

6. **Sub-agent audit** (Claude Code: the `code-reviewer` agent; in a harness without subagents, skip this step and let your own audit cover it). Run it in parallel with steps 7–8. The brief MUST include:
   - the rubric path, the intent paths and the `-rules.md` path;
   - a literal line `OUTPUT_FILE: /tmp/pr-review-<pr#>-<TS>-subagent.md`, so the agent streams findings to disk per its protocol;
   - a reminder to return ONLY a short status (path, per-severity counts, verdict), not the findings themselves.

7. **Grep gates.** Append a one-line result for each gate to `## Grep gates` as it runs; do not batch.
   - **File-size gate (always run).** Flag any file the PR pushes *across* ~1000 lines (≤1000 on the base ref, >1000 on the head ref), and any already-oversized file it grows. Crossing is a decomposition smell, not an auto-fail: "this file crossed ~1k lines; decompose first, or is there a structural reason to keep it whole?"
     ```bash
     BASE=$(gh pr view <pr> --json baseRefName -q .baseRefName)
     for f in $(gh pr diff <pr> --name-only); do
       [ -f "$f" ] || continue   # skip deletions
       before=$(git show "origin/$BASE:$f" 2>/dev/null | wc -l | tr -d ' ')
       after=$(wc -l < "$f" | tr -d ' ')
       awk -v b="${before:-0}" -v a="$after" -v f="$f" \
         'BEGIN{ if (a>1000) printf "%s: %d -> %d%s\n", f, b, a, (b<=1000?"  <-- CROSSED 1k":"") }'
     done
     ```
   - **Project gates.** Run every grep gate the project rules name.

8. **Own audit.** Read the rubric and apply all of it, plus the project rules. Be hostile: the PR is guilty until proven innocent. Append each touched file's path to `## Files reviewed` *before* auditing it; this is the coverage log the resume mechanism reads. **Append each finding to `## Findings` as you find it**, one per `Edit` call, as `- file:path:line — <category> — <severity> — <note>`. Hold nothing in memory for the end.

9. **Peer results.** For each launched peer, wait for it to finish, then run its liveness check before reading it for content.
   - **Dead run:** note it, launch the next available peer in order, and check that one in turn. A dead transcript's empty findings are not agreement; never fold them in.
   - **Wrong tree** (no overlap with the PR diff): discard it as dead.
   - **Live run:** fold its findings in, deduped against your own, the sub-agent's and the other peers', and labelled by source. Independent agreement is strong signal. A single-source finding still gets the same scrutiny: read the file before agreeing. A live peer whose output lacks the rubric's Intent conformance or Questions block still counts; your own audit fills those blocks.
   - Count the live peers against the tier. Short after fallback → the verdict is FAIL (see **Tiers**).

10. **Questions.** Collect the questions from your audit, the sub-agent and every live peer. Drop any already in `questions.md`. If the plan folder exists, append the rest to `<plan>/questions.md` under one heading, leaving every existing entry as it is:

    ```markdown
    ## From pr-review — PR #<n>, <TS>
    - <question> — options: <a> / <b> (raised by <source>)
    ```

    With no plan folder, the questions appear only in the Output block.

11. **Synthesize.** Read the main file, the sub-agent file and the live peers' files from disk. Write the Output block to the `-final.md` file, then echo it to chat. Critical or smell findings → FAIL. Pass only when all findings are addressed or explicitly accepted by the user.

### Resuming an interrupted review

If a prior `/pr-review` run was killed mid-flight, its partial `/tmp/pr-review-<pr#>-<TS>-main.md` and possibly `-subagent.md` are still on disk. To resume:

- The user pastes the partial file path (or just the `<pr#>-<TS>` stem) back into chat with an instruction like "resume from this".
- Read the partial file. `## Tier and peers` says which peers ran and where their transcripts are. Use `## Files reviewed` as the coverage log: files listed there have been audited (clean audits leave findings empty but the path still appears). Continue with files not on that list, appending to the *same* file. Do not start a new timestamped run — that would orphan the partial work.
- The `## Files reviewed` log is best-effort: if the previous run crashed mid-file, re-auditing that file is cheap insurance. Prefer redundant work over missed coverage.
- The sub-agent can be resumed the same way: pass the existing `-subagent.md` path as `OUTPUT_FILE:` and instruct it to read what's already there and continue.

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

Write the block below to `/tmp/pr-review-<pr#>-<TS>-final.md` first, then echo it to chat. End the chat message with a line `Full review: /tmp/pr-review-<pr#>-<TS>-final.md` so the user can recover the unabridged version if the chat-side message truncates.

Tag each finding a peer raised or corroborated with its source, e.g. `(codex)`, `(agy)`, `(codex + agy + self)`, so the reader sees independent agreement at a glance. In Notes, give one status line per peer launched: `<peer>: <n> findings folded | dead run, replaced by <next> | wrong tree, discarded`, and `<peer>: not available` for each configured peer that was skipped. Never omit a line for a launched peer — a silently-dropped run is how "reviewed by multiple readers" gets asserted on the strength of one.

```
PR #<n> — Review

(Do not include any leading slash-command token like `/pr-review` in this output. The user pastes review output back into other sessions and a leading slash would be re-interpreted as a skill invocation.)

Verdict: PASS | FAIL

Tier: light | standard | deep — <the rule that chose it> — peers <live>/<required>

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
- [new questions; "appended to <plan>/questions.md" or listed here when there is no plan folder]

Notes:
- [peer status lines]
- [non-blocking observations]
```

If FAIL: do not merge. Surface the findings to the user and to the implementing agent. Re-run /pr-review after fixes. A FAIL caused only by an unmet peer count has nothing for `fix-pr-review` to fix: say so, and name what would meet the tier (install or repair a peer, or pick a lower tier explicitly).

If PASS: green-light merge. State the basis for the pass — do not just say "looks good."

## Anti-patterns in this skill

- **Skimming**: reading only the diff. Diffs hide regressions in untouched files. Read the touched files in full.
- **Bulk-passing**: passing 10 PRs in a row without finding anything. Either I'm running this on trivial PRs (in which case why am I running it?) or I'm not looking carefully.
- **Self-defense**: writing the review and then arguing why my own choices were correct. Switch posture: I am reviewing someone else's work. The implementer is not me.
- **Ratifying**: matching the framing of the PR description. The PR description tells me what the author *thinks* the change does; the diff tells me what it actually does. Trust the diff.
- **Counting a dead peer**: folding a transcript in without its liveness check, or reporting a tier as met on the strength of one.
