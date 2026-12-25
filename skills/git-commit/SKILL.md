---
name: git-commit
description: Git add and commit with conventional commit format. No AI watermarks.
disable-model-invocation: false
---

# Commit

One focused commit, in the project's style, whose message says why.

**Never on `main`, `master`, `demo`, `production` or the remote's default branch.** On one of them, stop and ask the user for a feature branch. Only the user's explicit instruction for this commit changes that: the script then takes the branch's name as its third argument.

**No AI marks:** no watermark, no `Co-Authored-By` for an AI, no bot attribution.

**No file name in a command line:** one can come from somebody else's PR. Write the paths that belong to this commit into a `mktemp` file (`<list>`) with your file tool, one per line, whichever way you commit.

By default the commit's type is the branch's (`fix/*` → `fix:`).

## With git-master

Use the `git-master` agent where you can dispatch it: Claude Code lists it among the Agent tool's types, Cursor has `~/.cursor/agents/git-master.md`. Give it `<list>`'s path, tell it to commit exactly those files, and say why the change was made. A protected branch the user named for this commit: name it too. It checks the branch, finds the project's convention and commits.

## Without git-master

Codex and Antigravity have no such agent, and a subagent can't always start one. Then commit yourself:

1. Read `git status --porcelain=v1 -z --untracked-files=all --no-renames | tr '\0' '\n'` (one changed file per line as `XY <path>`; a moved file is two lines, and both belong in the commit), `git diff`, and `git log --oneline -10` for the convention.
2. Fill two `mktemp` files with your file tool:
   - `<list>`: the paths, copied whole from after the three status characters. Files, not directories, and never everything by default.
   - `<msg>`: a conventional subject, and a body that says why.
3. Run the script beside this file. An installed skill is a symlink: resolve this skill's real directory with `realpath` first.

   ```bash
   sh "<this skill>/scripts/commit.sh" "<list>" "<msg>"
   ```

It checks the branch, the message and the list, asks the remote for its default branch for at most ten seconds, and commits exactly the listed files. It prints the new commit, or one of these:

- **`STOP`** about the branch, an operation in progress, files already staged, or a newline in a name → ask the user.
- **`STOP`** about the list or the message → correct that file and run it again. A nested checkout you didn't mean to commit → ask the user.
- **`STOP: git add or git commit failed`** → git's own error is above it, usually a hook. Fix the cause and run it again. Never skip the hook.
- **`nothing to commit`** → say so. No empty commit.

Any other `STOP` → show it to the user.

Additional details: $ARGUMENTS
