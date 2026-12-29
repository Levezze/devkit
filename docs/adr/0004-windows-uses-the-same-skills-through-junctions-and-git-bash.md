# ADR 0004 — Windows uses the same skills, through junctions and Git Bash

- Status: Accepted
- Date: 2026-12-29
- Applies to: the installer in `src/`, the skills' shell scripts, and everything devkit installs on native Windows

Native Windows runs the same Node installer, Markdown skills and shell scripts as macOS and Linux. Two things differ, and both have an easier-looking alternative.

**Folders are linked with NTFS junctions, and nothing new is copied.** Windows refuses symlinks without administrator rights or Developer Mode, while a junction needs neither and works across drives. Copies would need no link at all, but they go stale at the next `git pull`. Symlinks where Developer Mode is on would give two behaviours to support, so junctions are used everywhere on Windows. The cost: a junction can only point at a folder, a rename can't replace one, and deleting *through* one (`rm -rf link/`, with the slash) empties the checkout behind it.

**Shell scripts run under Git Bash, found by its full path.** Porting them to Node would remove the dependency, at the price of rewriting about 1,700 lines of tested shell and keeping two versions in step during the move. Git for Windows is therefore a requirement. It is never started by the bare name `bash`: outside Git Bash that name is Windows' WSL launcher, and putting Git's folder on the user's `PATH` doesn't change it, because Windows searches the system folders first. A devkit command must never start WSL.

A script that can't work at the Windows boundary may still move to Node on its own merits.
