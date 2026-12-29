---
name: setup-project
description: "Interview the user about how this repo plans, tracks, publishes and reviews work, write its devkit workflow file, shared or personal, and offer the devkit workflow section for its CLAUDE.md / AGENTS.md."
disable-model-invocation: true
---

# Setup Project

Writes the **project layer** of the devkit workflow config for the current repo: `.devkit/workflow.md` (committed, shared) or `.devkit/workflow.local.md` (personal, never committed). Either one replaces the user-level file section by section. Step 6 then offers the devkit workflow section for the repo's `CLAUDE.md` / `AGENTS.md`. Machine-wide defaults belong to `/setup-devkit`.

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

Go section by section: `docs`, `tracking`, `publish`, `review-rules`, `followups`, `links` for the personal file only (never offer it for the committed file, which the resolver ignores for it), then `peers` only when this project needs different peers from the machine's (another subscription, say), with `review-peers` or `consult-peers` for one of the two alone, and only in the personal file: the resolver never reads any of the three from the committed one. In one file those two win over `peers`, so when the user moves a file to `peers`, remove them from it. For each:

1. Run `~/.config/devkit/bin/devkit-config <section>` and tell the user what it resolves to today and from which file. For `peers`, run it for `review-peers` and `consult-peers` instead: those say who reviews and who is consulted today.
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
     mkdir -p "$(dirname "${1}")"
     grep -qxF -- "${2}" "${1}" 2>/dev/null && return
     [ -s "${1}" ] && [ -n "$(tail -c1 "${1}")" ] && echo >> "${1}"
     printf '%s\n' "${2}" >> "${1}"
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

## 6. Instruction-file section

Offer the devkit workflow section (it tells agents which skill to pick for a change) for this repo's instruction files, so it travels with the repo. It is independent of steps 2–5: the user may decline it, or take it alone.

1. **Look.** If `~/.config/devkit/bin/devkit-section` is missing, the install predates this step: skip it, and tell the user to re-run devkit's installer as above to get it. The section routes to `implement`, `build-chore`, `build-fix`, `build-refactor`, `build-prototype`, `plan-implementation`, `plan-feature` and `plan-project`, so check they are installed for the environment you run in: a `SKILL.md` under `~/.claude/skills/<name>/` (Claude Code), `~/.codex/skills/<name>/` (Codex), `~/.cursor/skills/<name>/` (Cursor) or `~/.gemini/config/skills/<name>/` (Antigravity). If any is missing, name it, say the Skills package of devkit's installer adds them, and skip this step: offer no section. At the checkout root, check `CLAUDE.md` (Claude Code reads it) and `AGENTS.md` (Codex, Cursor, Antigravity): missing, a regular file, or a symlink (`readlink`). Two names linked to one file get the section once. Run `~/.config/devkit/bin/devkit-section print workflow` and show the block.
2. **Ask** which files get it, and for each one, **commit** or **keep local**. For both, judge the file that receives the bytes, not the name. Resolve it first: for a symlink, its target is `realpath "<file>"`; otherwise it is the file itself. Its checkout root is `git -C "$(dirname "<target>")" rev-parse --show-toplevel`, which may be another repo, or none. For a symlink, ask in the same question whether devkit may write through the link to that target, naming it and saying it may sit inside a git repo. A yes is the approval item 3 passes on the first write. On no, skip that file, unless the user takes the **Commit** offer below to replace the link with a regular file.
   - **Already local:** on a rerun, a target whose first line is the `devkit:local` marker, or that `git -C "<target root>" check-ignore -q -- "<target>"` reports as ignored, stays local. Say so, and update its section as a local file. Offer commit only if the user separately approves converting it: removing the marker line, if any, and the rule that ignores it (`check-ignore -v` names it), both shown first.
   - **Commit:** only when the target lies inside this checkout. The user commits it, like the shared workflow file. A target outside it, such as a file in a dotfiles checkout, would put the section there, and this repo's git would record only the link. Name where the write would land, and offer instead to replace the link with a regular file in this checkout holding the section, or keep local.
   - **Keep local:**
     - Offer keep local only when the target is untracked in its own checkout: `git -C "<target root>" ls-files --error-unmatch -- "<target>"` fails. A tracked target cannot be kept out of git, even behind an untracked link. Say so, and offer to commit the section instead, or to rely on the user-level section the installer writes.
     - The exclude line goes in the target's own checkout, anchored at its root: `/` plus the target's path from that root, such as `/CLAUDE.md` or `/AGENTS.md`. An unanchored `CLAUDE.md` would also hide every nested `CLAUDE.md`.
     - Otherwise follow step 4–5's rules for the personal file: plan the line, show it, add it with `add_ignore` to that checkout's exclude file, and prove `git -C "<target root>" check-ignore -q -- "<target>"` exits 0 before writing. A target outside any checkout needs no exclude.
     - A missing local file is created with `--local`, which puts the local marker first. An existing untracked file keeps every byte and is only excluded.

   Outside a git repo there is nothing to commit or exclude: offer to write the file as it is.
