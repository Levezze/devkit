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
- Format: one entry per line; blank lines and `#` comments (whole-line or trailing) skipped. A bare `<name>` ignores in every environment; `<env>/<name>` (env = `claude`/`codex`/`cursor`/`antigravity`) ignores only there. Entries are matched as exact strings, not validated — a typo is inert, never fatal.
- The list only suppresses gap *reporting*. It never deletes anything and does not affect linking devkit-managed skills into the environments.

## Replicate list

`sync-skills.replicate` at the repo root lists skills that **another tool owns** — installed into the Claude Code user scope (`~/.claude/skills/<name>`) by, e.g., the `cbc` binary — that you want devkit to **fan out** to every other environment without importing or owning them. For each listed name with an installed owner copy, sync symlinks `~/.codex/skills/<name>`, `~/.cursor/skills/<name>`, and `~/.gemini/config/skills/<name>` (Antigravity, including T3 Code) to the owner copy. `--envs` / `DEVKIT_AI_ENVS` narrows this to the selected non-Claude environments.

- devkit does **not** import or manage these skills — the owning tool installs and updates them. Listing a skill here also suppresses the "installed but not in devkit" gap for it (no need to also add it to the ignore list). That suppression covers only the listed spelling, or an entry the filesystem resolves to the same directory (same device and inode): on a case-sensitive volume, listing `foo` does not hide an unrelated `FOO`.
- The file is **gitignored**; entries are per-user. Only `sync-skills.replicate.example` is committed (copy it to start).
- Format: one bare skill name per line; blank lines and `#` comments (whole-line or trailing) skipped. An entry that is not a single name (contains `/` or `\`, or starts with `.`) is reported as an error and never touches the filesystem. Duplicates are collapsed.
- If the owner copy isn't installed, the entry is **inert** — nothing happens. An empty or absent list is a complete no-op, so devkit has zero dependency on the owning tool.
- A `sync-skills.replicate` that exists but can't be read (a directory, a dangling symlink, no permission) stops the whole run with exit 2 before anything changes, because the list is what protects owner directories from `--force-import`.
- A **real** (non-symlink) directory already at a target path is reported as a big gap, never clobbered. The exception is the owner directory itself: when an environment's skills dir (or a parent) is a symlink to `~/.claude/skills`, the target path *is* the owner copy, so it counts as current and nothing is linked.
- The owner copy must be a **real directory** (not a symlink) whose `SKILL.md` is a **regular file** (not a symlink). Anything else is reported as a big gap and skipped, never repaired, so a replicate link can never close a symlink cycle.
- A stale target symlink is replaced atomically: if the new link can't be created, the old one stays.
- A name that is also a devkit skill (present in `devkit/skills`, or passed to `--force-import` in the same run) is an **ownership conflict**: reported as a big gap, not force-imported, and linked in no environment by either pass until the user removes it from one side. For ownership conflicts, names are compared by **filesystem identity** with a case-insensitive fallback: two names that resolve to the same directory entry (on a default macOS volume `foo`/`FOO`, and also `straße`/`STRASSE`) are the same skill, and so are two names that differ only by case on any volume. Conflicts err toward reporting, so on a case-sensitive volume `foo` and `FOO` still conflict. Gap suppression (above) is deliberately narrower and never case-folds. Two list entries naming the same skill keep the first and report the other as an error. `sync-skills.ignore` entries, by contrast, stay exact strings.
- **Caveat:** replicated skills get the symlink only — no generated Codex `agents/openai.yaml`. Codex still loads the skill; it just lacks the generated `interface:` metadata that devkit-owned skills carry.

### Upgrading from the formerly bundled `cbc` skill

Older devkit versions shipped `skills/cbc` and linked it into every environment. That directory is gone, so those links now dangle. `cbc` is the only skill devkit ever bundled under that prefix; the `cbc-*` skills always came from the `cbc` binary. Sync reports the stale Claude link as `owner copy … is a symlink` when `cbc` is listed for replication, and as `installed skill is not present in devkit/skills` when it is not. Get the user's approval before removing anything.

Run this from any worktree of the devkit checkout that created the links. The installer links to the worktree it ran from, so a link counts as devkit's only when all of these hold:

- it is a **dangling** symlink;
- its target has no newline and is exactly `<w>/skills/cbc`;
- `<w>` equals, as a whole string, a `worktree` path that `git worktree list --porcelain -z` reports;
- the directory `<w>` exists and can be entered.

Every other `cbc` link is left alone, such as one into another checkout, into a worktree that has since been removed, or onto an unmounted volume. If git cannot list the worktrees, the block warns and treats nothing as devkit's. That covers running outside a checkout, a git too old for `-z`, and a registered path that contains a newline.

The block parses git's output portably in POSIX sh, bash and zsh. With `-z`, every field of `git worktree list` ends in NUL, so a newline in that output can only come from inside a path. Once the block has refused any output with one, it turns each NUL into a newline, which gives exactly one path per line, and matches the target against those lines as whole strings. A link target with a newline anywhere in it is rejected through `find -lname` before `readlink` runs. Command substitution would strip a trailing newline from the `readlink` output, and BSD and GNU `readlink` print that newline differently. Set `action` and run the whole block in one shell:

```bash
action=list   # list | keep | drop
nl='
'
worktrees=""
if git worktree list --porcelain -z >/dev/null 2>&1 \
  && [ "$(git worktree list --porcelain -z | tr -cd '\n' | wc -c | tr -d ' ')" = 0 ]; then
  worktrees="$(git worktree list --porcelain -z | tr '\0' '\n' | sed -n 's/^worktree //p')"
fi
[ -n "$worktrees" ] || echo "no usable git worktree list here; nothing is treated as devkit's" >&2
for p in ~/.claude/skills/cbc ~/.codex/skills/cbc ~/.cursor/skills/cbc ~/.gemini/config/skills/cbc; do
  [ -n "$worktrees" ] && [ -L "$p" ] && [ ! -e "$p" ] || continue
  [ -z "$(find "$p" -prune -lname "*$nl*")" ] || continue
  t="$(readlink "$p")"
  case "$t" in *"$nl"*) continue ;; /*/skills/cbc) ;; *) continue ;; esac
  wt="${t%/skills/cbc}"
  case "$nl$worktrees$nl" in *"$nl$wt$nl"*) ;; *) continue ;; esac
  [ -d "$wt" ] && [ -x "$wt" ] || continue
  case "$action" in
    list) echo "devkit link: $p" ;;
    keep) if [ "$p" = "$HOME/.claude/skills/cbc" ]; then rm -- "$p" && echo "removed $p"; fi ;;
    drop) rm -- "$p" && echo "removed $p" ;;
  esac
done
```

1. **`action=list`** shows the verified devkit links. Nothing is removed. If sync still reports a stale `cbc` link that this does not list, show it to the user rather than deleting it.
2. **To keep cbc:** run with `action=keep`. It removes only the verified Claude link (`rm` without `-r` deletes the link, not a target). Then run `cbc install-skill`, which installs the owner copies as real directories under `~/.claude/skills`. It skips a devkit symlink unless given `--force`, which is why the link goes first. Confirm with `[ -d ~/.claude/skills/cbc ] && [ ! -L ~/.claude/skills/cbc ]`. Add `cbc` and any `cbc-*` skills you want elsewhere to `sync-skills.replicate`, run `node scripts/sync-skills.js`, and review the dry run before `--apply`. The verified links in the other environments are stale symlinks, and sync repoints them at the owner copy.
3. **To drop cbc:** run with `action=drop`, which removes every verified link, and leave `cbc` out of `sync-skills.replicate`. Nothing else devkit installed refers to it.

## Policy

- Small fixes are missing skill symlinks, stale symlink targets, and generated `agents/openai.yaml` drift.
- Big gaps are installed skills that do not exist in `devkit/skills`, non-symlink skill directories/files in any target environment, or invalid skill frontmatter.
- `--force-import=<skill>` turns one named external installed skill into an explicit user decision: copy it into `devkit/skills`, generate Codex metadata from its frontmatter, and replace the original installed directory with the managed symlink. A folder that is a git clone, or that holds a link leading out of it, is reported instead and stays as it is.
- Codex metadata is generated from each `SKILL.md` frontmatter description. Improve that description when the generated summary needs better wording.
- Running `node scripts/sync-skills.js` without `--apply` is a dry run and must not write files.
