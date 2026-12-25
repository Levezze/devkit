---
name: "review:pr"
description: "The review gate before a merge, also typed /pr-review. Read-only: it presents findings, never applies fixes. Use after /pr, or whenever you want to vet a branch before it merges."
---

# PR Review

The gate before merge: PRs do not merge until `pr-review` passes. It audits the PR itself, hands the same diff to peer reviewers according to the review **tier**, and folds every result into one verdict. Every reviewer works from one rubric, [`adversarial-reviewer`](../adversarial-reviewer/SKILL.md), and judges the PR against its intent (user stories `US-n`, decisions `D-n`) as well as its code.

## Read-only — NEVER apply fixes

This skill **presents findings to the user**. It does not fix things.

- Do NOT edit code, tests, configs, or documentation in response to findings.
- Do NOT commit, push, amend, or write anything into the PR's repository.
- Do NOT delegate fixes to subagents. Subagents and peers spawned during the review are for READING: brief them as analysts, not implementers.

It writes in three places only:
- its run directory under `/tmp` (below);
- one PR comment per run listing, by id and a neutral one-line summary, the questions for the human not yet in the plan (step 10);
- the PR's review-sessions ledger, `review-sessions/<pr>.json` in the repository's git common dir, outside every working tree and never committed (step 9, `PEERS.md` **Review sessions**). When it can't be written, say so in Notes and go on: the review stands, and the next round starts its peers fresh.

A peer that reviews a checkout gets a detached worktree of the PR head inside the run directory (`<snapshot>`, step 4). Git records it in the repository's worktree list until that peer's liveness check removes it; nothing in the PR's branch or working tree changes.

`fix-pr-review` may record those questions in the plan. A blocker question fails the review, which is what keeps `merge-pr` from merging (see **Questions**).

**What follows the findings: the enclosing request decides**, not this skill.

- **Asked only for a review** (a bare `/pr-review`, "review this PR"): present the findings and end there. The user decides what to fix. "Fix all", "address P1 and P2", "implement the cascade test" in chat is the green light; silence, "thanks", or "noted" is not.
- **A step of getting a change merged** (the request was to build, fix or ship something; the workflow's review, fix and merge loop; a fixer's brief): present the findings and don't end the turn. On a FAIL go on to `/fix-pr-review`, and on a PASS to `/merge-pr`. One PASS goes to `/fix-pr-review` first: a first review that still lists findings (entries under Critical, Smells, Architecture or Coverage; Notes alone are not findings, and neither is one the user accepted), since the first review fixes everything worth fixing (**Re-reviews**) and `merge-pr` files only the `Minor (deferrable):` list. Saying what comes next and then stopping is the failure this rule exists to prevent. When you present a PASS, describe the `Minor (deferrable):` items as work that gets fixed right after the merge, never as a list left for the user (`merge-pr` step 11; its `followups` setting can change who fixes them).
- **Called by a skill that runs the loop itself** (`/afk-merge`): return the verdict to it and pick nothing. Its loop decides the next step, with its own round cap, stops and run-state.

Either way this skill stays read-only: fixes are `/fix-pr-review`'s, never applied from here.

