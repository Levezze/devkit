# S1 foundations — design

Updated: 2026-12-29
Up: [`slice.md`](slice.md) · [`../../prd.md`](../../prd.md)
Tier: standard
walkthrough: none

## §3.1.1 Approach
*updated 2026-12-29*

Six independent fixes, each behind a test that runs on every system, so macOS and Linux guard them before any Windows CI exists. All the tests are in [`test/windows-basics.test.mjs`](../../../../../test/windows-basics.test.mjs).

## §3.1.9 Units
*updated 2026-12-29*

| Unit | Change | Test |
|---|---|---|
| U1.1 | [`.gitattributes`](../../../../../.gitattributes): text files are LF in every checkout | a checkout with `core.autocrlf=true` gets LF files |
| U1.2 | `parseFrontmatter` in [`src/skill-sync.js`](../../../../../src/skill-sync.js) reads CRLF as LF | the same skill in both gives the same metadata |
| U1.3 | `homeDir` in [`src/managed-section.js`](../../../../../src/managed-section.js): `HOME`, else the system's home folder, used by the installer, skill sync and `devkit-section`; `devkit-config` and `devkit-requests` carry the same line themselves, so that each stays a single file | no `HOME` gives the system's folder, and a set one wins, in the library and in each command |
| U1.4 | the scratch file `nul` in [`commit.sh`](../../../../../skills/git-commit/scripts/commit.sh) is now `paths0` | no tracked file or script path uses a reserved name |
| U1.5 | [`reserve.sh`](../../../../../skills/implement/scripts/delegate/reserve.sh) makes its folder under `umask 077` instead of with `mkdir -m`, which in Git Bash makes the folder and then fails | the folder is made once, with mode 700 on Unix |
| U1.6 | `tighten` in [`src/installer.js`](../../../../../src/installer.js) reads the mode back, and says so when the change did not take | with a `chmod` that does nothing, no privacy is claimed, and a typed key is saved on Windows only |

## §3.1.10 Limits
*updated 2026-12-29*

- **U1.6** On Unix a key is no longer saved to a file whose mode could not be changed. On Windows it still is, as before, now with a warning: S3 brings the permission check that can replace the warning.
- **U1.6** Only a file that is already there is checked. One the installer has just written is not, so the warning comes on the next run. S3 checks after writing.
- **U1.5** The folder is still under `/tmp`, which on Windows native programs read as another place. S6 moves it.
