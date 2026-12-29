---
name: sync-skills
description: Synchronize devkit skills across Claude Code, Codex, Cursor, and Antigravity (including T3 Code), repairing small symlink or Codex metadata drift and reporting larger gaps for user decisions.
disable-model-invocation: false
---

# Sync Skills

Run this when the user wants to check or repair skill synchronization across Claude Code, Codex, Cursor, and Antigravity (including T3 Code).

## Model-tier freshness

Before changing, generating, validating, or recommending anything related to `x-devkit-model-tier`, model aliases, or "highest" model behavior, browse the current official provider documentation. Do not rely on model cutoff knowledge.

Check official sources for:

- Claude Code model configuration and current strongest/highest-tier alias or model guidance.
- OpenAI/Codex current frontier coding or professional-work model guidance.
- Cursor current model selection guidance, including whether Auto/Max Mode or named models are the recommended strongest setting.

If browsing is unavailable, stop and tell the user that model-tier sync is blocked because the current strongest models could not be verified. Never downgrade, replace, or hard-code model choices from memory.

## Workflow

1. Perform the model-tier freshness check above if any skill has `x-devkit-model-tier` or if the requested sync touches model policy.
2. From the devkit repo root, run `node scripts/sync-skills.js --apply`. To limit link repair to selected environments, pass `--envs=claude,codex,cursor,antigravity` with the desired subset or set `DEVKIT_AI_ENVS`.
   - To intentionally import an external installed skill into devkit, pass `--force-import=<skill>`, for example `--force-import=notebooklm`.
   - If the same external skill exists in multiple selected sources, qualify it as `--force-import=claude/notebooklm`, `--force-import=codex/notebooklm`, `--force-import=cursor/notebooklm`, or `--force-import=antigravity/notebooklm`.
3. If the script only reports fixed metadata or symlink drift, summarize what changed.
4. If the script reports "Needs user decision", stop and show those gaps to the user. Do not overwrite non-symlink user skill directories or delete skills from any environment without explicit approval.
   - If a gap is a skill the user installed separately and does not want devkit to manage (so it gets flagged on every run), add it to the ignore list rather than re-flagging it. See "Ignore list" below.
5. If files changed, run `./scripts/smoke.sh` before finishing.

## Ignore list

`sync-skills.ignore` at the repo root suppresses the "installed skill is not present in devkit/skills" gap for named skills — for skills installed separately that devkit should not manage and should stop nagging about.

- The file is **gitignored**; entries are per-user and never reach this public repo. Only `sync-skills.ignore.example` is committed (copy it to start).
- Format: one entry per line; blank lines and `#` comments (whole-line or trailing) skipped. A bare `<name>` ignores in every environment; `<env>/<name>` (env = `claude`/`codex`/`cursor`/`antigravity`) ignores only there; `<folder>/<name>` (folder as listed in `sync-skills.claude-dirs`) leaves that name alone in that folder, see "Extra Claude folders" below. Entries are matched as exact strings, not validated — a typo is inert, never fatal.
- The list suppresses gap *reporting*, and a listed name keeps a link whose skill devkit no longer has. It does not affect linking devkit-managed skills into the environments.

## Replicate list

`sync-skills.replicate` at the repo root lists skills that **another tool owns** — installed into the Claude Code user scope (`~/.claude/skills/<name>`) by, e.g., the `cbc` binary — that you want devkit to **fan out** to every other environment without importing or owning them. For each listed name with an installed owner copy, sync symlinks `~/.codex/skills/<name>`, `~/.cursor/skills/<name>`, and `~/.gemini/config/skills/<name>` (Antigravity, including T3 Code) to the owner copy. `--envs` / `DEVKIT_AI_ENVS` narrows this to the selected non-Claude environments.