Four outcomes end the turn whatever the request, because only the user can move them: a FAIL on a blocker question (**Questions**), `FAIL (peer shortfall)` (**Tiers**), a FAIL that only the security check holds (step 9: a check that couldn't run, or a pushed secret nobody has replaced), and the round-5 escalation in an interactive run (**Re-reviews**).

## Run directory (append-as-you-go, not write-at-end)

Long reviews truncate at two boundaries: the sub-agent → parent tool-result boundary, and the parent → user message boundary. To survive both, this skill streams findings into files as it audits. The user-facing Output block is the *last* step, synthesized from those files.

Each run gets its own owner-only directory, created at step 0:

```bash
TS=$(date -u +%Y%m%dT%H%M%SZ)
RUN=$(mktemp -d "/tmp/pr-review-<pr#>-$TS-XXXXXX") && chmod 700 "$RUN"
```

It is under `/tmp` because every built-in peer's sandbox can read `/tmp`. The snapshots hold PR and issue bodies and rules that may come from gitignored files, so nothing goes in `/tmp` outside it. Files, written as `<run>/<name>`:

- `main.md` — the parent's own audit. Created and appended-to by the parent.
- `subagent.md` — the code-reviewer sub-agent's audit, written by the sub-agent via its `OUTPUT_FILE` protocol.
- `security.md` — the security check's result (step 4), written by the reader that ran it.
- `<peer>.md` — one raw transcript per peer reviewer (e.g. `codex.md`, `agy.md`), written by the shell redirect, not by an agent.
- `intent.md` — the PR body and the bodies of any issue or PRD it links, so peers read intent from a file instead of the network.
- `rules.md` — the project rules as the base has them (step 2), so every reviewer, and `fix-pr-review` after them, applies the same ones.
- `rubric.md` — a copy of the adversarial-reviewer rubric, readable from any peer's sandbox.
- `previous.md` — on a re-review only, the previous review's `final.md`, with the fix round's pushbacks under `## Pushed back` and the accepted findings under `## Accepted` (see **Re-reviews**).
- `delta.diff` — on a re-review only, the range since the previous review (see **Re-reviews**).
- `head/` — the touched regular files as they are at the PR head (step 4), with `head/index` mapping each copy to its path.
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

- **the base tier:** a path override in the project rules (step 2), e.g. "paths under `src/billing/` are always deep"; else **standard**, or **light** when every file in `<run>/pr/changed` (step 0) is docs or copy. Instruction files an agent follows (`SKILL.md`, `CLAUDE.md`, `AGENTS.md`, prompts) are behaviour, not docs.
- **a `Tier:` line** in the active slice's design doc or the PR body. The PR carries both, so this can raise the tier but never lower it. Take the PR body's from `<run>/pr/tiers` (step 0), one value per line, and no other copy of the body: that file is what the review's `Policy:` hashed. The active slice is the one the PR body's `Slice:` and `Design:` lines name, read from `<run>/pr/selectors` (step 0), which the `Policy:` hashed too. A value of `external` names no path: it marks a plan outside the repository, found by following step 1's plans location. Without those lines, the plan comes from the body's `Questions file:` or `Part of` line or the closing issues, which `<run>/pr/selectors` also holds with a digest of each base-repository issue's body, and only then from the branch name (step 1).

When two sources of one kind disagree (the design doc and the PR body, or two path overrides), the deeper tier wins.

A dead peer is replaced by the next available peer not yet launched, in the configured order, and the verdict notes the swap. **If the tier's peer count can't be met after fallback, the verdict is `FAIL (peer shortfall)`**: deep with one available peer, or standard with none. Say which peers were missing or dead. A shortfall is not a fix round: nothing in the code can meet it, so the verdict stays `FAIL (peer shortfall)` even when there are findings too, and the review lists those findings as usual.

## Questions

Every question a review raises is marked `blocker: true` or `blocker: false`, as the rubric's **Blocker questions** defines: a blocker is one where, without the answer, you can't tell whether the change meets the user's intent, a user story or an acceptance criterion.
- A blocker question fails the review. Only the user's answer clears it; a fix round can't.
- A non-blocker doesn't affect the verdict. It is listed in the review, by id in the PR comment, and `merge-pr` puts it to the user after the merge.

**The no-block override** lets blocker questions through. Either of these sets it:
- a line `Questions: do not block merge`, on a line of its own, in the plan's directive (its README, or its PRD when it has no README) or the active slice's design doc, read at step 1. The same line in another slice, `transcript.md` or any other context file doesn't count. On a cross-repository (fork) PR, or when `gh` can't say which it is, the line is ignored: the fork's author wrote it, so there only the argument counts;
- the argument `--no-question-block` (`/pr-review --no-question-block`; `/afk-merge` passes it on when it has it).

With the override, a blocker question doesn't fail the verdict. Pick the option you judge best, record it under the question as `  assumed: <the option> — <why>`, and carry on. Notes say the override was on and what set it. `/implement --afk` writes the plan line into the slice's design doc; for any other unattended run, add it by hand.

## Re-reviews

The first review of a PR is the full audit, and everything worth fixing gets fixed, small things included. Every later review is a **re-review**: it re-checks what the previous review found, then reads only what changed since, and fails only on the serious list in the rubric's **Re-review** section. That keeps a fixed PR from being re-mined for new nits every round.

**Which one this is.** Decide it at step 4, before any reviewer starts. Find the previous review of this PR the way `merge-pr` finds one: the latest `Full review: <run>/final.md` line for this PR in this conversation, or `review-findings-file` in this PR's `/afk-merge` run-state file. Read its `PR:`, `Base:`, `Policy:`, `Tier:`, `Reviewed head:` and `Round:` lines (no `Round:` line: round 1).
- None found → a first review, `Round: 1`. A new session starts here; that costs one thorough review, never a wrong merge.
- Its verdict was `FAIL (peer shortfall)` → skip it, it judged nothing, and look at the one before it.
- Its `PR:` or `Base:` branch differs from this run's, its `Policy:` differs from `<run>/pr/POLICY`, or its tier is lower than this run's → a first review: what the earlier review passed was never audited under this policy or tier.
- Its head is the current head → the same round run again: copy its `Round:` line, range included, and take the range's start from that line's `since <sha>`, not from its head. Rebuild `previous.md` from the review that one re-reviewed, which its own run directory holds as `previous.md`. An unchanged head is not a new round; a first review run again stays a first review.
- Its head is an ancestor of the current head → a re-review, round = its round + 1, range `<its head>..<current head>`.
- Not an ancestor (a force-push, a rebase) → a first review.

The block applies the `Base:` and `Policy:` rule and the last three. The `PR:` and tier checks stay with you: neither is in `<run>/pr/`. When they leave a previous review standing, write its `final.md` path into `<run>/pr/PREV_REVIEW` with your file tool and run this at step 4. It prints this review's `Round:` line, and a `why:` line when that is a first review. On a re-review it also writes the range's start to `<run>/pr/PREV_HEAD` and builds `<run>/previous.md` (**Telling every reviewer**); on a first review, and on a stop, it removes both, so nothing an earlier run of the block left can pass for a re-review. A `STOP` line → stop and show it.

```bash
L() { cat "<run>/pr/${1}"; }; F=$(L PREV_REVIEW); H=$(L HEAD_OID); WT=$(L WT); PREV=; OLD=; LINE=; T="<run>/pr/previous.tmp"
field() { grep -m1 "^${1}: " "$F" | sed "s/^${1}: //"; }
full() { case ${1} in *[!0-9a-f]*) return 1 ;; esac; [ "${#1}" = 40 ] || [ "${#1}" = 64 ]; }
first() { rm -f "<run>/previous.md" "<run>/pr/PREV_HEAD"; printf 'Round: 1 — first review\nwhy: %s\n' "${1}"; }
stop() { rm -f "<run>/previous.md" "<run>/pr/PREV_HEAD"; echo "STOP: ${1}"; }
R=$(field 'Reviewed head'); ROUND=$(field Round); N=${ROUND%%[!0-9]*}; N=${N:-1}; B=$(field Base)
if ! full "$R"; then stop "the previous review names no reviewed head"
elif ! git -C "$WT" cat-file -e "$H^{commit}" 2> /dev/null; then stop "the PR head is not in this checkout"
elif [ "${B%% @ *}" != "$(L BASE)" ]; then first "the previous review was against another base branch"
elif [ "$(field Policy)" != "$(L POLICY)" ]; then first "the review policy changed since the previous review"
elif [ "$R" = "$H" ]; then
  PREV=$(printf '%s\n' "$ROUND" | sed -n 's/^[0-9][0-9]* — re-review since \([0-9a-f][0-9a-f]*\)[[:space:]]*$/\1/p'); OLD=$(dirname "$F")/previous.md
  if [ -z "$PREV" ]; then first "a first review run again"
  elif ! full "$PREV"; then PREV=; first "the review being run again names no full commit id for its range"
  elif [ ! -f "$OLD" ]; then PREV=; first "the review being run again has lost its previous.md"
  else LINE="Round: $N — re-review since $PREV"; fi
elif ! git -C "$WT" cat-file -e "$R^{commit}" 2> /dev/null; then first "the previous head is not in this repository"
else
  git -C "$WT" merge-base --is-ancestor "$R" "$H" 2> /dev/null
  case $? in
    0) PREV=$R; LINE="Round: $((N + 1)) — re-review since $R" ;;
    1) first "the previous head is not an ancestor of this one" ;;
    *) stop "cannot compare the two heads" ;;
  esac
fi
if [ -n "$PREV" ]; then
  { { if [ -n "$OLD" ]; then awk '{ l[NR] = $(0) } /^## Pushed back$/ { cut = NR } END { n = cut ? cut - 1 : NR; if (cut && l[n] == "") n--; for (i = 1; i <= n; i++) print l[i] }' "$OLD"; else cat "$F"; fi; } &&
    printf '\n## Pushed back\n\n' && git -C "$WT" log --first-parent --format=%B "$PREV..$H" > "<run>/pr/range-messages" &&
    { grep '^Pushed back: ' "<run>/pr/range-messages" || echo none; }
  } > "$T" && mv "$T" "<run>/previous.md" && printf '%s\n' "$PREV" > "<run>/pr/PREV_HEAD" && echo "$LINE" ||
    { rm -f "$T" "<run>/previous.md" "<run>/pr/PREV_HEAD"; echo "STOP: cannot build previous.md"; }
fi
```

A head counts only when it is written in full: a short one could name a branch or a tag, and would miss the same head. A previous review whose `Reviewed head:` is short stops the block; a rerun whose `Round:` line gives a short id for its range is a first review, since it names no range to trust.

**The range.** Step 4 writes it to `<run>/delta.diff`, since not every reviewer can run git. When the range holds a merge from the base, it also carries the base's own changes, which this PR didn't make: keep only the hunks in the PR's own files (the block does that), and of those only lines the PR's own diff (`MERGE_BASE..HEAD`) also changes. The PR's own files are two lists together. One is what its first-parent commits in the range touched, where a merge commit counts for what it changed itself: a conflict it resolved, whichever side it took, and any edit made inside it. `--remerge-diff` lists those; it needs git 2.36 or later, so the block passes it only when the range holds a merge, and an older git stops there. The other is `<run>/pr/changed`, the files of the PR's whole diff, so a branch merged into the PR is read too, wherever its commits sit. A file a fix round reverted or deleted stays in, and so does one whose PR change a conflict resolution dropped: keep every hunk of those, since the PR's own diff no longer shows them.

**Telling every reviewer.** On a re-review, the block above copies the previous `final.md` to `<run>/previous.md`. The fix round's commits record each pushback as a `Pushed back: <finding> — <reason>` line: the block appends those from `git log --first-parent <sha>..<head>` under `## Pushed back`, so a commit merged in from the base never adds another PR's. Append the accepted findings (below) under `## Accepted` yourself. Then step 4 puts this paragraph at the top of `<run>/rubric.md`, which the sub-agent and every peer already read:

> Re-review, round <n>. The previous review is `<run>/previous.md`. Review `<run>/delta.diff` (the range since that review, limited to this PR's own changes) and the code it touches, instead of the full PR range your launch line names, and apply the **Re-review** section of this rubric: re-check the previous findings first, then the serious list; everything else goes under `Minor (deferrable):`.

**Peer sessions.** A first review launches every peer fresh. A re-review resumes each peer that reviewed the previous round, from `review-sessions/<pr>.json` (`PEERS.md` **Review sessions**), in a file whose `repo` is this PR's base repository: the last round whose `run` is the previous review's run directory (from its `Full review:` line). With no such round (its ledger write failed), every peer starts fresh. Only a previous review that names no run directory falls back to the last round whose `head` is the range's start. On a same head rerun of a re-review, the previous review is the one being run again, and its round's peers resume; a first review run again launches every peer fresh, as any first review does.
- **Which peers.** The previous round's live peers (`live` in its entry) that are still available come first, up to the tier's count, so the peer that actually reviewed last round keeps its slot even when a peer earlier in the order is back; the rest of the count fills in fallback order.
- **Which line.** A peer with a `session` there, letters, digits and `-` only, gets its resume line with that id as `<session>`; any other peer, `codex` always, gets its first-review line. A claude first-review line gets a fresh UUID as `<session>`: record it under `## Tier and peers` before it launches, so an interrupted review still has it.
- **A dead resume** gets one fresh launch of the same peer before the fallback moves on, under a new UUID as `<session>` for claude: keep the dead transcript as `<run>/<peer>-resume.md`, and say so in Notes.

Each review then records its round in the file, so the file is the PR's review trail, round by round. A review run again at the same head replaces that round's entry rather than adding a second. A review that ends `FAIL (peer shortfall)` records nothing: it judged nothing, and a rerun's shortfall would otherwise replace the round it reran with one whose peers never reviewed.

**Accepted findings.** On any review, a first one included, a serious finding the user accepted by name (an escalation's "merge now"), in this conversation or under `accepted-findings` in this PR's `/afk-merge` run-state, goes under `Minor (deferrable):` with `(accepted)`, so it no longer fails and still reaches the follow-up issue. Every reviewer is told, not only the synthesis. On a re-review the list is `## Accepted` in `<run>/previous.md`. A first review has no `previous.md`, so step 4 puts this at the top of `<run>/rubric.md` instead, before any reviewer starts, with one line per accepted finding:

> Accepted findings. The user accepted each finding below by name. List it under `Minor (deferrable):` marked `(accepted)`; it never fails the verdict.
> - <finding>

**Round 5.** From round 5, or sooner when the serious findings aren't shrinking from round to round or each fix brings new ones, the loop is probably not working. Say so in Notes, and in an interactive run put it to the user before another fix round: what keeps coming back, the options (redesign the change, merge and defer the rest, or keep going), and your recommendation.

## Process

0. **Set up.** Run from the checkout of the PR's head (`gh pr checkout <pr>` makes one), or from any checkout of the repo when a worktree of it holds the head: the block finds that worktree itself. Read `gh pr view <pr> --json number,title,headRefName,baseRefName,baseRefOid,headRefOid,url` for the Output block.

   Run this as one shell call, with `<pr>` the PR number and `<run>` the run directory. Those are the only values pasted into any block in this skill: both are yours, a number and a directory you created.

   ```bash
   N=<pr>; RUN="<run>"; mkdir -p "$RUN/pr"
   BASE=$(gh pr view "$N" --json baseRefName -q .baseRefName)
   BASE_OID=$(gh pr view "$N" --json baseRefOid -q .baseRefOid)
   HEAD_OID=$(gh pr view "$N" --json headRefOid -q .headRefOid)
   REPO=$(gh pr view "$N" --json url -q .url | sed 's#/pull/[0-9]*$##')
   CROSS=$(gh pr view "$N" --json isCrossRepository -q .isCrossRepository)
   WT=$(git rev-parse --show-toplevel) || echo "STOP: not in a checkout of the repo"
   if [ "$(git -C "$WT" rev-parse HEAD)" != "$HEAD_OID" ]; then
     git -C "$WT" worktree list --porcelain > "$RUN/pr/worktrees"
     W=$(awk -v h="HEAD $HEAD_OID" '/^worktree /{w=substr($(0), 10)} $(0) == h {print w; exit}' "$RUN/pr/worktrees")
     [ -n "$W" ] && WT=$W
   fi
   norm() { printf '%s\n' "${1}" | tr 'A-Z' 'a-z' | sed -E 's#^[a-z+]+://##; s#^[^@/]*@##; s#^([^/:]+):#\1/#; s#\.git/*$##; s#/+$##'; }
   SRC="$REPO.git"; git -C "$WT" remote > "$RUN/pr/remotes" || echo "STOP: cannot list remotes"
   while IFS= read -r rem; do
     [ "$(norm "$(git -C "$WT" config --get "remote.$rem.url")")" = "$(norm "$REPO")" ] && { SRC=$rem; break; }
   done < "$RUN/pr/remotes"
   git -C "$WT" fetch -q "$SRC" "$BASE_OID" || echo "STOP: cannot fetch the base"
   [ "$(git -C "$WT" rev-parse HEAD)" = "$HEAD_OID" ] || echo "STOP: HEAD is not the PR head"
   MERGE_BASE=$(git -C "$WT" merge-base "$BASE_OID" "$HEAD_OID") || echo "STOP: no merge base"
   git -C "$WT" status --porcelain --untracked-files=no > "$RUN/pr/status" || echo "STOP: git status failed"
   sed 's/^/STOP: local edit: /' "$RUN/pr/status"
   git -C "$WT" diff --name-only -z --no-renames "$MERGE_BASE" "$HEAD_OID" > "$RUN/pr/changed" || echo "STOP: cannot diff the PR"
   save() { printf '%s\n' "${2}" > "$RUN/pr/${1}"; }
   save N "$N"; save WT "$WT"; save BASE "$BASE"; save BASE_OID "$BASE_OID"; save HEAD_OID "$HEAD_OID"
   save MERGE_BASE "$MERGE_BASE"; save CROSS "$CROSS"
   ```

   - The base comes from the PR's own repository, which in a contributor's clone is often not `origin`: through the remote whose URL names it, whatever the transport, else the URL `gh` reports. `$BASE_OID` is the base commit GitHub compares against; every reviewer and the resolver use that SHA.
   - The last checks confirm the checkout holds exactly the commit under review, with no local edits to anything a reviewer reads. Untracked files don't count, so the usual untracked `.devkit/workflow.local.md` passes. A tracked or staged copy does count: `devkit-config` skips a local layer the index holds, so the reviewers would read other rules.
   - `<run>/pr/changed` is the PR's changed-file list, NUL-separated, from the pinned diff `$MERGE_BASE..$HEAD_OID`. Every later step takes the PR's files from it or from that diff, never from `gh pr diff`, which follows the live PR. Read it with `tr '\0' '\n' < "<run>/pr/changed"`.
   - Any `STOP` line → stop and show it. For a wrong HEAD or a local edit, tell the user that you and the peers would review different code from the PR; a clean `gh pr checkout <pr>` fixes it.

   Shell variables don't survive between calls, and names a contributor picks (a branch, a path, a directory) can hold shell syntax (`feat/$(…)` is a valid branch name), so never paste one into a command. Each later block loads what it uses from `<run>/pr/`, e.g. `L() { cat "<run>/pr/${1}"; }; WT=$(L WT); HEAD_OID=$(L HEAD_OID)`, and expands it only in double quotes. A value you must hand a block (a plan path) goes into a file under `<run>/pr/` through your file-writing tool, never through the shell. `<headRefOid>` in prose is `$HEAD_OID`, and "the checkout" is `$WT`.

   Create the run directory (above), then `<run>/main.md` with this canonical skeleton — agents and the resume mechanism rely on the exact section names:

   ```markdown
   # /pr-review PR #<n> — main audit

   - PR: <owner/repo>#<n> — <title>
   - Branch: <head ref> into <baseRefName>
   - Reviewed head: <headRefOid>
   - Round: <n> — first review | re-review since <sha>
   - Base: <baseRefName> @ <MERGE_BASE>
   - Run: <run>

   ## Intent sources

   ## Tier and peers

   ## Grep gates

   ## Files reviewed

   ## Findings (append as discovered)

   ## Synthesis notes
   ```

   Then capture, once, what sets this review's **policy**: the PR body, and the base's resolved `review-rules` and `docs`. Every later step reads these saved copies, never a fresh one, and `<run>/pr/POLICY` hashes the same bytes. Run it as one call; any `STOP` line → stop and show it. It writes `<run>/pr/CAPTURED` last, and only when nothing stopped, so a resumed review can tell a finished capture from one cut off halfway:

   ```bash
   L() { cat "<run>/pr/${1}"; }; P="<run>/pr"; CFG=~/.config/devkit/bin/devkit-config; ok=1; rm -f "$P/CAPTURED"
   stop() { ok=; echo "STOP: ${1}"; }
   gh pr view "$(L N)" --json body -q .body > "$P/body" || stop "cannot read the PR body"
   (cd "$(L WT)" && "$CFG" review-rules --project-ref "$(L BASE_OID)" > "$P/policy-rules" && "$CFG" docs --project-ref "$(L BASE_OID)" > "$P/policy-docs") || stop "cannot resolve the base's review policy"
   tr -d '\r' < "$P/body" | tr 'A-Z' 'a-z' | grep -E '^[[:space:]>*_#+-]*([0-9]+[.)][[:space:]]*)?[*_]*tier[*_]*:' | sed -E 's/^[[:space:]>*_#+-]*([0-9]+[.)][[:space:]]*)?[*_]*tier[*_]*:[[:space:]*_]*//; s/[[:space:]*_.]*$//' > "$P/tiers"
   REPO=$(gh pr view "$(L N)" --json url -q .url | sed 's#/pull/[0-9]*$##'); [ -n "$REPO" ] || stop "cannot read the PR's URL"
   gh pr view "$(L N)" --json closingIssuesReferences -q '.closingIssuesReferences[].url' > "$P/issues" || stop "cannot read the PR's closing issues"
   { for k in slice design 'questions file'; do tr -d '\r' < "$P/body" | grep -i -E "^[[:space:]>*_#+-]*([0-9]+[.)][[:space:]]*)?[*_]*${k}[*_]*:" | sed -E "s/^([^:]*[^*_:])?\*\*[^*_:[:space:]][^*_:]*:\*\*[[:space:]]*/${k}: /; s/^([^:]*[^*_:])?__[^*_:[:space:]][^*_:]*:__[[:space:]]*/${k}: /; s/^([^:]*[^*_:])?\*[^*_:[:space:]][^*_:]*:\*[[:space:]]*/${k}: /; s/^([^:]*[^*_:])?_[^*_:[:space:]][^*_:]*:_[[:space:]]*/${k}: /; s/^[^:]*:[[:space:]]*/${k}: /; s/[[:space:]]*\$//"; done; tr -d '\r' < "$P/body" | grep -i -E '^[[:space:]>*_#+-]*([0-9]+[.)][[:space:]]*)?[*_]*part of[*_]*[[:space:]]+(#[0-9]+|https?://[^[:space:]]+)[[:space:]]*$' | sed -E 's/^.*[[:space:]]([^[:space:]]+)[[:space:]]*$/part of: \1/'; LC_ALL=C sort -u "$P/issues" | sed -n 's/^\([^[:space:]][^[:space:]]*\)$/issue: \1/p'; } > "$P/selectors"
   { sed -n 's/^issue: //p' "$P/selectors"; sed -n 's/^part of: //p' "$P/selectors"; } > "$P/refs"; i=0; while IFS= read -r r; do i=$((i + 1)); case $r in "#"*) n=${r#?};; "$REPO/issues/"*) n=${r#"$REPO/issues/"};; *) n=;; esac; case $n in ''|*[!0-9]*) printf 'issue body: %s not read\n' "$r" >> "$P/selectors"; continue;; esac; gh issue view "$REPO/issues/$n" --json body -q .body < /dev/null > "$P/issue-$i" || { stop "cannot read issue $r"; continue; }; printf 'issue body: %s %s\n' "$r" "$(GIT_DIR=/dev/null git hash-object --no-filters --stdin < "$P/issue-$i")" >> "$P/selectors"; done < "$P/refs"
   { sed 1d "$P/policy-rules"; echo '-- docs'; sed 1d "$P/policy-docs"; echo '-- tier'; cat "$P/tiers"; echo '-- slice'; cat "$P/selectors"; } | git -C "$(L WT)" hash-object --stdin > "$P/POLICY" || stop "cannot hash the policy"
   [ -z "$ok" ] || : > "$P/CAPTURED" || echo "STOP: cannot mark the capture complete"
   ```

   - `<run>/pr/tiers` holds the value of each `Tier:` line in the PR body, one per line, lowercased: a line whose text, after any indent, list marker (`-`, `*`, `+`, `1.`, `1)`), `>` or bold, starts `Tier:` (`Tier: deep`, `- **Tier:** Deep`, `1. Tier: deep`). Step 3 takes the PR body's tier from this file only, so the tier the review applied and the tier it hashed are the same.
   - `<run>/pr/selectors` holds the PR body's `Slice:`, `Design:` and `Questions file:` lines, found the same way, as `slice: <value>`, `design: <value>` and `questions file: <value>` with each value as written. Markup after the colon is stripped only when it is the delimiter that opened before the key: `**Design:** _x` and `**Design:**_x` keep `_x`, `_Design:_x` gives `x`, and `Design:_x` keeps `_x`. Then a partial slice's `Part of #<n>` or `Part of <URL>` line, as `part of: <ref>`, which closes nothing, whatever the URL points at; then the PR's closing issues by URL, since a number is the same in every repository, as `issue: <url>` lines in `LC_ALL=C` order; then one `issue body:` line for each closing and `Part of` reference, the `k`-th line of `<run>/pr/refs`. Only an issue in the PR's base repository is read: `#<n>`, or `<base repository URL>/issues/<n>`, fetched by that URL with `gh issue view`, saved to `<run>/pr/issue-<k>` and recorded as `issue body: <ref> <digest>`, the digest from `git hash-object` outside any repository. Any other reference, an issue in another repository, a discussion or a page outside GitHub, is recorded as `issue body: <ref> not read` and never fetched: the PR's author chose it, and `gh` would read it with the reviewer's credentials and hand it to every peer. Together they pick the active slice, whose design doc's `Tier:` line sets a tier; the doc itself is read at the pinned head, so hashing what names it covers that tier. Pointing a line at another slice or plan, closing another issue, or editing an issue's body voids the review; reformatting a line or reordering the issues doesn't. A base-repository issue that can't be read stops the capture. A branch-name match (step 1) is not hashed.
   - `merge-pr` runs the same extractions and hashes the same inputs in the same order, character for character, and a test holds the lines identical.
   - The hash leaves out each section's `# source:` line, which names the base commit. `merge-pr` recomputes it from the PR's base just before it merges, and refuses the merge when it differs (best-effort: see its step 6), so a rule or tier requirement the base adds after this review voids its PASS, and an unrelated commit to the base doesn't. The local layers (`workflow.local.md`) count too: `merge-pr` resolves them in the checkout this review ran in, `<run>/pr/WT`, and only when that is no longer a checkout of the repository in its own, naming both checkouts if the result differs.
   - `<run>/pr/POLICY` is the Output block's `Policy:` line.

1. **Intent sources.** Read the PR title, its body as step 0 saved it in `<run>/pr/body`, the issues it closes and the issue a `Part of` line names (the bodies step 0 saved as `<run>/pr/issue-<k>`, one per line of `<run>/pr/refs`, which holds each reference as written; never a fresh `gh issue view`: those copies are what the `Policy:` hashed. A reference whose `issue body:` line says `not read` has no copy: it is outside the PR's base repository, so ask the user before reading it, and put it in `intent.md`, which every peer reads, only with their yes), and the PRD the issue names. Write those bodies to `<run>/intent.md`, the PR body copied from `<run>/pr/body`. Then add a `## Request` block to `intent.md`, with or without a plan: what the user asked for, their corrections and their answers, in their own words, from this conversation or the work's request log (`~/.config/devkit/bin/devkit-requests` prints its path). Leave out secrets, other people's details and other projects: every peer reads this file. A plan is the builder's reading of those words, and a reviewer who sees only the plan can't catch a misreading. With neither at hand, leave it out; a plan-less intent check then reports `unverified`. Then find where plans live, as the base branch says: read `<run>/pr/policy-docs`, what `devkit-config docs` printed at the base commit in step 0.
   - If it holds instructions, follow them exactly to find where plans live; they replace the default below.
   - If it holds `# source: default` and nothing else, plans live under `docs/plans/`.
   - If the body is `none`, there is no plans location: use only a plan folder the PR or issue links inside the repository, and search for none.

   The plan folder is the one the PR body's `Slice:`, `Design:` or `Questions file:` line names (the last sits in its Assumptions & Deviations block) or the closing or `Part of` issue links, else the one there matching the branch or the issue. From it, take the active slice's design doc (the PR body's `Design:` line, or its `Slice:` line's `Design:` link, as `<run>/pr/selectors` holds them; else the slice matching the branch or the issue). Find the plan folder from the body only through the lines `<run>/pr/selectors` holds, and the issue only through its `issue:` and `part of:` lines: a link elsewhere in the body isn't hashed, so the review can't rely on it. A `Slice:` or `Design:` value of `external` is not a path: the plan lives outside this repository, so find it by following the plans location above (`<run>/pr/policy-docs`), with the saved closing or `Part of` issue, or the `part of:` reference itself, naming the slice, and never write `external` to `<run>/pr/PLAN`. A `Questions file:` value of `none` or `external` is a marker the same way, never a path: `none` means a plan-less fix and `external` a plan outside the repository. From the plan folder also take the PRD with its user stories (`US-n`), the decisions (`D-n`) and the plan's open questions: README §0.6 or `questions.md` (read both when both exist).

   A plan inside the repository is read from the PR head's tree, never from the checkout: a tracked symlink there could point anywhere on this machine. Write its paths, relative to the repository root and one per line (a folder or a file), to `<run>/pr/PLAN` with your file-writing tool, then run this as one call. It copies each regular file (mode `100644` or `100755`) at `$HEAD_OID` into `<run>/intent/` under a name it picks, records the original path in `<run>/intent/index`, and skips a symlink, a submodule or anything else. Any `STOP` line → stop and show it. The index is one line per copy, so a plan file whose name holds a newline is refused, as step 4 refuses a touched one: such a name could forge a line. Every first field is then `<run>/intent/plan-<n>`, so never open a first field from the index that isn't. The plan line is checked against each copy as it is made, never by reading the index back. Also write `<run>/pr/DIRECTIVES`: the paths, one per line, of the plan's directive (its README, or its PRD when it has no README) and the active slice's design doc, and nothing else. Only those can carry the plan line:

   ```bash
   L() { cat "<run>/pr/${1}"; }; WT=$(L WT); HEAD_OID=$(L HEAD_OID); OUT="<run>/intent"; i=0; TAB=$(printf '\t'); NL=$(printf '\nx'); NL=${NL%x}
   mkdir -p "$OUT" && : > "$OUT/index" || echo "STOP: cannot write the plan index"
   while IFS= read -r p || [ -n "$p" ]; do
     [ -n "$p" ] || continue
     GIT_LITERAL_PATHSPECS=1 git -C "$WT" ls-tree -r -z --full-tree "$HEAD_OID" -- "$p" > "<run>/pr/tree" || { echo "STOP: cannot list a plan path"; continue; }
     [ -s "<run>/pr/tree" ] || printf 'not at the PR head: %s\n' "$p"
     while IFS= read -r -d '' e; do
       meta=${e%%"$TAB"*}; rel=${e#*"$TAB"}; mode=${meta%% *}; oid=${meta##* }
       case "$mode" in
         100644|100755) ;;
         *) printf 'skipped (mode %s): %s\n' "$mode" "$rel"; continue ;;
       esac
       case "$rel" in *"$NL"*) echo "STOP: a plan file's name holds a newline, which the index can't name"; continue ;; esac
       i=$((i + 1)); c="$OUT/plan-$i"
       { git -C "$WT" cat-file blob "$oid" > "$c" && printf '%s\t%s\n' "$c" "$rel" >> "$OUT/index"; } || { echo "STOP: cannot copy a plan file"; continue; }
       grep -q -x -F -e "$rel" "<run>/pr/DIRECTIVES" 2>/dev/null && grep -q -x -F -e 'Questions: do not block merge' -- "$c" || continue
       if [ "$(L CROSS)" = false ]; then printf 'no-block override: plan line in %s\n' "$rel"
       else printf 'plan line ignored (not a same-repository PR): %s\n' "$rel"; fi
     done < "<run>/pr/tree"
   done < "<run>/pr/PLAN"
   ```

   Read the plan only from those copies; `index` maps each copy to its path. A `no-block override` line means a copy holds the plan line (see **Questions**): note it under `## Intent sources`. A `plan line ignored` line means the PR is from a fork, or `gh` couldn't tell: the plan line doesn't count, so say so in Notes. A plan outside the repository is beyond a sandboxed peer's reach: copy it into `<run>/intent/` with your file tools (read, then write), never through a shell command, and only when it lies under the location found above. Any other path, such as one the PR body links elsewhere, needs the user's go-ahead before you read or copy it. List every path a reviewer reads under `## Intent sources`: `<run>/intent.md` first, then `<run>/intent/index` and the copies. With no plan folder (a hotfix), `intent.md` is the whole intent. A plan under an `_archive/` folder is history, not current intent: judge the PR against the code and the live plan, and against an archived one only as background.

2. **Project rules.** Read them as the base branch has them, so the PR under review can't rewrite the rules it is judged by: `<run>/pr/policy-rules` is what `devkit-config review-rules` printed at the base commit in step 0. Copy it to `<run>/rules.md` (`cp "<run>/pr/policy-rules" "<run>/rules.md"`).
   - If it holds instructions, follow them exactly; they add project-specific checks, grep gates and tier overrides to the rubric.
   - If it holds `# source: default` and nothing else, there are no project rules; the rubric applies alone.
   - If the body is `none`, project rules are switched off; the rubric applies alone.

   If `<run>/pr/changed` lists anything under `.devkit/`, add a Note: "review-rules read from the base commit; this PR's `.devkit/` changes take effect after merge."

3. **Tier.** Apply the precedence in **Tiers**, the PR body's `Tier:` values read from `<run>/pr/tiers`, and record the tier and the rule that chose it under `## Tier and peers`.

4. **Peers.** First copy the rubric into the run directory from this skill's real folder, so a symlinked install still finds its sibling. Every tier needs it, light included: the sub-agent (step 6) reads it too.

   ```
   cp "$(dirname "$(realpath "<this SKILL.md>")")/../adversarial-reviewer/SKILL.md" "<run>/rubric.md"
   ```

   `<this SKILL.md>` is this file's path in your own skills install, not a value from the PR; if it contains `"`, `$`, a backtick, `\` or a newline, copy the rubric with your file tools instead.

   Copy the touched files, on every tier, before any reviewer reads one. A touched file is read from `$HEAD_OID`, never from the checkout, as the rubric's **Reading touched files** says. Its name comes from the PR, so it never goes into a command: this one call copies each touched regular file (mode `100644` or `100755`) at `$HEAD_OID` into `<run>/head/` under a name it picks, records the original path in `<run>/head/index`, and names every other touched path. It writes `<run>/head/COPIED` last, and only when nothing stopped: an unreadable `<run>/pr/changed` stops it too, since the loop would never run and the empty index would look whole. Any `STOP` line → stop and show it, before any peer launches: a file that can't be copied would otherwise get a diff-only review that looks like a symlink's. The index is one line per copy, so a touched name holding a newline is refused here, as git-commit's direct-commit fallback refuses one; every first field is then `<run>/head/file-<n>`.

   ```bash
   L() { cat "<run>/pr/${1}"; }; WT=$(L WT); HEAD_OID=$(L HEAD_OID); OUT="<run>/head"; i=0; TAB=$(printf '\t'); NL=$(printf '\nx'); NL=${NL%x}; ok=1
   stop() { ok=; echo "STOP: ${1}"; }
   mkdir -p "$OUT" && rm -f "$OUT/COPIED" && : > "$OUT/index" || stop "cannot write the index"
   [ -f "<run>/pr/changed" ] && [ -r "<run>/pr/changed" ] || stop "cannot read the changed-file list <run>/pr/changed"
   while IFS= read -r -d '' p; do
     case "$p" in *"$NL"*) stop "a touched file's name holds a newline, which the index can't name"; continue ;; esac
     GIT_LITERAL_PATHSPECS=1 git -C "$WT" ls-tree -z --full-tree "$HEAD_OID" -- "$p" > "<run>/pr/tree" || { stop "cannot list a touched path"; continue; }
     [ -s "<run>/pr/tree" ] || continue   # deleted: the diff is all there is
     while IFS= read -r -d '' e; do
       meta=${e%%"$TAB"*}; rel=${e#*"$TAB"}; mode=${meta%% *}; oid=${meta##* }
       case "$mode" in
         100644|100755) i=$((i + 1)); { git -C "$WT" cat-file blob "$oid" > "$OUT/file-$i" && printf '%s\t%s\n' "$OUT/file-$i" "$rel" >> "$OUT/index"; } || stop "cannot copy a touched file" ;;
         *) printf 'from the diff only (mode %s): %s\n' "$mode" "$rel" ;;
       esac
     done < "<run>/pr/tree"
   done < "<run>/pr/changed"
   [ -z "$ok" ] || : > "$OUT/COPIED" || echo "STOP: cannot mark the copy complete"
   ```

   A symlink (`120000`) or a submodule (`160000`) is reviewed from the diff and never followed. Every reviewer reads the same copies: you at step 5, the sub-agent at step 6, and each peer through `<files>`.

   Now decide whether this is a re-review (**Re-reviews**). Its block writes `<run>/previous.md` and the range's start, `<run>/pr/PREV_HEAD`: the previous review's `Reviewed head:`, or for a same-head rerun its `since <sha>`. On a re-review, run this to write `<run>/delta.diff`; any `STOP` line → stop and show it:

   ```bash
   L() { cat "<run>/pr/${1}"; }; PREV=$(L PREV_HEAD); M=
   case $PREV in *[!0-9a-f]*|'') echo "STOP: PREV_HEAD is not a commit id" ;; *)
     [ -z "$(git -C "$(L WT)" rev-list --first-parent --merges "$PREV..$(L HEAD_OID)" 2>&1)" ] || M=--remerge-diff
     git -C "$(L WT)" log --first-parent $M --no-renames --name-only -z --format= "$PREV..$(L HEAD_OID)" > "<run>/pr/delta-paths" &&
     LC_ALL=C sort -z -u "<run>/pr/delta-paths" "<run>/pr/changed" > "<run>/pr/delta-all" &&
     xargs -0 sh -c '[ $# -gt 3 ] || exit 0; w=${1} a=${2} b=${3}; shift 3; GIT_LITERAL_PATHSPECS=1 git -C "$w" diff --no-renames "$a" "$b" -- "$@"' sh "$(L WT)" "$PREV" "$(L HEAD_OID)" < "<run>/pr/delta-all" > "<run>/delta.diff" || echo "STOP: cannot diff the re-review range" ;;
   esac
   ```

   When the range holds a merge from the base, delete from `<run>/delta.diff` the hunks the PR's own diff doesn't change, except in a file a fix round reverted or deleted or a merge resolved against the PR: keep every hunk of those (**The range**). Then put the re-review paragraph at the top of `<run>/rubric.md` before anything below runs, so every reviewer launched here reads it. Record the `Round:` line in `main.md`. On a first review with accepted findings, put the accepted-findings paragraph there instead (**Accepted findings**).

   **Security check.** On every tier and every round, with peers switched off too, start one more reader now, beside the rest: a fresh subagent that can run commands and read the web (in Claude Code, `general-purpose`). Its brief is [`../review-pr-security/SKILL.md`](../review-pr-security/SKILL.md) (that file's real path, found as the rubric's above), the checkout and commits in `<run>/pr/`, `<run>/rules.md`, `<run>/head/index`, and `<run>/security.md` to write its result to. On a re-review whose previous review has `Security: pass`, it reads `<run>/previous.md` and `<run>/delta.diff` instead of the whole PR, and looks for secrets in every commit of that range; after a `fail` or `incomplete` it checks the whole PR again, with `<run>/previous.md` for what was pushed back and why. Give it none of your findings. On a fork PR (`<run>/pr/CROSS` isn't `false`) a stranger wrote the text: use a reader without a shell or the web (in Claude Code, `code-reviewer`, with no `OUTPUT_FILE:` line). It gives its result in its answer; you run the searches and the package lookup, and write `<run>/security.md` from both. In a harness without subagents, make it a pass of your own, after step 8.

   Then run this on every tier:

   ```
   cd "$(cat "<run>/pr/WT")" && ~/.config/devkit/bin/devkit-config review-peers
   ```
   - If it prints instructions, follow them exactly: they name the peers, their order, their invocations, their liveness checks and the peers per tier, replacing the default below.
   - If it prints `# source: default` and nothing else, read [`PEERS.md`](PEERS.md) in this folder now and follow it.
   - If the body is `none`, peers are switched off: launch none, and note that config turned peers off. The tier's count is 0.
   - If it fails (exit 2), stop and show the error.

   The tier's peer count comes from what that printed. When it is 0, launch nothing and go to step 5.

   Fill the placeholders in every launch line and liveness check, in a configured section as in `PEERS.md`, the way `PEERS.md`'s **Placeholders** section says: each line runs as one call after its preamble, which loads the checkout and the two commits from `<run>/pr/`, and `<worktree>`, `<base>` and `<head>` become `$WT`, `$BASE_OID` and `$HEAD_OID`. The other placeholders are paths in `<run>`, a session id or a session name, all filled by you. Every placeholder must sit inside double quotes; a configured line that puts one anywhere else, stop and show it to the user.

   | placeholder | value |
   |---|---|
   | `<worktree>` | `$WT`, the checkout from step 0 |
   | `<base>` | `$BASE_OID` from step 0 |
   | `<head>` | `$HEAD_OID` from step 0 |
   | `<output-file>` | `<run>/<peer>.md` |
   | `<rubric>` | `<run>/rubric.md` |
   | `<intent>` | every path under `## Intent sources`, plus `<run>/rules.md`, comma-separated: all in `<run>` |
   | `<snapshot>` | `<run>/<peer>-head`, a directory that doesn't exist yet |
   | `<files>` | `<run>/head/index`, the touched-file copies made above |
   | `<session>` | claude's fresh UUID, or on a resume the previous round's id (**Peer sessions**) |
   | `<name>` | `[review]-` and the basename of `<run>` |

   Launch the tier's peer count from the available peers, first in order first (on a re-review, last round's peers first, **Peer sessions**), all in the background so they work while you audit. Record each launched peer, its output path and its `<session>` under `## Tier and peers` before launching it.

5. **Read the diff in full**, pinned to the commits under review: `L() { cat "<run>/pr/${1}"; }; git -C "$(L WT)" diff --no-renames "$(L MERGE_BASE)" "$(L HEAD_OID)"`. Then read the touched files in full, from the copies step 4 made: diffs hide context. Each line of `<run>/head/index` is a copy, a tab, and the path it came from. Read the copies with your file tools, and review every path step 4 named `from the diff only` from the diff. On a re-review, read `<run>/previous.md` and `<run>/delta.diff` (**Re-reviews**) instead of the full diff, then the touched files the range and the previous findings point at.

6. **Sub-agent audit** (Claude Code: the `code-reviewer` agent; in a harness without subagents, skip this step and let your own audit cover it). Run it in parallel with steps 7–8. The brief MUST include:
   - the rubric path, the intent paths, `<run>/rules.md`, and `<run>/head/index`, so it reads touched files from those copies;
   - a literal line `OUTPUT_FILE: <run>/subagent.md`, so the agent streams findings and questions to disk per its protocol;
   - a reminder to return ONLY a short status (path, per-severity counts, question count, verdict), not the findings themselves.

7. **Grep gates.** Append a one-line result for each gate to `## Grep gates` as it runs; do not batch.
   - **File-size gate (always run).** Flag any file the PR pushes *across* ~1000 lines (≤1000 on the base ref, >1000 on the head ref), and any already-oversized file it grows. A file the PR shrinks is never flagged, including one it moves: a rename is measured against its old path. Crossing is a decomposition smell, not an auto-fail: "this file crossed ~1k lines; decompose first, or is there a structural reason to keep it whole?"
     ```bash
     L() { cat "<run>/pr/${1}"; }; WT=$(L WT); MB=$(L MERGE_BASE); H=$(L HEAD_OID)
     git -C "$WT" diff -z --name-status -M "$MB" "$H" > "<run>/pr/moves" || echo "STOP: cannot diff the PR"
     while IFS= read -r -d '' st; do
       IFS= read -r -d '' f; old=$f
       case "$st" in R*|C*) IFS= read -r -d '' f ;; D) continue ;; esac   # a move names its old path first
       before=$(git -C "$WT" cat-file blob "$MB:$old" 2>/dev/null | wc -l | tr -d ' ')
       after=$(git -C "$WT" cat-file blob "$H:$f" 2>/dev/null | wc -l | tr -d ' ')
       msg=$(awk -v b="${before:-0}" -v a="${after:-0}" 'BEGIN{ if (a>1000 && a>b) printf "%d -> %d%s", b, a, (b<=1000?"  <-- CROSSED 1k":"") }')
       [ -z "$msg" ] || printf '%s: %s\n' "$f" "$msg"
     done < "<run>/pr/moves"
     ```
   - **Project gates.** Run every grep gate the project rules name.

8. **Own audit.** Read the rubric and apply all of it, plus the project rules. On a first review, be hostile: the PR is guilty until proven innocent. On a re-review, apply the rubric's **Re-review** section instead (see **Re-reviews**). Append each touched file's path to `## Files reviewed` *before* auditing it; this is the coverage log the resume mechanism reads. **Append each finding to `## Findings` as you find it**, one per `Edit` call, as `- file:path:line — <category> — <severity> — <note>`. Hold nothing in memory for the end.

9. **Security result.** Read `<run>/security.md` as soon as its reader is back.
   - An `Urgent:` line goes to the user at once, before the review goes on. *Unattended:* send a notification without the details when your harness has one, and put it first in the final report.
   - It is whole when it has a `Result:`, the `Head:` under review, a line for each of the seven checks, and `Findings:`. Otherwise run the check again.
   - Do a check it couldn't do yourself, and try a service that didn't answer once more before step 11. One that still can't be done keeps the `Security:` line at `incomplete`: say in Notes what it needs.
   - Confirm each `fail` in the code. A real one goes under Critical marked `(security)`, and fails every round, a re-review too, until it is fixed or the user accepts it by name. One the code refutes is dropped, with the reason in Notes. A pushed secret is fixed when the user says it was replaced; it is then listed as accepted.
   - A note worth fixing is a finding like any other, marked `(security)` too. Words that others can read stay neutral: what to fix, not the hole.
   - `Security: pass` means every check that applies was done and no `fail` is left open.

   **Peer results.** For each launched peer, wait for it to finish, then run its liveness check before reading it for content. On a re-review, a peer finding outside `<run>/delta.diff` and the code it touches counts only when it re-raises a previous finding; otherwise it goes under `Minor (deferrable):`.
   - **Dead run** (including one that reviewed the wrong checkout): note it and its cause. A dead resume first gets its one fresh launch of the same peer (**Peer sessions**); any other dead run, or that relaunch dead too, launch the next available peer not yet launched, and check that one in turn. A dead transcript's empty findings are not agreement; never fold them in.
   - **Live run:** fold its findings in, deduped against your own, the sub-agent's and the other peers', and labelled by source. Independent agreement is strong signal. A single-source finding still gets the same scrutiny: read the file before agreeing. A peer whose output format has no Intent conformance or Questions block (codex's review mode) still counts; your own audit fills those blocks.
   - Count the live peers against the tier. Short after fallback → `FAIL (peer shortfall)` (see **Tiers**).
   - Unless the verdict is `FAIL (peer shortfall)`, which records nothing (**Peer sessions**), record this round in `review-sessions/<pr>.json` with your file tool (`PEERS.md` **Review sessions**): `round`, the `head` reviewed, `<run>`, and every launched peer with its id, or `null` when it has none or its run was dead, and whether it resumed, and `live`: whether its run was live. A resumed peer's id is the `<session>` it resumed; a dead resume's live relaunch records its new id. A rerun at the same head replaces that round's entry.

10. **Questions.** Gather the questions from your audit, the `## Questions` section of `<run>/subagent.md` and every live peer, deduped. Drop one the user has answered, in the plan's open questions (README §0.6 or `questions.md`, their step 1 copies, never the checkout), as a decision, or in this conversation. Mark each `blocker: true|false` as **Questions** defines; when sources disagree, it is a blocker.

    Write `<run>/questions.md`: a line `pr-review on <headRefOid>`, then `## Questions for the human` with one line per question, and nothing else in the section. A question's id, `Q<k>`, is its position in that list, counting from 1:
    - `- blocker: true|false — <question> — options: <a> / <b> (raised by <source>)`;
    - with the no-block override, under each blocker, `  assumed: <the option> — <why>`;
    - with none, the single line `- none`.

    Copy that section into the Output block unchanged. A question can quote a machine-local rule, a private link or an unreleased plan, and a PR comment can be public, so the comment carries ids, never the question text. Write `<run>/comment.md`: the line `pr-review on <headRefOid>: open questions, full text in the review output`, then one line per question not already in the plan's open questions (README §0.6 or `questions.md`, their step 1 copies): `- Q<k> (blocker | not blocking): <a neutral one-line summary>`. The summary names no person, workspace or source and has no URLs. If it can't be written without private context, post the id alone: `- Q<k> (blocker)`. When it has any, post it as one PR comment:

    ```bash
    gh pr comment "$(cat "<run>/pr/N")" --body-file "<run>/comment.md"
    ```

    If the comment fails, say so in Notes and carry on.

11. **Synthesize.** Read `<run>/main.md`, `<run>/subagent.md`, `<run>/security.md` and the live peers' files from disk. Write the Output block to `<run>/final.md`, then echo it to chat. The verdict is:
    - `FAIL (peer shortfall)` when the tier's peer count wasn't met after fallback, whatever else was found;
    - otherwise `FAIL` when the `Security:` line isn't `pass`;
    - otherwise, on a re-review, `FAIL` only for the rubric's **Re-review** serious list, a serious previous finding still unfixed included; items under `Minor (deferrable)` never fail. On a first review, `FAIL` for any Critical or Smell finding not explicitly accepted by the user, any user story `broken`, or any in-scope user story `not addressed`. A unit the PR body lists under `## Not built` defers only its own work, as `deferred (<reason>)`, when it is backed: a §0.4 row names the slice or any story the unit carries and is still frozen (*Not before* after today, or not a real date; a passed date makes the unit buildable, so its absence is not addressed), its HITL field is set, or its *Depends on* chain reaches a backed unit; unbacked, it counts as not addressed. Every buildable unit's acceptance checks are still verified, even when it carries the same `US-n`, and a story partly deferred is judged on its built units, the deferral named in its evidence;
    - otherwise `FAIL` for any blocker question, unless the no-block override is set;
    - otherwise `PASS`. Non-blocking questions, and blockers the no-block override let through with their `assumed:` lines, don't change it.

### Resuming an interrupted review

If a prior `/pr-review` run was killed mid-flight, its run directory is still on disk with a partial `main.md` and possibly `subagent.md`. To resume:

- The user pastes the run directory path (or its `main.md` path) back into chat with an instruction like "resume from this".
- First check both completion markers: `<run>/pr/CAPTURED` (step 0's capture) and `<run>/head/COPIED` (step 4's copy). If either is missing, the run stopped before its inputs were whole: start a fresh run in a new run directory, from step 0. Never finish a partial capture or copy.
- On a re-review, step 4 is complete only when `<run>/delta.diff` exists and `<run>/rubric.md` starts with the re-review paragraph; on a first review with accepted findings, only when `<run>/rubric.md` starts with the accepted-findings paragraph. Otherwise redo step 4 from "Now decide whether this is a re-review".
- With both present, never rerun step 0 or step 4's copy block. `<run>/pr/` and `<run>/head/` hold the PR body, policy, commits and files the reviewers already used; a fresh read could change them under the run, and the `Policy:` line would then hash bytes no reviewer saw.
- Read the partial `main.md`. `## Tier and peers` says which peers ran and where their transcripts are. Use `## Files reviewed` as the coverage log: files listed there have been audited (clean audits leave findings empty but the path still appears). Continue with files not on that list, appending to the *same* file. With both markers present, do not create a new run directory — that would orphan the partial work.
- The `## Files reviewed` log is best-effort: if the previous run crashed mid-file, re-auditing that file is cheap insurance. Prefer redundant work over missed coverage.
- A `<run>/security.md` that isn't whole (step 9) means the security check never finished: start it again.
- The sub-agent can be resumed the same way: pass the existing `<run>/subagent.md` path as `OUTPUT_FILE:` and instruct it to read what's already there and continue.

## Empirical gate during synthesis

The rubric's empirical gate binds every source, peers and sub-agent included. A peer finding that claims a syntax error, a missing API or model, or an import that can't work ships only after a tool run proves it. If the PR's suite is green, flag the contradiction instead of folding the finding in ("codex says SyntaxError, but the suite is green — discarded after `py_compile` confirmed valid").

## Re-review recommendation

This line is advisory: nothing gates on it, and `/afk-merge` ignores it. On a re-review, write `Re-review: REDUNDANT — re-review round <n>`: from round 2 the verdict alone decides.

On a first review, separate from the PASS/FAIL verdict, judge whether an independent second pass would add value or is wasted effort. This is not the re-review after fixes (that always happens on a FAIL). It answers: given what this review actually saw, how much should the user trust a *single* pass before merging?

Output one of two recommendations with **reasoning that cites the three drivers**:

- **REDUNDANT** — a second pass would almost certainly surface nothing new.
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

(The Verdict line holds the verdict and nothing after it: `merge-pr` matches `Verdict: PASS` exactly. Its basis goes in Notes.)

PR: <url from gh pr view>

Tier: light | standard | deep — <the rule that chose it> — peers <live>/<required>

Reviewed head: <sha>

Round: <n> — first review | re-review since <sha>

Base: <baseRefName> @ <merge-base sha>

Policy: <the contents of <run>/pr/POLICY, step 0>

Security: pass | fail | incomplete

(One word, step 9's: `merge-pr` matches `Security: pass` exactly.)

Re-review: REDUNDANT | RECOMMENDED — <one-line reasoning citing issue count/severity, complexity, and size>

Critical (must fix before merge):
- [findings]

Smells (must fix or justify):
- [findings]

Architecture:
- [findings]

Coverage:
- [findings]

Minor (deferrable):
- [re-review, or any review with an accepted finding: `file:line — <finding>`, still unfixed from the previous review or new; never fails the verdict. On the passing review this is the complete list of what is left, because each re-review re-checks the one before]

Intent conformance:
- US-<n> — met | broken | not addressed | deferred (<reason>) — <evidence>
- Unrecorded deviations: <or "none">
- Intent section: matches | missing | skips <US-n or D-n> | contradicts <US-n or D-n> | unverified (no independent request) | n/a (no `Questions file:` line)
- Docs: covered | drift: <file:line>

## Questions for the human
- [one line per question (step 10): `- blocker: true|false — <question> — options: …`, with `  assumed: …` under a blocker the no-block override let through; or the single line `- none`]

Notes:
- [peer status lines]
- questions comment: posted <url> | failed (<error>) | none to post
- question block: on | overridden (--no-question-block | plan line in <path>)
- [non-blocking observations]
```

If FAIL: do not merge. Surface the findings to the user and to the implementing agent. Re-run /pr-review after fixes. A FAIL that blocker questions caused needs the user's answers, or a rerun with `--no-question-block`; fixing code doesn't clear it.

If only the security check holds it: there is nothing for `fix-pr-review` to fix either. Say what is missing, or which secret has to be replaced and where it is, never its value. Run the review again once that is done.

If `FAIL (peer shortfall)`: there is nothing for `fix-pr-review` to fix, and a re-run will fail the same way. Name what would meet the tier: install or repair a peer, configure `review-peers`, or pick a lower tier explicitly. Any findings listed still need fixing once the tier can be met.

If PASS: green-light merge. State the basis for the pass in Notes — do not just say "looks good."

## Anti-patterns in this skill

- **Skimming**: reading only the diff. Diffs hide regressions in untouched files. Read the touched files in full.
- **Bulk-passing**: passing 10 PRs in a row without finding anything. Either I'm running this on trivial PRs (in which case why am I running it?) or I'm not looking carefully.
- **Self-defense**: writing the review and then arguing why my own choices were correct. Switch posture: I am reviewing someone else's work. The implementer is not me.
- **Ratifying**: matching the framing of the PR description. The PR description tells me what the author *thinks* the change does; the diff tells me what it actually does. Trust the diff.
- **Counting a dead peer**: folding a transcript in without its liveness check, or reporting a tier as met on the strength of one.
- **Taking the PR's word for its own review**: reading rules, the docs location or peer commands from the branch under review. Rules and docs come from `<base>`; peers only from your own config.
