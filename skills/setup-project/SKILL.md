---
name: setup-project
description: "Interview the user about how this repo plans, tracks, publishes and reviews work, and write its devkit workflow file, shared or personal."
disable-model-invocation: true
---

# Setup Project

Writes the **project layer** of the devkit workflow config for the current repo: `.devkit/workflow.md` (committed, shared) or `.devkit/workflow.local.md` (personal, never committed). Either one replaces the user-level file section by section. Machine-wide defaults belong to `/setup-devkit`.

Read `~/.config/devkit/share/workflow-setup.md` before step 1; if it is missing, stop and ask the user to re-run devkit's installer (`node install.js` in the devkit checkout), since it installs that file. It is the reference for the file format, the shape of each section, editing an existing file, and the write-and-verify finish.

## 1. Locate the repo

1. `git rev-parse --show-toplevel` gives the checkout root. Outside a git repo, tell the user: only a shared `.devkit/workflow.md` makes sense there, and no ignore checks run. Ask before going on.
2. Linked worktree? Compare `git rev-parse --path-format=absolute --git-dir` with `--git-common-dir`. When they differ and the common dir ends in `/.git`, its parent is the **main checkout**.
3. Run `~/.config/devkit/bin/devkit-config --doctor` from the checkout root. It lists every layer, which exist, and where each section resolves from now. Exit 2, or a missing resolver: stop and show the error.

Done when you know the checkout root, the main checkout if any, and the current layers.

## 2. Choose the file

Ask which file, with the trade-off:

- **`.devkit/workflow.md`, committed.** Everyone who clones the repo gets it, and changes go through review like code. Fits a team that shares one workflow. It is as public as the repo.
- **`.devkit/workflow.local.md`, personal.** Only you see it, and it is never committed. Fits a repo whose team does not share your tools; a client repo usually wants this, since your tracker, docs and reviewer CLIs are not theirs to carry. It wins over the committed file, section by section.

In a linked worktree, the personal file goes in the main checkout by default: the resolver reads the main checkout's copy from every worktree, while a copy in this worktree is gone when the worktree is removed. Ask if the user wants it here instead. The committed file goes in this worktree, on this branch.

If the chosen file exists, read it whole: this run is an edit pass, per the reference. Done when the user has picked a file and its directory.

## 3. Interview

Go section by section: `docs`, `tracking`, `publish`, `review-rules`, then `review-peers` only when this project needs different peers from the machine's. For each:

1. Run `~/.config/devkit/bin/devkit-config <section>` and tell the user what it resolves to today and from which file.
2. Offer the shapes from the reference, then take the user's own words.
3. The answer is one of: a value; `none`, switching the section off for this project even when the user file sets it; or left out, falling through to the user file.

Done when each of the five sections has one of those three answers.

## 4. Ignore what is never committed

Both cases below append a pattern to an ignore file. Append it only when absent, and end the file with a newline first:

```bash
add_ignore() {  # add_ignore <file> <pattern>
  mkdir -p "$(dirname "$1")"
  grep -qxF -- "$2" "$1" 2>/dev/null && return
  [ -s "$1" ] && [ -n "$(tail -c1 "$1")" ] && echo >> "$1"
  printf '%s\n' "$2" >> "$1"
}
```

The exclude file is `$(git rev-parse --path-format=absolute --git-path info/exclude)`, run in the checkout that holds the file; it is correct in worktrees too.

- **Personal file.** Before writing it, add `.devkit/workflow.local.md` to the exclude file, so the file is never unignored.
- **Context maps.** When the plan folder from `docs` is inside this repo (the built-in default is `docs/plans/`), offer to ignore its context maps: `<plan root>/**/*.map.md`, for example `docs/plans/**/*.map.md`. Shared config: append it to `.gitignore` at the checkout root, so the whole team ignores them. Personal config: append it to the exclude file. When the plan folder lives outside this repo, skip this and say why.

Verify each pattern with `git check-ignore -v <path>`, using a path that need not exist, such as `docs/plans/probe/x.map.md`. It prints the matching rule; no output means the pattern does not match, so fix it before going on. Done when each pattern you added is matched.

## 5. Write and verify

Follow the reference's "Write and verify": show the whole file, write it on a yes, then run `--doctor` from the checkout root and show its output.

- A personal file starts with the marker line from the reference, as its first line.
- A shared file, and any `.gitignore` change, still need committing. Say so, and leave the commit to the user.

Done when the doctor lists the file as `found`, reports no problem with it, and its output is shown.
