# S1 foundations

Parent PRD: [`../../prd.md`](../../prd.md)

## What to build

The small faults that stop devkit on Windows and whose fixes are safe everywhere: line ends, the home folder, two scripts that always fail, and a message that claims a protection nobody checked. The installer still can't make its links on Windows after this; that is S3.

Design: [`design.md`](design.md)

## Acceptance criteria

- [x] A checkout has LF files whatever `core.autocrlf` says, and a skill with CRLF line ends is still read (US-1).
- [x] With no `HOME`, the installer and skill sync use the home folder the system names; where `HOME` is set, it still wins (US-1).
- [x] No file devkit tracks or a script writes has a name Windows reserves, so `commit.sh` can commit there (US-1).
- [x] A delegated build can reserve its folder in Git Bash, still for its owner only on macOS and Linux (US-1).
- [x] The installer says a key file is private only after checking (US-6).
- [x] Each fix has a test that fails without it, and no existing test changed (US-9).

## Stories addressed

US-1, US-6, US-9

## Tier

standard · AFK

## Blocked by

None.
