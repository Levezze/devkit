---
name: setup-project
description: "Interview the user about how this repo plans, tracks, publishes and reviews work, and write its devkit workflow file, shared or personal."
disable-model-invocation: true
---

# Setup Project

Writes the **project layer** of the devkit workflow config for the current repo: `.devkit/workflow.md` (committed, shared) or `.devkit/workflow.local.md` (personal, never committed). Either one replaces the user-level file section by section. Machine-wide defaults belong to `/setup-devkit`.

Read `~/.config/devkit/share/workflow-setup.md` before step 1; if it is missing, stop and ask the user to re-run devkit's installer (`node install.js` in the devkit checkout, choosing Full, or Categories with Skills selected), since it installs that file. It is the reference for the file format, the shape of each section, editing an existing file, and the write-and-verify finish.

## 1. Locate the repo

1. `git rev-parse --show-toplevel` gives the checkout root. Outside a git repo, tell the user: only a shared `.devkit/workflow.md` makes sense there, and every git command in steps 4–5 is skipped. Ask before going on.
2. Linked worktree? Compare `git rev-parse --path-format=absolute --git-dir` with `--git-common-dir`. When they differ, the common dir ends in `/.git`, and `git config --file "<common dir>/config" --bool core.bare` is not `true`, the common dir's parent is the **main checkout**. A bare repo has none.
3. Run `cd "<checkout root>" && ~/.config/devkit/bin/devkit-config --doctor`. It lists every layer, which exist, and where each section resolves from now. Exit 2, or a missing resolver: stop and show the error.

Done when you know the checkout root, the main checkout if any, and the current layers.

## 2. Choose the file

Ask which file, with the trade-off:

- **`.devkit/workflow.md`, committed.** Everyone who clones the repo gets it, and changes go through review like code. Fits a team that shares one workflow. It is as public as the repo.
- **`.devkit/workflow.local.md`, personal.** Only you see it, and it is never committed. Fits a repo whose team does not share your tools; a client repo usually wants this, since your tracker, docs and reviewer CLIs are not theirs to carry. It wins over the committed file, section by section.

In a linked worktree, the personal file goes in the main checkout by default: the resolver reads the main checkout's copy from every worktree, while a copy in this worktree is gone when the worktree is removed. Ask if the user wants it here instead. The committed file goes in this worktree, on this branch.

If the chosen file exists, read it whole: this run is an edit pass, per the reference. Done when the user has picked a file and its directory.

## 3. Interview

Go section by section: `docs`, `tracking`, `publish`, `review-rules`, `links` for the personal file only (never offer it for the committed file, which the resolver ignores for it), then `review-peers` only when this project needs different peers from the machine's, and only in the personal file: the resolver never reads `review-peers` from the committed one. For each:

1. Run `~/.config/devkit/bin/devkit-config <section>` and tell the user what it resolves to today and from which file.
2. Offer the shapes from the reference, then take the user's own words.
3. The answer is one of: a value; `none`, switching the section off for this project even when a lower layer sets it; or left out, falling through to the next layer that sets it. For a left-out section, tell the user the reference's layer order rather than naming a file: the resolver shows only the current winner, so it cannot say what is underneath a section this file already sets. Step 5's doctor run shows where the section resolves once the file is written.

Done when each section offered has one of those three answers.

## 4. Plan the ignores

Nothing is written in this step: the ignore lines are part of what the user approves in step 5. Outside a git repo, skip it.

- **Personal file.** `.devkit/workflow.local.md` goes in the exclude file of the checkout that will hold it: `git -C "<checkout root>" rev-parse --path-format=absolute --git-path info/exclude` prints its path, correct in worktrees too. Pass it to `add_ignore` in step 5 quoted.
- **Context maps.** When the plan folder from `docs` is inside this repo (the built-in default is `docs/plans/`), offer to ignore its context maps: `<plan root>/**/*.map.md`, for example `docs/plans/**/*.map.md`. Shared config: in `.gitignore` at the checkout root, so the whole team ignores them. Personal config: in the exclude file. When the plan folder lives outside this repo, skip this and say why.

Done when you know each pattern and the file it goes in.

## 5. Approve, ignore, write, verify

1. Show the whole workflow file, per the reference, and each planned ignore line with the file it goes in. Go on only after the user says yes.
2. **Ignore first**, so the personal file is never on disk unignored. Append each planned line only when absent, ending the file with a newline first:

   ```bash
   add_ignore() {  # add_ignore <file> <pattern>
     mkdir -p "$(dirname "$1")"
     grep -qxF -- "$2" "$1" 2>/dev/null && return
     [ -s "$1" ] && [ -n "$(tail -c1 "$1")" ] && echo >> "$1"
     printf '%s\n' "$2" >> "$1"
   }
   ```

3. **Prove each planned pattern ignores.** Check only the patterns step 4 planned, one path per pattern, and skip this item when none were planned. Run each check against the checkout that holds the ignore, by its root, whatever directory you are in: `git -C "<checkout root>" check-ignore -q -- <path>` must exit 0. The paths:
   - the personal file: `.devkit/workflow.local.md`;
   - context maps: a path under the plan root that need not exist, such as `docs/plans/probe/x.map.md`.

   On a non-zero exit, stop before writing:
   - `git -C "<checkout root>" ls-files --error-unmatch -- <path>` succeeds: the path is already in git's index, and `check-ignore` never ignores a tracked file. Tell the user to run `git rm --cached <path>` and commit that.
   - Otherwise run `git -C "<checkout root>" check-ignore -v -- <path>` to diagnose. It also prints a negating `!` rule, so its output is never proof that a path is ignored. Show the rule that wins and ask how to fix it.
4. **Write the file.** A personal file starts with the marker line from the reference, as its first line.
5. **Verify.** Run `cd "<checkout root>" && ~/.config/devkit/bin/devkit-config --doctor`, and handle its exit code per the reference. For each section the file leaves out, tell the user which file it now resolves from, as the doctor's `Sections:` lines show.
6. A shared file, and any `.gitignore` change, still need committing. Say so, and leave the commit to the user.

Done when every planned pattern passes `check-ignore -q` (or none was planned), the doctor lists the file as `found` and reports no problem with it, and its output is shown.
