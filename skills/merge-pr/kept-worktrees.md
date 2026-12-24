# Worktrees the cleanup kept

`merge-pr` step 7's cleanup keeps a merged worktree while it holds files git ignores and nothing else has: `*.local.md`, `*.map.md`, and standalone discussion docs (files ending in `.md` under a `discussions/` folder, outside `node_modules`). A plan's `*.local.md` and `*.map.md` files are the user's to move: name them in the report. Discussion docs you move.

## Discussion docs in a kept worktree

Do this for this PR's worktree and for one an earlier merge left. The rules are the `discussion-doc` skill's *Moved out of a worktree*; this is the order that keeps a partial move safe.

1. **Find the main checkout**: the common git dir's parent, only when that dir ends in `/.git` and the repository isn't bare. With no main checkout, or one you can't write to, move nothing and name the doc's path in the report.
2. **Choose every destination once, before anything moves**, and count each one chosen as taken for the next:
   - A discussion folder is one directly under a `discussions/` folder, never `discussions/` itself. It moves whole, every file and subfolder, to the same path in the main checkout. Path taken → a free name beside it, `<slug>.from-<branch>/`, with each `/` in the branch name replaced by `-`, and `-2`, `-3` added while that is taken too. Two discussions are never mixed.
   - A file directly under `discussions/` keeps its path. Name taken → `<stem>.from-<branch>.<ext>`, made free the same way, with the `-2` before the extension; without an extension, `<name>.from-<branch>`.
   - When the report of an earlier, stopped move from this worktree names a destination, continue into that one. Without such a report the path counts as taken.
3. **Keep every renamed destination out of git before anything moves into it**, as `discussion-doc`'s *Local by default* does (a folder's path ends in `/`). Move into it only once `git check-ignore -q <path>` succeeds in the main checkout; when it doesn't, leave that folder or file and name it in the report.
4. **Move in two passes** over all the worktree's `discussions/` folders, outside `node_modules`: every file that doesn't end in `.md` first, then every `.md` file. `mkdir -p` each folder, then `mv -n` each file, never over a file already there. Stop at the first one that fails: what is left still holds its `.md` files, and those keep the worktree.
5. **Run the cleanup again** only when every ignored file under those folders has moved. Otherwise the worktree stays, and the report names each file left and each folder or file that got a new name.

## This session's own worktree

When the merged PR's worktree is the one you work in, move its discussion docs the same way, but last: after every other step, the close-out and the final report included, since you may still write into the doc. Then tell the user its new path, and what was renamed or left behind. Don't run the cleanup again for it: the next merge from another checkout removes the worktree.

## What a removed worktree takes with it

Every other ignored file: `node_modules`, and also a `.env` kept only there or a folder under `discussions/` with no `.md` file in it.
