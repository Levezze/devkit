# Devkit

[![MIT License](https://img.shields.io/badge/license-MIT-green.svg)](#license)
[![AI tools](https://img.shields.io/badge/AI-Claude%20Code%20%7C%20Codex%20%7C%20Cursor%20%7C%20Antigravity-blue)](#ai-coding-config)
[![Platforms](https://img.shields.io/badge/platform-macOS%20%7C%20Linux%20%7C%20WSL2-lightgrey)](#platform-support)

Devkit is a portable setup kit for a modern development machine and a shared AI coding workflow. It bootstraps common CLI tooling, then installs the same reusable instructions, skills, and subagents across Claude Code, Codex, Cursor, and Antigravity (which T3 Code also reads per provider).

It is designed around one simple idea: keep your AI coding habits in source control, then symlink them into each tool instead of copying slightly different versions around your machine. Instruction files are the exception: they are yours, so devkit adds a marked section to them and never replaces them.

```mermaid
flowchart LR
  repo["devkit repo"]
  skills["skills/*"]
  agents["claude/agents/*"]
  instructions["claude/devkit-workflow.md"]

  repo --> skills
  repo --> agents
  repo --> instructions

  skills --> claudeSkills["~/.claude/skills"]
  skills --> codexSkills["~/.codex/skills"]
  skills --> cursorSkills["~/.cursor/skills"]
  skills --> agySkills["~/.gemini/config/skills"]

  agents --> claudeAgents["~/.claude/agents"]
  agents --> cursorAgents["~/.cursor/agents"]

  instructions -. section .-> claudeMd["~/.claude/CLAUDE.md"]
  instructions -. section .-> codexMd["~/.codex/AGENTS.md"]
  instructions -. section .-> cursorMd["~/.cursor/AGENTS.md"]
  instructions -. section .-> agyMd["~/.gemini/AGENTS.md"]
```

This repository is not affiliated with Anthropic, OpenAI, Cursor, Anysphere, or Google. It is a personal toolkit that may be useful as a starting point for your own setup.

## What It Does

Devkit has two layers:

| Layer | Script | Purpose |
|-------|--------|---------|
| Machine bootstrap | `./bootstrap.sh` or `./setup.sh` | Installs Homebrew, shell tooling, Git, Node, Python, Docker, CLI utilities, and selected AI coding tools |
| AI coding config | `node install.js` | Symlinks skills and subagents, and adds the devkit workflow section to the instruction files, for Claude Code, Codex, Cursor, and/or Antigravity |

During setup, Devkit asks:

- Whether you only want AI coding related tools and config
- Which AI coding environments to install or configure: Claude Code, Codex, Cursor, Antigravity
- Which config package mode to use: minimal, full, categories, or manual

Model selection is intentionally excluded. Choose models inside each tool on each machine.

## Quick Start

### Complete Setup

Use this on a new machine or a machine you want Devkit to manage end to end.

```bash
git clone https://github.com/Levezze/devkit.git ~/devkit
cd ~/devkit
./setup.sh
```

### Bootstrap Only

Use this when you want machine tooling plus the option to install AI coding config.

```bash
./bootstrap.sh
```

### AI Coding Config Only

Use this when Node is already installed and you only want the Claude Code, Codex, Cursor, and/or Antigravity configuration.

```bash
npm install
node install.js
```

Without a terminal on stdin (CI, a piped run, an agent shell), `node install.js` writes nothing: it prints what it would install and exits 0. To install unattended, pass `--yes` (or `-y`), or set `DEVKIT_YES=1`. Every prompt then takes its default and prints one line saying so: minimal mode, all environments, existing files kept (copied or linked), API keys skipped, and a symlinked instruction file skipped. Minimal mode leaves instruction files alone, since the workflow section comes with the Skills package. `DEVKIT_MODE=full` picks Full mode instead, which adds the section to each instruction file and keeps every other byte (see [Instruction Files](#instruction-files)). `DEVKIT_AI_ENVS` picks the environments (a name devkit does not know stops the run with exit 2 before anything changes), and `DEVKIT_PERSONAL=1` adds the opt-in personal section. An unattended install exits 1 when any file fails to install.

A skipped API key leaves its `__NAME__` placeholder in the installed file (for example `~/.mcp.json`). Edit that file, or put the key in devkit's `.env` and re-run in a terminal, choosing to overwrite it. Both files can hold a key, so the installer makes them readable only by you (mode 0600), a file you already have and keep included. One that is a link stays as it is: when others can open the file behind it, the run says so, and a key you type is not saved to such a `.env`. The key reaches the server through its `env`, never its command line. A `~/.mcp.json` from an older install still passes `--api-key` in `args`: overwrite it, or move the key to `env` as [`claude/mcp.json`](claude/mcp.json) has it.

## What Gets Installed

### Machine Tools

| Category | Tools |
|----------|-------|
| Shell | Zsh, Oh-My-Zsh, Powerlevel10k |
| Package manager | Homebrew |
| Version control | Git, GitHub CLI |
| JavaScript | Node.js via nvm, pnpm |
| Python | Python 3 |
| Containers | Docker |
| CLI utilities | curl, wget, jq, tree, htop, ripgrep, fd, bat, eza, carapace, atuin |
| AI coding | Claude Code, Codex CLI, Cursor, Antigravity |

Each component checks whether it is already installed and prompts before reinstalling.

### AI Coding Config

| Type | Installed to |
|------|--------------|
| Workflow section in your instruction files (Skills package) | `~/.claude/CLAUDE.md`, `~/.codex/AGENTS.md`, `~/.cursor/AGENTS.md`, `~/.gemini/AGENTS.md` (see [Instruction Files](#instruction-files)) |
| Claude settings | `~/.claude/settings.json`, `~/.mcp.json` (`settings.local.json` is yours; devkit never writes it) |
| Skills | `~/.claude/skills/<name>`, `~/.codex/skills/<name>`, `~/.cursor/skills/<name>`, `~/.gemini/config/skills/<name>` |
| Subagents | `~/.claude/agents/<name>.md`, `~/.cursor/agents/<name>.md` |
| Workflow config resolver | `~/.config/devkit/bin/devkit-config`, plus `~/.config/devkit/share/workflow-setup.md` for the setup skills, `~/.config/devkit/share/planner/` (the planner's shared docs, read by the planners, `/plan:project`, `/plan:status`, `/write-a-prd`, `/prd-to-issues`, `/pseudocode`, `/implement`, `/merge-pr`, `/documentation-pass` and `/discussion-doc`; their document format comes from `/discussion-doc`), `~/.config/devkit/share/review/` (the procedure the four repository reviews share, and the review-policy scripts of `/pr-review` and `/merge-pr`), `~/.config/devkit/share/shell/` (shell functions the skills' scripts share), `~/.config/devkit/bin/devkit-requests` for the [request log](#request-log), and `~/.config/devkit/bin/devkit-section` for `/setup-project` (see [Workflow Config](#workflow-config)) |
| Optional shell config | `~/.zshrc` |

Settings files that need placeholder substitution are copied. Skills and subagents are symlinked back to this repo. Instruction files get a managed section. T3 Code discovers skills per provider from these same directories (`~/.claude/skills`, `~/.codex/skills`, and `~/.gemini/config/skills`) and automatically links `~/.gemini/config/skills` and `~/.gemini/AGENTS.md` into its isolated Antigravity profile.

### Instruction Files

Your `CLAUDE.md` and `AGENTS.md` files are yours. The installer adds the devkit workflow section ([`claude/devkit-workflow.md`](claude/devkit-workflow.md)) to them, and never replaces them. The section is part of the **Skills** package, because it routes to `/implement`, the four `/build:*` skills beside it, `/plan:implementation`, `/plan:feature` and `/plan:project`: Full mode and Categories with Skills write it, Minimal does not. It is written for an environment only when those skills and the resolver are linked from devkit at their destinations once the run's links are done; a Manual pick without them, a kept file of your own in their place, or a failed link skips the section with a line saying so.

| Environment | File |
|-------------|------|
| Claude Code | `~/.claude/CLAUDE.md` (Claude Code's user-level memory file) |
| Codex | `~/.codex/AGENTS.md` |
| Cursor | `~/.cursor/AGENTS.md` |
| Antigravity | `~/.gemini/AGENTS.md` |

The section tells the agent to route every code change through the skills by where it starts: `/build:chore` for one small thing, `/build:fix` for something broken, `/build:refactor` for a better structure, `/build:prototype` for an open question, `/plan:implementation` for one slice, `/plan:feature` for several or a foggy one, `/plan:project` for a whole project. It sits between two markers:

```markdown
<!-- devkit:begin workflow https://github.com/<owner>/devkit -->
## devkit workflow

Source and updates: https://github.com/<owner>/devkit
...
<!-- devkit:end workflow -->
```

- **Added, never overwritten.** When the markers are absent, the section is appended at the end of the file, after one line break. When they are present, only the lines from the begin marker to the end marker are replaced. Nothing else in the file changes, and a second install with nothing new is a no-op. The section takes the file's line endings (CRLF stays CRLF); after a file that ends in a lone CR, the line break added is CRLF, so uninstall can give that CR back. A byte order mark at the start of the file stays where it is. A changed file is replaced whole, through a temp file beside it that only you can read until it takes the file's permissions, owner and group. A read-only file (no write permission for its owner, even when the installer runs as root), one that is not valid UTF-8, one whose group cannot be kept, one with an extended ACL, which a replacement would drop, and one with more than one hard link, whose other names a replacement would leave on the old text, are left alone and reported; for an ACL or a hard link the installer prints the block to paste by hand, and on uninstall names the marked lines to delete. A section in doubt (below) gets the block too, with what to do when devkit cannot tell its block from an example.
- **Created only when missing**, with its parent directory.
- **Matched on `devkit:begin <id>`.** A marker is a line holding only the comment, starting at the first column as devkit writes it. Only the begin marker takes a URL. The URL after the id is ignored, so an install from another checkout or fork replaces the section in place and never adds a second one.
- **Written only when there is no doubt.** Every section headed for a file, under every name linked to it, is worked out before any is written, and again after a symlink prompt. A file in doubt for one of them gets none: it is left byte-identical and named, with the section whose markers need repair, the reason and what to do by hand. The other files still install. When devkit cannot tell an installed block from an example of one, it says to put the printed block in place of the real installed block, if there is one, or else outside any code fence or HTML comment and above any other raw HTML, to remove a section only if devkit installed it, and to leave any example as it is. A file is in doubt when:
  - the id has anything but no markers at all, or one clean begin line followed by one clean end line;
  - any other line mentions them, such as an indented, quoted or edited copy, or one with other text beside it;
  - a marker line, or the end of the file for an append, might sit inside a fenced code block or an HTML comment, or comes after any other raw HTML;
  - a marker shares its line with other text behind a lone carriage return.

  The fence and comment check does not parse Markdown in full. It errs toward doubt. A fence or comment indented two or three spaces, which may belong to a list item, counts as possibly open, and so does a fence closed by a line with a tab after it, which CommonMark closes only from 0.31 on. Comments are the only HTML followed: Markdown readers end the other HTML blocks in different places, so any line that starts like raw HTML (`<div>`, `</p>`, `<?x`, `<!DOCTYPE`, in a list or a quote too) puts every marker after it in doubt. A section above the first such line is still updated and removed. A file that shows the markers as an example in a code block is refused, not guessed at. Code fences that open and close at the first column, as in devkit's own sections, raise no doubt.
- **The URL** names where the section came from: the `repository` field of devkit's `package.json` when it has one, else the installing checkout's `origin` remote, turned into an `https://` web address with any user or token stripped. A fork's install points at the fork. A local path is never written; with no usable URL, the marker and the section carry none.
- **Malformed markers** (two begins, a begin with no end, an end with no begin) in any section are a doubt like the others: they stop every write to that file, for every section, on install and uninstall, with an error that names them. Fix them by hand and re-run; the other files still install.
- **A section whose own text mentions its markers** is a fault in devkit's source, not in your file: that section is reported and written nowhere, and the other sections and files still install.
- **A symlinked file** (for example `~/.codex/AGENTS.md` linked into a dotfiles repo), or one inside a symlinked directory below your home (for example `~/.codex` itself linked there), is written through, or created there, only on a yes. A link at or above your home, such as macOS `/var` → `/private/var`, does not count. The prompt names the file the link resolves to and warns that it may sit inside a git repo. An install asks once per file, naming every section it would change there, and writes them in one pass, so an edit made while you are asked can't leave one section in without the other. Uninstall asks per section. With no terminal the file is skipped, and the installer prints its path, the section, and how to add it: re-run in a terminal, or paste the block into that file, replacing its older devkit block when it has one, at the end when it has none. The file is read again after a yes, so an edit made while the prompt was open is kept, and a link moved while it was open is not followed: the file is skipped; an edit that breaks the markers, or one that would have a section written that the prompt did not name, is reported as a conflict, and the file is left as it is.
- **Uninstall** with `node install.js --uninstall-sections` (add `--yes` with no terminal). It removes the devkit sections, and the line break the install added before each (kept when text you wrote after the section would otherwise join the line before it), so a file that existed before is byte-identical to what it was. A file the installer created is left empty, and named. A file it cannot read or look up (no permission, a link loop), that is not a regular file, or with malformed markers or a section in doubt is named once and makes the run exit 1. For a section devkit is sure of, it names the lines to delete by hand; for one in doubt, it says to delete the block only if devkit installed it, and to leave any example of the markers as it is; the others are still processed. `DEVKIT_AI_ENVS` limits it to those environments, and a value naming an environment devkit does not know, or an empty one, stops it with exit 2 before anything changes. Skills, agents and settings are not touched.

`~/CLAUDE.md` is no longer a target: Claude Code reads it only for sessions started somewhere under your home directory, while `~/.claude/CLAUDE.md` applies to every session. `~/.cursor/CLAUDE.md` is dropped too: it carried the same file as `~/.cursor/AGENTS.md`, so where Cursor reads both, the text was loaded twice. Whether Cursor reads either file globally (rather than only from a project root) is unverified; `AGENTS.md` is kept because every other environment here reads it.

#### Personal instructions (opt-in)

[`claude/CLAUDE.md`](claude/CLAUDE.md) holds the maintainer's personal working style. It is off by default: no mode installs it. Pick **Personal Instructions (opt-in)** in Categories or Manual mode, or set `DEVKIT_PERSONAL=1`. It is added the same way, as its own section between `devkit:begin personal` and `devkit:end personal` markers, next to the workflow section, never as a symlink.

#### Migrating from the instruction symlinks

Older installs symlinked the whole of `claude/CLAUDE.md` over `~/CLAUDE.md`, `~/.codex/AGENTS.md`, `~/.cursor/AGENTS.md`, `~/.cursor/CLAUDE.md` and `~/.gemini/AGENTS.md`. The installer recognises a link that resolves to `claude/CLAUDE.md` inside a devkit checkout, leaves it in place, never writes through it (that would edit devkit's own file), and reports it. A link to some other `claude/CLAUDE.md` is yours, and gets the symlink prompt above. To migrate:

1. Decide whether you want the personal instructions. If you do, opt in as above.
2. Remove the old links. Set `DEVKIT` to your devkit checkout; the loop removes only a link that resolves to that checkout's `claude/CLAUDE.md`, so nothing of yours is lost:

   ```bash
   DEVKIT=~/devkit
   if want="$(realpath "$DEVKIT/claude/CLAUDE.md")" && [ -n "$want" ]; then
     for f in ~/CLAUDE.md ~/.codex/AGENTS.md ~/.cursor/AGENTS.md ~/.cursor/CLAUDE.md ~/.gemini/AGENTS.md; do
       [ -L "$f" ] && got="$(realpath "$f")" && [ "$got" = "$want" ] && rm "$f"
     done
   else
     echo "Cannot resolve $DEVKIT/claude/CLAUDE.md, so nothing was removed." >&2
   fi
   ```

   A link is removed only when both it and the checkout's file resolve, to the same path.

3. Re-run `node install.js` in Full mode, or Categories with Skills. Each file is created with the workflow section, plus the personal section if you opted in.

Skills can opt into a Devkit model-tier hint:

```yaml
x-devkit-model-tier: highest
```

For generated Codex metadata, Devkit appends a highest-tier instruction to the skill prompt. For tools that load `SKILL.md` directly, put the same expectation in the skill body. Provider-native enforcement differs by tool, so this field is a portable policy hint rather than a universal hard guarantee.

When `/sync-skills` touches model-tier behavior, it must first check current official provider documentation. It should never infer the strongest Claude, OpenAI/Codex, or Cursor model from stale model knowledge, and it should stop rather than downgrade or hard-code a model it cannot verify.

For Claude Code, high-tier skills can also use native skill frontmatter:

```yaml
model: best
effort: xhigh
```

As of the current Claude Code docs, `best` resolves to the most capable available model and is currently equivalent to `opus`; on Anthropic API, `opus` resolves to Opus 4.7 on Claude Code v2.1.111 or later. `xhigh` is the recommended default effort level for Opus 4.7. Use `max` only when you deliberately want unconstrained deeper reasoning for the current session.

## Source Of Truth

The repo layout is intentionally small:

```text
devkit/
  skills/              # Shared SKILL.md files and Codex openai.yaml files
  claude/
    devkit-workflow.md # The workflow section added to your instruction files
    CLAUDE.md          # The maintainer's personal instructions (opt-in section)
    settings.json
    mcp.json
    agents/            # Claude/Cursor subagent definitions
    plugins/
  shell/
  src/                 # Installer implementation
  scripts/smoke.sh     # Filesystem contract smoke test
```

Because skills are symlinked as whole directories, adding `examples.md`, `scripts/`, or other supporting files under `skills/<name>/` makes them immediately available to every selected tool after installation.

If you move the checkout, rerun `node install.js` so the symlinks point at the new path.

## Workflow Config

People keep plans, tasks, published specs and review tools in different places: local markdown, a shared docs repo, GitHub, Notion, Confluence, Jira. The installer adds a small resolver so skills don't have to hardcode one. At the step that needs a setting, a skill runs

```bash
~/.config/devkit/bin/devkit-config publish
```

and follows what it prints, or its built-in default when it prints `# source: default`. The resolver picks one version of each section, first match wins:

1. `<repo>/.devkit/workflow.local.md`: yours, gitignored (a linked worktree also checks the main checkout's copy)
2. `<repo>/.devkit/workflow.md`: the project's, usually committed
3. `~/.config/devkit/workflow.md`: yours, for every project (`$DEVKIT_CONFIG_HOME/workflow.md` or `$XDG_CONFIG_HOME/devkit/workflow.md` when set)
4. the skill's default

Sections are `docs`, `tracking`, `publish`, `links`, `peers`, `review-peers`, `review-rules`, `consult-peers` and `followups`. A section is replaced whole, never merged, so an agent never reads two competing versions. `none` switches a section off. Two layers are skipped unread, because the branch under review could control them: a project file for the machine-only sections, `peers`, `review-peers`, `consult-peers` and `links` (set them in your own file), and any `workflow.local.md` that is not plainly yours: in a submodule, tracked by git (in the index or HEAD, under any case variant), reached through a symlink or a case variant, or not a regular file. Outside git no branch exists to steer anything, so there a local file is skipped only for the machine-only sections. A skipped local file gets a one-line warning, and `--doctor` names the reason. For the same reason `pr-review` reads `docs` and `review-rules` with `--project-ref <base>`, which takes the project file as the PR's base commit has it, fetched from the PR's own repository. The review records a hash of what those two resolved to, with the PR body's `Tier:`, `Slice:`, `Design:`, `Questions file:` and `Part of` lines, the PR's closing issues by URL and a digest of the body of each of those issues that is in the PR's base repository (any other reference is hashed but never read), and `merge-pr` recomputes it against the PR's base in the same call that merges: a review rule, docs location or tier requirement the base gains after the review voids its PASS, and an unrelated commit to the base doesn't. The recheck is best-effort: a change in the seconds between it and the merge still gets through. Branch protection or a ruleset narrows that further with a required check the PR can't modify (an app, a ruleset-required workflow at a pinned ref, or `pull_request_target` that runs none of the PR's code), though a body edit still leaves the old green check in place until its rerun posts pending (`merge-pr` step 6 names the settings). Local-only files start with `<!-- devkit:local — never commit -->`, and `~/.config/devkit/bin/devkit-config --doctor` fails if any marked file is not ignored by git.

Two skills write these files for you, by interview. Each shows the whole file and asks before writing, and re-running one edits the existing file section by section:

- `/setup-devkit` writes your user-level file, above all `peers`: which agent CLIs review your PRs and answer your consults, in what fallback order, and how many review at each tier. Peers that `pr-review`'s `PEERS.md` covers are pointed at it; any other gets its own model, launch line and liveness check.
- `/setup-project`, run inside a repo, writes either the committed `.devkit/workflow.md` or your personal `.devkit/workflow.local.md`. For the personal file it adds the marker line and lists the file in `.git/info/exclude`. It also offers to ignore the plan folder's `*.map.md` context maps, and to add the devkit workflow section to the repo's `CLAUDE.md` / `AGENTS.md`, committed or kept local, with the same markers as the installer.

Both finish by running `~/.config/devkit/bin/devkit-config --doctor`. The installer only reminds you of them at the end; it never runs them. To write a file by hand, start from [`workflow.example.md`](workflow.example.md). Nothing in this repo holds anyone's actual workflow.

**One setting for reviews and consults.** `peers` names the agents that both `/pr-review` and `/consult-peers` use. `review-peers` or `consult-peers` sets one of the two apart. In each file the specific one is looked up first, then `peers`, then the next file:

| In the project's `workflow.local.md` | Reviews there use | Consults there use |
|---|---|---|
| nothing | your general setting | your general setting |
| `peers` | the project's | the project's |
| `consult-peers` only | your general setting | the project's |
| `peers` and `review-peers` | the project's `review-peers` | the project's `peers` |

`pr-review`'s built-in peers are `codex`, then `agy`, then `claude`, each if installed and not the harness running the review: one peer on a standard review, two on deep. To run both on every standard review, put this in `~/.config/devkit/workflow.md`. It points at [`skills/pr-review/PEERS.md`](skills/pr-review/PEERS.md) for the launch lines and liveness checks rather than copying them, so a fix there reaches you:

```markdown
## review-peers

Peers per tier: light 0, standard 2, deep 2.
Peers in fallback order: `codex`, then `agy`. A peer is available when its CLI is on PATH and it is not the harness running this review: skip `codex` under Codex and `agy` under Antigravity.
A dead peer is replaced by the next available peer not yet launched, in this order, and the verdict names the swap. The review fails with a peer shortfall only when the tier's count cannot be met after fallback.
For each peer's launch and resume lines, placeholders, traps and liveness check, follow the `## codex` and `## agy` sections of `pr-review`'s built-in `PEERS.md`.
```

A configured `review-peers` section replaces `PEERS.md` whole, so it has to restate the harness skip and the fallback policy, as above. Add `claude` to the order (skipped under Claude Code) to review with a separate Claude session; leaving it out means it never runs.

`/consult-peers` reads its own machine-only section, `consult-peers`, else `peers`: which agents a consult asks. Without either, every installed one of `claude`, `codex` and `agy` except the host's own. A line `Advisor: on` there also asks the host's own advisor (Claude Code's `advisor` tool) beside the peers, or alone when no peer runs; `/consult-peers --with-advisor` asks it for one consult, and the agent may ask it when it judges it warranted, though never under a `none` section, which only the flag or a skill's step opens. Within a consult it counts as one of the readings, like a peer; `/consult-peers` never turns the harness's advisor off, and never changes how or when the harness uses it outside the consult. A project on another subscription sets `peers` in its personal file.

`pr-review`, `fix-pr-review` and `adversarial-reviewer` read `docs`, `review-peers` and `review-rules`; `/review:pr-security` reads `review-rules` for the project's security principles, and the four repository reviews read `review-rules` and `tracking`; `/consult-peers` reads `consult-peers`. `/merge-pr` reads `followups`: what happens to the minor items a passing review deferred. It reads the section as the merged PR's base commit has it, so a change to `followups` applies from the next merge. With no `followups` section, they are filed as one issue and fixed right after the merge: by a background subagent while the main work moves on, or by the merging session itself on a harness without subagents. The planning skills read `docs`, `tracking` and `publish`: `/plan-feature` and `/plan-implementation` look up where the plan folder lives and which tracker to update, and `/write-a-prd` and `/prd-to-issues` publish only where `publish` says. With no config, nothing leaves the plan folder. `/implement` reads `docs` to find the slice it builds and `tracking` to update its status; `/plan:project` and `/plan:status` read both to find the plans and the board. The plan that introduced these sections is archived in [`docs/plans/_archive/skill-workflow/`](docs/plans/_archive/skill-workflow/README.md). A repo can keep finished plans elsewhere with a line `Archive: <path>` in its `docs` section; the default is `_archive/` beside the plans.

Four kinds of file stay out of git: `.devkit/workflow.local.md`, each plan folder's link library `links.local.md`, context maps (`*.map.md`), the code snapshots the planners write for you to read, and standalone discussion docs, which `/discussion-doc` keeps local unless they become a plan. In a linked worktree the doc lives in that worktree, and `/merge-pr` moves it to the main checkout before the worktree goes. A map's first line is the same local marker and its second stamps the commits it describes (maps cover committed code only), and the planner adds `*.map.md` to `.git/info/exclude` before writing the first one. The planner adds the link library to `.git/info/exclude` the same way. Everything else in a plan folder is meant to be committed.

`links` decides which view links (tracker items, published PRDs and issues) a planner may write into committed plan files. One rule per line, longest prefix wins:

```text
## links
share: https://notion.so/<team-wiki>/
private: https://notion.so/
```

A link no rule matches stays in `links.local.md`, and the planner asks: commit it, keep it local, or add a rule. A rule names a workspace, so it belongs only in your user or local file.

### GitHub tracking mode (optional)

Setting `tracking` to GitHub as project management (an issue per slice on a project board) turns on Matt Pocock's GitHub flow. Two skills from [Matt Pocock's skills collection](https://github.com/mattpocock/skills) belong to it:

- `/triage`, adapted from Matt Pocock's: moves issues and external PRs through triage labels (`needs-triage`, `ready-for-agent`, …) and writes agent-ready briefs. devkit's changes: when it grills a request without a Skill tool, it reads `grilling` and `domain-modeling` from devkit's `skills/` directory, and it updates the glossary in `GLOSSARY.md` (or a legacy `CONTEXT.md`). It expects the label mapping that his `/setup-matt-pocock-skills` writes; with any other `tracking` value you won't need it.
- `wayfinder`, not vendored: Matt Pocock's skill for work too big for one session, which charts it as decision tickets on the tracker. Install it from https://github.com/mattpocock/skills. `/plan-feature`'s XL mode covers the same ground in the local plan folder.

### Request log

While it builds, `/implement` keeps a log of everything you ask for: your words, when you asked and how often, and what became of it. Each request is part of this PR, something that must get done but can be its own PR, or something that can wait. The agent asks you for that split once per slice. The log is a Markdown file in the repository's `.git/devkit/requests/`, so git never commits it and removing a worktree keeps it.

`devkit-requests` compares that file with the record Claude Code or Codex keeps of the chat, and prints every message of yours the log is missing, including the ones you sent while the agent was working and any that never reached it, then the requests still open. The agent runs it at each commit, after a compaction, before the PR opens and before the merge. It only reads. Other tools keep no record it knows, so there the agent goes through the conversation itself. The rules are in [`share/planner/request-log.md`](share/planner/request-log.md).

### PR body checks

`/implement` writes two things into every PR body: a **How this meets your intent** section, one line per user story the slice carries and per decision the change touches, and a `Docs:` line naming the docs it updated or saying there was no impact. `/pr-review` checks both. On a PR `/implement` opened (its body has a `Questions file:` line), a missing intent section, one that skips a story or decision, or one the diff or the plan contradicts, is a finding; a story deferred under `## Not built` may be left out. With no plan, issue or recorded request to check against, the section is reported `unverified`, which doesn't fail the review. On any PR, docs drift is a finding: the diff changes behaviour that the README, `docs/`, a skill's text or `CLAUDE.md` / `AGENTS.md` describes and leaves that text stale. The `Docs:` line covers it only by naming the doc as updated or giving a concrete reason it is out of scope; a bare `Docs: no impact` passes when no doc is stale.

### Review rounds

The first review of a PR is the full audit, and its fixes cover everything worth fixing, small things included. A later review of the same PR is a re-review: it first re-checks what the previous review found, then reads only what changed since, and fails only on a serious issue (a broken story or missed intent, a real bug, security or data loss, red CI, a broken exported contract). Everything else goes under `Minor (deferrable):` and never fails it. A re-review resumes the claude and agy peers that reviewed the previous round, so each checks the fixes against its own findings; codex, whose review mode keeps no session, starts fresh. The ids sit in `.git/devkit/review-sessions/<pr>.json`, one entry per round (a peer shortfall records none), which doubles as the PR's review trail. A re-review that passes merges; `merge-pr` files what is left as one `[DEFERRED] Follow-ups from #<N>` issue, labelled `deferred`, and it is fixed right after the merge: by a background subagent while the session moves on (the `followups` section can change that). After the merge it also removes the worktree and local branch of every merged PR, and leaves anything dirty, locked or unmerged alone, along with a worktree whose PR merged within the hour (never this merge's own, which goes at once), a branch other PRs merge into, the worktree the merging session itself stands in (the next merge from elsewhere removes that one) and any worktree holding devkit's own never-committed files. Discussion docs in a kept worktree are moved to the main checkout, and the worktree goes once every file moved; the merging session's own worktree has its docs moved last. Other ignored files go with a removed worktree. Once a PR is open the agent runs review, fixes, re-review and merge in one go: it comes back to you only for a decision that is yours, such as a blocker question or a merge it has no authority for, or when you asked only for a review. `/afk-merge` stops at five rounds, or sooner when serious findings stop shrinking, and hands you what keeps coming back, the options and a recommendation.

### Security check

Every review also gets a light security check, on docs-only PRs, on fix rounds and with peers switched off too: a separate reader takes a few minutes to look for leaked secrets, exposed data, missing access checks, known malicious packages (looked up by name and version at osv.dev; private packages are left out) and broken security principles. The principles are the ones in your `review-rules` section, where `/plan:security` puts them. Its result is the review's `Security:` line, and `merge-pr` refuses a review where that isn't `pass`.

### Review questions

Every question a review raises is marked a blocker or not. A blocker is a question without whose answer the reviewer can't tell whether the change meets your intent, a user story or an acceptance criterion; it fails the review until you answer it. Everything else (polish, follow-ups, small calls) is listed in the review (the PR comment names it only by id and a neutral summary), doesn't hold the merge, and `merge-pr` asks you about it after the merge. `implement` and `fix-pr-review` record the questions where the plan keeps its open questions: README §0.6 in a planner plan, else `questions.md`.

To let blockers through for an unattended run, use either:

- the line `Questions: do not block merge`, on a line of its own, in the plan's README (or its PRD) or the active slice's design doc, not in other slices or the transcript (ignored on a fork PR, whose author wrote it);
- the argument `/pr-review --no-question-block` or `/afk-merge --no-question-block`.

The reviewer then picks the option it judges best, records it under the question as `assumed:`, and the merge proceeds; `afk-merge` lists those questions first in its report, as decisions it made without you. The plan line is read from the PR's own head, so a same-repository PR can switch its own question blocking off; a fork can't. `/implement --afk` writes that line into the slice's design doc for you; for any other unattended run, add it by hand.

## Included Agents

| Agent | Purpose |
|-------|---------|
| `git-master` | Commits, PRs, and version control workflows without AI watermarks |
| `code-reviewer` | Read-only code quality review |
| `testing-wizard` | Test execution and coverage analysis |
| `documentation-scholar` | Technical documentation writing |
| `api-planner` | API research and integration planning |
| `senior-interviewer` | Mock technical interviews |
| `low-effort-coder` | Low-effort implementer that `/implement` can hand a tight spec to (Claude Code only) |

Agents install for Claude Code and Cursor. In Manual mode, every picked skill brings each agent it dispatches, wherever that agent has a target: `/git-commit` (and so `/fix-pr-review`, `/implement` and `/documentation-pass`) brings `git-master`, which brings `/git-commit` when picked alone, `/pr-review` brings `code-reviewer`, `/implement` brings `low-effort-coder` (Claude Code only), `/documentation-pass` brings `documentation-scholar`, and `/merge-pr` brings three of them through the skills it runs: `documentation-scholar` (through `/documentation-pass`), `code-reviewer` (through `/pr-review`) and `git-master` (through `/git-commit`). Codex and Antigravity have no agent target, so there `/git-commit` commits directly with the same branch and staging checks, and `/pr-review` runs its audit itself.

## Included Skills

| Skill | What it does |
|-------|--------------|
| `/adversarial-reviewer` | Hostile review of a diff, PR, plan or idea against its user stories and decisions |
| `/ask` | Answer questions without writing code |
| `/build:chore` | Do one small thing now, with two questions at most and a follow-up for any shortcut |
| `/build:fix` | Find out why something is broken, wrong or slow, then fix the cause behind a failing test |
| `/build:prototype` | Answer a question with quick, separate experiments, a log and conclusions; nothing is merged |
| `/build:refactor` | Give code a better structure without changing what it does |
| `/build:security` | Carry out one action of the security plan on an account, a key, a person's access or a setting, step by step with you |
| `/consult-peers` | Ask the other agent CLIs (claude, codex, agy) for a second reading; their sessions resume across days; `--with-advisor` asks the host's advisor too, or alone when no peer runs |
| `/discussion-doc` | Write a discussion up as a document you read beside the chat, with stable indexes the agent cites and a first `Start here` section listing what is pending; planning, a consult or an answer longer than a screen or holding questions opens one without being asked (so do `/grilling` and `/pseudocode`). A planner writes its pre-card material there from step 1 and folds it into the plan at approval |
| `/documentation-pass` | Audit and update docs after meaningful codebase change; with `--close <plan>`, the close-out PR that updates a finished plan's docs and moves the plan to `_archive/` (tools that show a skill's own name list it as `review:documentation`) |
| `/domain-modeling` | Build and sharpen a project's glossary and ADRs |
| `/fix-pr-review` | Reconcile external PR reviews with your own review and apply warranted fixes |
| `/git-commit` | Stage and commit changes with conventional commit messages |
| `/grilling` | Stress-test a plan through a structured interview, recording the terms and decisions that land when the project keeps them |
| `/handoff` | Write a handoff document for another team, repo, or agent |
| `/implement` | Build a designed slice, or a small change without a plan, up to an open PR, then go on to `/pr-review`; with `--afk`, hand it to `/afk-merge` (tools that show a skill's own name list it as `build:implement`) |
| `/merge-pr` | Merge a PR to main behind its checks and post-merge gates, remove its worktree and hand deferred review items to a fixer; the merge that completes a plan starts its close-out PR (`/documentation-pass --close`) |
| `/plan:feature` | Plan multi-slice work: living PRD with user stories, Now/Next/Later roadmap, slices (`/plan-feature` works too) |
| `/plan:implementation` | Plan one slice down to the code: context map, code plan, walkthrough, design doc (`/plan-implementation` works too) |
| `/plan:project` | Plan a whole project and keep the plan alive: what it is for, the way from idea to real use, its parts, and which features come first |
| `/plan:security` | Plan how to protect a whole project: what is worth protecting, today's attacks, who has access, what to do first |
| `/plan:status` | Say where things stand: what waits for you, what is stuck, what shipped, what comes next; changes nothing |
| `/pr` | Create a clean pull request description and PR |
| `/pr-review` | Review a PR before it merges, with a security check beside it (tools that show a skill's own name list it as `review:pr`) |
| `/prd-to-issues` | Break a PRD into vertical-slice issues, published where `publish` says |
| `/pseudocode` | Walk a planned change as pseudocode per unit, then ask what it exposes |
| `/review:architecture` | Review a repository's structure: boundaries, coupling, shallow modules; compares better designs |
| `/review:code-quality` | Find what a repository has twice, no longer uses or replaced but kept, and which version stays |
| `/review:concept` | Review an idea or a plan before it is built: is it what you said, is it a good idea, who has done it before |
| `/review:implementation` | Follow a repository's main flows and check they do what they were meant to, failures included |
| `/review:pr-security` | Check one PR for leaked secrets, exposed data, missing access checks and bad packages, in a few minutes; `/pr-review` starts it on every PR |
| `/review:security` | Review a repository for ways data, access or money could leak or be misused |
| `/review:ui` | Open the app and check it as a person would: the stories from start to finish, each screen on phone, tablet and desktop |
| `/setup-devkit` | Interview you and write your machine-wide workflow config |
| `/setup-project` | Interview you and write this repo's workflow config, shared or personal |
| `/sync-skills` | Audit and repair Claude Code, Codex, Cursor, and Antigravity skill synchronization |
| `/tdd` | Build with a red-green-refactor loop |
| `/teach` | Teach you a topic over several sessions, inside this workspace |
| `/to-questionnaire` | Turn a decision you can't answer alone into a questionnaire for someone else |
| `/triage` | Triage issues and external PRs on GitHub (see [GitHub tracking mode](#github-tracking-mode-optional)) |
| `/wait-what` | Ask the agent to re-pitch a message that didn't land |
| `/write-a-prd` | Interview, explore, and write a PRD, published where `publish` says |

`/ask`, `/teach`, `/to-questionnaire`, `/wait-what` and `/triage` run only when you type them; the agent never picks them on its own.

Retired skills stay as stubs that point to their replacement and never load on their own: `/grill-me` and `/grill-with-docs` → `/grilling`, `/improve-codebase-architecture` → `/review:architecture`, `/diagnosing-bugs` → `/build:fix`, `/delegate-build` → `/build:implement`, and `/ddd` and `/e2e-playwright-test` → `/review:ui`.

## Updating

```bash
cd ~/devkit
git pull
./setup.sh          # Full update
# or
node install.js     # AI coding config only
```

Choose "Overwrite all remaining" if you want the installer to refresh every managed file. Instruction files are not part of that prompt: their devkit sections are refreshed in place. The one question they can raise is the symlink prompt, for a file that links elsewhere (see [Instruction Files](#instruction-files)).

`git pull` alone updates skills, since they are symlinks, but a file the installer newly places (such as `~/.config/devkit/share/workflow-setup.md`, which `/setup-devkit` and `/setup-project` read, `~/.config/devkit/bin/devkit-section`, which `/setup-project` runs, or `~/.config/devkit/bin/devkit-requests`, which `/implement`, `/fix-pr-review` and `/merge-pr` run) appears only after `node install.js` with its skills: choose Full, or Categories with Skills selected. In Manual mode, picking either setup skill brings the resolver and that file along, and picking a skill that reads the planner's shared docs brings `share/planner/` without the planner skills. The workflow section in your instruction files is a copy, so a change to it reaches them only when `node install.js` runs again.

A skill devkit removes leaves a link that leads nowhere in each environment it was installed to. `/sync-skills` removes such a link when it points into the checkout it runs from. It leaves any other alone and reports it as "installed skill is not present in devkit/skills"; delete that link yourself, or install the upstream skill in its place.

If you once answered yes to the installer's old "Auto-compact Opus at ~200k" question, delete `"autoCompactWindow": 233000` from `~/.claude/settings.json`: it overrides Claude Code's own per-model default ([ADR 0002](docs/adr/0002-opus-auto-compact-at-200k.md)).

## Testing The Installer

The smoke test runs the installer against a temporary `HOME` and verifies the filesystem contract: symlinked skill directories, Claude and Cursor agents, copied settings, idempotency, and valid skill frontmatter.

```bash
./scripts/smoke.sh
```

Unit and behaviour tests, including the workflow config resolver:

```bash
npm test
```

It runs four test files at a time. On a busy machine, run the same tests on two workers (a flag added after `npm test --` lands behind the file names, where Node ignores it):

```bash
node --test --test-concurrency=2 test/*.test.mjs scripts/test-skill-sync-replicate.mjs
```

## Customizing

### Add A Skill

1. Create `skills/<skill-name>/SKILL.md`.
2. Write a clear first sentence in the frontmatter `description`; that sentence becomes the generated Codex summary.
3. Add `x-devkit-model-tier: highest` only for skills that should request the strongest available model/reasoning tier.
4. Run `/sync-skills` or `node scripts/sync-skills.js --apply`.
5. Run `node install.js` if you need to reinstall the managed symlinks on this machine.

`node install.js` discovers `skills/*/SKILL.md` automatically and regenerates `agents/openai.yaml` from the frontmatter description when needed.

`node scripts/sync-skills.js` without `--apply` is a dry run. Use `--envs=claude,codex,cursor,antigravity` or `DEVKIT_AI_ENVS` to limit link repair to a selected environment subset; a name devkit does not know stops it with exit 2 before anything changes.

If a tool installer puts a new skill directly into Claude, Codex, Cursor, or Antigravity, import it intentionally:

```bash
node scripts/sync-skills.js --apply --force-import=notebooklm
```

If more than one selected environment has that external skill, qualify the source, such as `--force-import=claude/notebooklm`.

### Raise An MCP Server Version

`claude/mcp.json` names an exact version for each server, and `test/mcp-servers.test.mjs` refuses `@latest` or none: npx runs whatever the name points at when an agent starts. The packages a server itself depends on are not pinned by this. To raise one, run `npm view <package> time --json`, take the newest version that is at least a week old, and edit the file. An installed `~/.mcp.json` changes only when you re-run `node install.js` in a terminal and overwrite it.

### Add An Agent

1. Create `claude/agents/<agent-name>.md`.
2. Add Claude and Cursor targets in `src/packages.js`.
3. Run `node install.js`.

### Add A Bootstrap Component

Add a new `install_*` function in `bootstrap.sh`, then call it from `main`.

## MCP Servers

After installation, see `CLAUDE_INSTRUCTIONS.md` for optional MCP setup notes, including context7, exa, puppeteer, and sequential-thinking.

## Platform Support

- macOS, Intel and Apple Silicon
- Linux
- WSL2

Cursor auto-install is currently macOS-only through Homebrew Cask. On Linux or WSL2, install Cursor manually and then run `node install.js`.

## Credits

Some skills were adapted from [Matt Pocock's skills collection](https://github.com/mattpocock/skills) under the MIT license (notice in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)), including:

- `/write-a-prd`
- `/prd-to-issues`
- `/triage` (adapted: reads `grilling` and `domain-modeling` from devkit's `skills/` directory and writes `GLOSSARY.md`)
- `/review:architecture` (from the retired `/improve-codebase-architecture`)
- `/tdd`
- `/grilling` (and the retired `/grill-with-docs`)
- `/domain-modeling`

## License

MIT
