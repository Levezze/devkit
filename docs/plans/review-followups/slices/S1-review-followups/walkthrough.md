# S1 review-followups — Walkthrough

Updated: 2026-12-07
Up: [`design.md`](design.md)

## §4.1.3 U1.3 Worktree cleanup
*updated 2026-12-07*

Runs after merge-pr's root refresh. Branch names and paths are data: read into variables, expanded only in double quotes, never pasted.

```sh
ROOT    = the main checkout (parent of the git common dir)
HERE    = the worktree the block runs from (git rev-parse --show-toplevel)
merged  = gh pr list --state merged --limit 1000   # one call: head commit, head branch, base branch
          gh failed -> "skipped", nothing removed
for each worktree in `git worktree list --porcelain -z` (path, branch, locked, bare):
  bare, or path == ROOT   -> skip silently
  directory missing       -> "kept: its directory is missing"
  path == HERE            -> "kept: this session's own"
  locked                  -> "kept: locked"
  no branch               -> "kept: detached HEAD"
  branch is the default, or a base branch in `merged` -> "kept: PRs merge into this branch"
  status --porcelain (untracked included) not empty   -> "kept: uncommitted or untracked files"
  (tip, branch) not in `merged`                       -> "kept: no merged PR at its commit"
  else: git worktree remove <path>  (no --force)
        git branch -D <branch>      (safe: tip is a merged PR's head)
        -> "removed <path> (<branch>)"
for each local branch no worktree holds:
  same two tests (not long-lived, (tip, branch) in `merged`) -> git branch -D, "removed branch <branch>"
```

What the walk exposed:

- A squash merge leaves the branch unmerged in git's eyes, so `git branch -d` refuses it. The test "tip is a merged PR's head" is what makes `-D` safe: every commit on the branch was in that PR.
- A branch name reused after its PR merged has a new tip, so it is kept.
- The session's own worktree can't be removed from under it. It is kept and named; the next merge from any other checkout sweeps it. merge-pr says to run the block from the root checkout when the session doesn't live in the worktree.
- The host lists PRs by branch name across forks, so a fork's same-named PR could be listed. The tip check covers it: a different commit is not this branch.
- No `--force` on `worktree remove`: git itself refuses a dirty or locked worktree, a second guard behind the block's own checks.

Changed while building:

- **One host call, not one per branch.** The block reads the last 1000 merged PRs once and matches locally. A leftover older than that is kept, which errs the safe way.
- **Long-lived branches are kept.** A `main` → `production` promotion by PR makes `main`'s tip a merged PR's head. The block keeps the default branch and every branch a listed PR merged into.
- **Branches without a worktree are swept too.** A PR built in the root checkout leaves only a local branch, and US-3 names the branch as well as the worktree.
- **No `git worktree prune`.** Pruning at once would drop the registration of a worktree on a volume that is not mounted. git's own gc prunes after its grace period.

## §4.1.4 U1.4 Keep going
*updated 2026-12-07*

Prose only. Each sentence that told the agent to stop, and what replaces it:

| Where | Today | After |
|---|---|---|
| `pr-review` *Read-only* | "After presenting findings, **stop and wait**. The user decides what to fix…" | The request decides. Asked only for a review: end with the findings. A step of getting a change merged: on FAIL go on to `/fix-pr-review`, on PASS to `/merge-pr`. Still read-only. |
| `fix-pr-review` step 4 | "Then STOP and wait for user decision on the pushback rows… halts execution even under auto mode" | Record each pushback (commit line, summary) and go on. One that turns on what the user meant is a blocker question, which does stop. |
| `fix-pr-review` step 8 | ends at the summary | After the push, go back to `/pr-review` when the request reaches the merge. |
| `implement` §6 | "Stop at the open PR… Suggest `/pr-review`." | Show the PR and go on to `/pr-review`. |
| `merge-pr` step 5 | "Wait for explicit yes" | Unchanged for a session without merge authority; says what authority is. |
| workflow section | lists the steps | Adds: run them without ending the turn; the list of what ends it. |
| `fix-pr-review` step 7 | "nothing to commit … stop here" | PASS: go on to `/merge-pr`. FAIL with every finding pushed back: put the pushbacks to the user (D-18). |
| `implement` §4 checkpoint | "then wait for the go" | Show the unit's result and go on; only a blocker question waits (D-19). |

What the walk exposed:

- afk-merge quotes the first two sentences in its override list. Those bullets are reworded to quote the new text; its behaviour doesn't change.
- A blocker question already fails the review, so "blocker question" as a stop needs no new machinery.
- The developer's own global instructions name the sub-skills' stop defaults in their resume block. That file is theirs; this slice doesn't edit it, and nothing in it becomes false.
- D-13's list is not closed: each skill keeps the gates it names (no CI, a merge queue, a blocked root refresh, a peer shortfall). The workflow section says "such as" for that reason.