- devkit does **not** import or manage these skills — the owning tool installs and updates them. Listing a skill here also suppresses the "installed but not in devkit" gap for it (no need to also add it to the ignore list). That suppression covers only the listed spelling, or an entry the filesystem resolves to the same directory (same device and inode): on a case-sensitive volume, listing `foo` does not hide an unrelated `FOO`.
- The file is **gitignored**; entries are per-user. Only `sync-skills.replicate.example` is committed (copy it to start).
- Format: one bare skill name per line; blank lines and `#` comments (whole-line or trailing) skipped. An entry that is not a single name (contains `/` or `\`, or starts with `.`) is reported as an error and never touches the filesystem. Duplicates are collapsed.
- If the owner copy isn't installed, the entry is **inert**: nothing is linked, and only a dead link into this checkout goes, as for any name. An empty or absent list is a complete no-op, so devkit has zero dependency on the owning tool.
- A `sync-skills.replicate` that exists but can't be read (a directory, a dangling symlink, no permission) stops the whole run with exit 2 before anything changes, because the list is what protects owner directories from `--force-import`.
- A **real** (non-symlink) directory already at a target path is reported as a big gap, never clobbered. The exception is the owner directory itself: when an environment's skills dir (or a parent) is a symlink to `~/.claude/skills`, the target path *is* the owner copy, so it counts as current and nothing is linked.
- The owner copy must be a **real directory** (not a symlink) whose `SKILL.md` is a **regular file** (not a symlink). Anything else is reported as a big gap and skipped, never repaired, so a replicate link can never close a symlink cycle.
- A stale target symlink is replaced atomically: if the new link can't be created, the old one stays.
- A name that is also a devkit skill (present in `devkit/skills`, or passed to `--force-import` in the same run) is an **ownership conflict**: reported as a big gap, not force-imported, and linked in no environment by either pass until the user removes it from one side. For ownership conflicts, names are compared by **filesystem identity** with a case-insensitive fallback: two names that resolve to the same directory entry (on a default macOS volume `foo`/`FOO`, and also `straße`/`STRASSE`) are the same skill, and so are two names that differ only by case on any volume. Conflicts err toward reporting, so on a case-sensitive volume `foo` and `FOO` still conflict. Gap suppression (above) is deliberately narrower and never case-folds. Two list entries naming the same skill keep the first and report the other as an error. `sync-skills.ignore` entries, by contrast, stay exact strings.
- **Caveat:** replicated skills get the symlink only — no generated Codex `agents/openai.yaml`. Codex still loads the skill; it just lacks the generated `interface:` metadata that devkit-owned skills carry.

## Extra Claude folders

`sync-skills.claude-dirs` at the repo root lists the config folders of other Claude Code accounts on this machine (`CLAUDE_CONFIG_DIR`), such as `~/.claude_work`. Sync links every skill in `~/.claude/skills` into each folder's `skills/`, whoever installed the skill, except `synced`, which holds the skills of the claude.ai account signed in under `~/.claude`.

- The file is **gitignored**, and a folder's name can say whose account it is: never write a real one into this repo, a commit or a PR. Only `sync-skills.claude-dirs.example` is committed (copy it to start).
- Format: one folder per line, as `~/<folder>` or a full path; blank lines and `#` comments skipped. A folder that doesn't exist, can't be read, is this checkout or is itself a `skills` folder, or whose `skills` is a link to somewhere other than `~/.claude/skills`, is an error and nothing is linked there. A list that can't be read stops the run with exit 2 before anything changes. No list, no change.
- Only `skills/` is touched. A dead link to one of our skills is repointed or removed. A real folder, or any other link, stays; it is reported when it has the name of a skill that would be linked there. `<folder as listed>/<name>` in `sync-skills.ignore` leaves that name alone there: not linked, removed or reported. A bare name has no effect on these folders.
- `--envs` / `DEVKIT_AI_ENVS` without `claude` skips these folders.

## Policy

- Small fixes are missing skill symlinks, stale symlink targets, links to a skill this checkout no longer has, and generated `agents/openai.yaml` drift.
- Big gaps are installed skills that do not exist in `devkit/skills`, non-symlink skill directories/files in any target environment, or invalid skill frontmatter.
- `--force-import=<skill>` turns one named external installed skill into an explicit user decision: copy it into `devkit/skills`, generate Codex metadata from its frontmatter, and replace the original installed directory with the managed symlink. A folder that is a git clone, or that holds a link the copy would break (out of it, into its `.git`, or to nothing), or two entries whose names are one in this checkout, is reported instead and stays as it is. Metadata the skill already had is kept beside the generated one, as `agents/openai.yaml.original`.
- Codex metadata is generated from each `SKILL.md` frontmatter description. Improve that description when the generated summary needs better wording.
- Running `node scripts/sync-skills.js` without `--apply` is a dry run and must not write files.