3. **Write** each approved file with `~/.config/devkit/bin/devkit-section apply workflow "<file>"`, plus `--local` for a new local file. For a file that was a symlink in item 2, also pass `"--through-symlink=<target>"`, with the target item 2 resolved and the user approved, as one quoted argument. The write then lands on that file only: a link moved, removed or replaced since item 2 exits 3 and writes nothing. The one exception is a link the user chose in item 2 to replace with a regular file. Never remove the link before its replacement exists:

   ```bash
   new="$(dirname "<file>")/.$(basename "<file>").devkit-new"
   ~/.config/devkit/bin/devkit-section apply workflow "$new"   # must print created
   [ -L "<file>" ] && [ "$(realpath "<file>")" = "<target>" ] && mv -f "$new" "<file>"
   ```

   The section is staged in a new file beside the link, the link is checked to still resolve to the target item 2 judged, and only then is the finished file renamed over the link, which replaces the link and leaves its target untouched. If the apply fails or the check does not hold, delete the staged file, keep the link, and go back to item 2 for that file. `devkit-section` adds the section between `<!-- devkit:begin workflow -->` and `<!-- devkit:end workflow -->` markers, never changes a byte outside them, and replaces the section in place on a re-run. Exit codes:
   - `0`: done; it prints `created`, `updated` or `unchanged`.
   - `3` on a write without `--through-symlink`: the file goes through a link item 2 did not see as one, such as a file under a symlinked directory, or a regular file replaced by a link since then. Compare the file it resolves to (in the message) with the target item 2 (**Ask**) judged. If they differ, go back to item 2 for that file, judging the path the message names as its target, since the commit-or-local choice and exclude line were made for the old one. If they match, ask the user, naming that file and saying it may sit inside a git repo. On yes, re-run with the `--through-symlink=<resolved path>` line the message ends with, passed as one quoted argument, so the approval holds only for that file; never bare `--through-symlink`. On no, skip that file.
   - `3` on a write with `--through-symlink`, saying the file now resolves elsewhere or is no longer a link (it was moved, removed or replaced after the user approved): nothing was written. Go back to item 2 (**Ask**) of this step for that file, for the same reason.
   - `5`: devkit left the file for the user to edit by hand and wrote nothing. Either it cannot be sure of the section, or it will not replace the file. It cannot be sure when the markers are malformed, when another line mentions them, or when a marker or the end of the file may sit inside a code fence or HTML comment, or comes after any other raw HTML. It will not replace a file that has an ACL or more than one hard link. stderr gives the reason, starting with the file it resolves to, and on `apply` stdout holds the block, unless stderr names another section's markers to repair: then stdout is empty, and the user fixes that section first. First compare that file with the target item 2 (**Ask**) judged. If they differ, the file went through a link item 2 did not see: go back to item 2 for it, judging that path as its target, before asking the user to edit anything. If they match, show the user both. When stderr says devkit cannot be sure, ask them to put the block in place of the file's real devkit block, if it has one, or else outside any code fence or HTML comment and above any other raw HTML, and to leave any example of the markers as it is; otherwise, to replace the file's old devkit block with it, or paste it at the end. Do not retry or work around the refusal. Carry on with the other file.
   - `2` or `4`: stop and show the message. An old devkit symlink is migrated per devkit's README.
4. **Verify.** After writing a local file, run the doctor again as in step 5; it must report no problem with that file. A committed file still needs committing: say so, and leave the commit to the user.

Done when every file the user chose reports `created`, `updated` or `unchanged`, was skipped by the user's answer, or was left to the user by exit `5`.
