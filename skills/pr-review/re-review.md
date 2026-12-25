# A PR that was reviewed before

Read this at `/pr-review` step 4, when a previous review of this PR exists. `<skill>` and `<run>` are the ones `SKILL.md` names.

## Which one this is

Read the previous review's `PR:`, `Tier:`, `Verdict:` and `Round:` lines (no `Round:` line: round 1).

- Its verdict was `FAIL (peer shortfall)` → it judged nothing. Use the one before it.
- Its `PR:` differs, or its tier is lower than this run's → a first review.

Otherwise write its `final.md` path into `<run>/pr/PREV_REVIEW` with your file tool, and run:

```bash
bash "<skill>/scripts/round.sh" "<run>"
```

It prints this review's `Round:` line, with a `why:` line when this is a first review: another `Base:` branch, another `Policy:`, or a head the reviewed one isn't an ancestor of (a rebase). Any `STOP` line → stop and show it. An unchanged head is the same round run again, with the same `since <sha>`. On a re-review it has also built `<run>/previous.md`, with what the fix round pushed back on, and why, under `## Pushed back`.

## The range

```bash
bash "<skill>/scripts/delta.sh" "<run>"
```

This writes `<run>/delta.diff`, what changed in the PR's own files since the previous review. When the range holds a merge from the base, delete the hunks the PR's own diff doesn't change, except in a file that a fix round reverted or deleted or that the merge resolved against the PR: keep every hunk of those.

## Telling every reviewer

Append the findings the user accepted to `<run>/previous.md` under `## Accepted`. Then put this at the top of `<run>/rubric.md`, before any reviewer starts:

> Re-review, round <n>. The previous review is `<run>/previous.md`. Review `<run>/delta.diff` (the range since that review, limited to this PR's own changes) and the code it touches, instead of the full PR range your launch line names, and apply the **Re-review** section of this rubric: re-check the previous findings first, then the serious list; everything else goes under `Minor (deferrable):`.

A peer finding outside `<run>/delta.diff` and the code it touches counts only when it re-raises a previous finding. Otherwise it goes under `Minor (deferrable):`.

## Peer sessions

A first review launches every peer fresh. A re-review resumes the previous round's peers from `review-sessions/<pr>.json` (`PEERS.md` **Review sessions**), in a file whose `repo` is this PR's base repository.

- **Which round.** The last one whose `run` is the previous review's run directory. With no such round, every peer starts fresh. Only a previous review that names no run directory falls back to the last round whose `head` is the range's start. On a same head rerun of a re-review, the round being run again counts as the previous one, and its peers resume; a first review run again starts every peer fresh.
- **Which peers.** The previous round's live peers (`live` in its entry) that are still available come first, up to the tier's count. The fallback order fills the rest.
- **Which line.** A peer with a `session` there (letters, digits and `-` only) gets its resume line with that id as `<session>`. Any other peer, `codex` always, gets its first-review line.
- **A dead resume** gets one fresh launch of the same peer before the fallback moves on, for claude under a new UUID. Keep the dead transcript as `<run>/<peer>-resume.md` and say so in Notes.
