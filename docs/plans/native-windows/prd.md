# Native Windows support — PRD

Updated: 2026-12-29
Up: [README](README.md)

## §1.1 Problem and why now
*updated 2026-12-29*

devkit supports macOS, Linux and WSL2. A native Windows machine is now one of the user's two main development machines, and there devkit fails at the first step. What installs would still break: committing and delegated builds always fail in Git Bash.

## §1.2 Who
*updated 2026-12-29*

The developer who works on both a Mac and a Windows PC, and the agents they run: Claude Code, Codex and Antigravity. The user decides on scope and on "done".

## §1.3 User stories
*updated 2026-12-29*

- **US-1** As the developer on a Windows PC, when I clone devkit and run its installer from PowerShell, I want it to work without administrator rights, Developer Mode, WSL or a `HOME` I set myself, so that setting up is one step.
- **US-2** As the developer, when I run the installer again, I want nothing changed that is already right, and an interrupted run to repair itself, so that running it is always safe.
- **US-3** As the developer, when I uninstall or replace a link, I want the checkout behind it untouched, so that I never lose work to a clean-up.
- **US-4** As the developer, when a skill's shell step runs, I want it to use Git Bash and never my WSL distribution, so that the two environments stay apart.
- **US-5** As the developer, when something is missing, I want `devkit doctor` to name it and its fix, so that I don't debug my setup.
- **US-6** As the developer, when devkit says a file is private, I want that to have been checked, so that I can trust it with a key.
- **US-7** As an implementing agent on Windows, when a skill gives me a command, I want the same text to work as on macOS, so that I need no Windows version of the skill.
- **US-8** As a review agent in a sandbox, when I am asked to read a change, I want to be able to read it, so that my review rests on the code.
- **US-9** As the developer on macOS or Linux, when Windows support lands, I want nothing I use to change, so that I can merge it without worry.
- **US-10** As the developer with a new Windows PC, when I start from nothing, I want one script to install what devkit needs, so that I don't collect tools by hand.

## §1.4 Outcome
*updated 2026-12-29*

1. A default clone installs from PowerShell on an ordinary account, also with spaces in the path and with the repository and home on different drives (US-1).
2. A second install changes nothing. One stopped between any two steps is completed by the next (US-2).
3. No devkit install, upgrade, uninstall or clean-up path changes a file behind a junction (US-3).
4. No devkit command starts WSL (US-4).
5. `devkit doctor` names each missing prerequisite and broken link, with the fix (US-5).
6. No message claims a protection that was not checked, and a file's own permissions survive a replacement or the replacement is refused (US-6).
7. The same skill command gives the same output and exit code from PowerShell and Git Bash (US-7).
8. Clean-up never reports a worktree as removed while its folder is still there (US-3).
9. The macOS, Linux and WSL2 test runs stay green (US-9).

## §1.5 Scope
*updated 2026-12-29*

**In:** the installer, the skills' scripts, the three runtime commands, Claude Code, Codex and Antigravity on native Windows, and CI on three systems.
**Out:** the shell theme and zsh setup on Windows, any change to WSL, and the settings in D-7.

## §1.6 Solution
*updated 2026-12-29*

The same installer and skills on every system, with a thin Windows layer under them:

```mermaid
flowchart TD
  skills["skills, agents, instructions"] --> core["Node installer and commands"]
  skills --> scripts["shell scripts"]
  core --> unix["symlinks and file modes on macOS, Linux, WSL2"]
  core --> win["junctions, launchers and ACL checks on Windows"]
  scripts --> sh["sh or bash on macOS, Linux, WSL2"]
  scripts --> gb["Git Bash by full path on Windows"]
```

Only the lowest row differs between systems.

## §1.7 Implementation decisions
*updated 2026-12-29*

- **Folders.** Skills, `~/.config/devkit/share` and `~/.claude/agents/devkit` are junctions. Linking all of `share` keeps `workflow-setup.md` at its path without a file link. Unix keeps its per-file agent links.
- **Replacing a link.** Windows refuses to rename one junction over another, so the old one is moved aside first. A run stopped between the two steps leaves the old link in the staging folder, and the next run puts it back before anything else.
- **Open files.** Windows also refuses to replace a file another program has open. The write is retried for a short time, then given up with the original intact.
- **Commands.** Skills call `~/.config/devkit/bin/<command>`. With an extensionless file there, PowerShell prints nothing and reports success. A `.cmd` beside a Git Bash `.lnk` link works in both shells with the skill text unchanged. The `.lnk` works only while it is read-only, so `doctor` checks it and every install repairs it, which also covers a restore that dropped the flag. Only fixed words and ids go through the `.cmd`: it would run what follows an `&`.
- **Shell blocks.** D-8. The launcher is started with `node`, so no `.cmd` quoting is involved.
- **Private files.** devkit's own files get their permissions before any content is written. The user's files keep theirs, or are not replaced.
- **Install record.** The files that are copied today, their backups, the choices made for this machine, and the checkout's path. A junction's target and a launcher's marker already say what else is devkit's.
- **Temporary folders.** Git Bash's `/tmp` is another folder to native programs. On Windows the run folder gets a private place both can read; on macOS and Linux it stays under `/tmp`, which `code-reviewer` enforces.

## §1.8 Constraints
*updated 2026-12-29*

- The repository is public: no machine or user names, home paths or drive layout in it.
- Git for Windows and Node are required. Nothing needs administrator rights.
- No security guarantee is weakened to make Windows work.

## §1.9 Heart
*updated 2026-12-29*

Links, private files and deletion. A mistake there loses the user's work or exposes a key.

## §1.10 Testing decisions
*updated 2026-12-29*

- Link tests keep their assertions: a junction reads back as a link to the same target.
- GitHub's Windows runners have administrator rights and Developer Mode, so they would hide the symlink failure. One Windows job runs with symlinks refused.
- No test is loosened, skipped or deleted without the user's agreement, test by test.
- Install tests always use a temporary home folder.
- The time limit in `share/shell/git.sh` never returned under Windows' `dash` when called inside `$(… | while …)`. S2 finds the cause; running the tests with another shell would only hide it.

## §1.11 Risks and unknowns
*updated 2026-12-29*

- **Sandboxes.** Git Bash can't start inside Codex's `mxc` sandbox or Antigravity's. Node and git work there. See Q-1.
- **Links from the shell.** `rm -rf link/`, with the slash, empties the folder behind a junction. The docs say how to remove a devkit link, with uninstall as the way to do it.
- **Flaky file locks.** In a parallel test run on Windows, git was once refused a write to its own new repository, and the test passed on the next runs. The list of known failures (D-5) has to tell that apart from a real one.
- **Worktrees.** `git worktree remove` succeeds but leaves the folder behind when a junction is in it.

## §1.12 Further notes
*updated 2026-12-29*

- **Junction:** a Windows folder link that needs no special rights. It can cross drives and can't point at a file.
- **An older Windows checkout** keeps its CRLF files after S1. To refresh it without losing work: `git stash push -u`, `git pull --ff-only`, check that `git status` is clean, `git rm -rq --cached . && git reset -q --hard`, then `git stash pop --index`. Skip the two stash steps when there is nothing to keep.
