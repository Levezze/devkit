# Writing a devkit workflow file

Shared reference for `/setup-devkit` and `/setup-project`. Both write a workflow file the resolver (`~/.config/devkit/bin/devkit-config`) reads; this file is how to write one it reads correctly, and what each section usually says.

## File format

The resolver's parser is strict, and a file that breaks these rules is read wrong without failing:

- A section is a `## <name>` heading. Only nine names exist: `docs`, `tracking`, `publish`, `links`, `peers`, `review-peers`, `review-rules`, `consult-peers`, `followups`. `links`, `peers`, `review-peers` and `consult-peers` are machine-only: the resolver ignores them in the committed project file, so write them only to the user or personal file. Any other `##` heading is ignored with a warning.
- Inside a section, structure with `###` subheads, lists and fenced code. A `##` line outside a code fence ends the section.
- A section is replaced whole, never merged with a lower layer. Write each one complete.
- To switch a section off, write `none` as its whole body. That stops the fall-through to lower layers, and the skills reading it skip that step. An empty body is ignored, so it falls through instead.
- Leave a section out to fall through to the next layer that sets it, in the resolver's order: this checkout's personal file, the main checkout's personal file (from a linked worktree), the committed project file, the user file, then the skill's built-in default. `peers` sets `review-peers` and `consult-peers` together: each file is asked for the one a skill needs first, then for `peers`, before the next file.
- Anything before the first `##` heading is a preamble the resolver ignores. Keep the one that is there.
- A personal, never-committed file has this exact first line, em dash included:

      <!-- devkit:local — never commit -->

- Write each section body as instructions to an agent: name the tool, the place, and what to create there. Use `example.com` / `acme`-style placeholders only when the user has not given the real value.

## Section shapes

Offer the shapes as examples and take the user's own words. Every example below is illustrative.

### docs: where plan folders live

- In the repo: `Plans live in docs/plans/<type>/<slug>/ in the repo that owns the work. Context maps are named *.map.md and are not committed.`
- With an archive elsewhere: add a line `Archive: docs/archive/plans`; a finished plan's close-out moves it to `<path>/<slug>/` instead of `_archive/` beside the plans.
- A shared docs repo: `Plans live in the acme-docs repo (git@example.com:acme/docs.git), under plans/<project>/<slug>/. Clone it beside this repo if it is missing.`
- Google Drive: `Plans live in the Google Drive folder "Acme / Plans / <project>" (https://drive.google.com/drive/folders/<id>). Create one doc per plan, named <slug>.`

### tracking: where work is managed

Tracking is where work items are managed; it is separate from publishing.

- Notion: `Track each plan as a row in the Notion database <database URL>: Name = plan title, Status = Now / Next / Later, Link = the plan folder.`
- Jira: `Create a Jira story in project ACME for each slice; put the plan folder path in the description. Move it to In Progress when implementation starts.`
- Linear: `Create a Linear issue in team ACME for each slice, labelled "planned", linking back to the plan folder.`
- GitHub as project management: `Create a GitHub issue per slice with gh, add it to the project board <board URL>, and close it from the PR that implements it.` This is the full GitHub-issues-as-backlog flow, and only this value turns it on.
- Local: `Track work in <plan folder>/STATUS.md: one line per slice, with its state and PR link.`
- `none`

### publish: where finished PRDs and slice issues go

- GitHub issues: `When planning finishes, create one GitHub issue for the PRD and one per slice with gh. Each links back to its section in the plan folder; the plan folder stays the source.`
- Confluence: `Publish the PRD as a page under the Confluence space ACME, parent page "Specs". Link back to the plan folder.`
- Notion: `Publish the PRD as a page under <parent page URL>, one sub-page per slice.`
- `none`: keep everything in the plan folder.

### links: which view links may be committed

Machine-only: write it to the user or personal file, never the committed one, which the resolver ignores for it. One rule per line, `share: <url prefix>` or `private: <url prefix>`, longest prefix wins, and an equal-length `share:`/`private:` pair resolves to `private:`, e.g. `share: https://docs.example/<team-wiki>/`. A link no rule matches stays in the plan's `links.local.md`, and the planner asks.

### peers: which agent CLIs review PRs and answer consults

One setting for both, in the user file for every project, or in a project's personal file for that project. Start here, and add `review-peers` or `consult-peers` only where the two should differ:

| The user wants | Write |
|---|---|
| the same peers for reviews and consults | `peers` |
| other peers in one project, for both | `peers` in that project's personal file |
| other peers in one project, for one of the two | only `review-peers` or `consult-peers` in that project's personal file; the other keeps the general setting |
| the general setting in a project | nothing in that project |

A project's `peers` wins over the user file's `review-peers` and `consult-peers`. Within one file it is the other way round: they win over `peers`, so remove them from a file that moves to `peers` (`--doctor` warns when both are left). What the section leaves unsaid comes from each skill's own `PEERS.md`, so naming the peers in order is enough:

````markdown
## peers

Peers, in order: `codex`, then `agy`. Never `claude`.
````

It may also set the tier counts, which only reviews use, and `Advisor: on`, which only consults use (both below). Both skills skip the host's own CLI unless the section says to run it anyway. `none` switches the peers off for both.

- **Another model:** `Run codex with <model>.` holds for both.
- **Another account:** say to export the variable first, in the same shell call: `Before every codex launch or resume line, run export CODEX_HOME="$HOME/<that account's folder>" in the same shell call.` Put in front of a line that starts with `cd … &&`, it would reach only the `cd`, and the peer would run on the default account. Write the folder as a full path or `$HOME/…`, never with `~`, which stays a plain character inside the quotes.
- **Something for one of the two** says which, such as `For reviews only:`.
- **A peer the built-in files don't cover** needs a review block (`review-peers` below) and, for consults, a consult block (the `acme-review` example under `consult-peers` below). With only the review block, say that consults skip it.

### review-peers: which external reviewer CLIs review a PR

For reviews alone, when they should differ from `peers`. Without either section, `pr-review` follows its built-in `PEERS.md`, in the `pr-review` skill's folder. **A configured `review-peers` section replaces that whole file**: `pr-review` then follows the section alone, so the section must say everything it needs. Those are the tier counts, the fallback order, the rule that skips the running harness's own CLI, the fallback policy, and, for each peer, its launch line and liveness check.

For peers `PEERS.md` covers (it has a `## <cli>` section for them; `codex`, `agy` and `claude` in the current release), point at those sections instead of copying them, so a fix there reaches this machine. First confirm the installed `pr-review` folder has a `PEERS.md` with that section; an older `pr-review` has none, and then the peer needs a full block. With only covered peers, the section sets just the counts and the order:

````markdown
## review-peers

Peers per tier: light 0, standard 1, deep 2.
Peers in fallback order: `agy`, then `codex`. A peer is available when its CLI is on PATH and it is not the harness running this review: skip `codex` under Codex and `agy` under Antigravity.
A dead peer is replaced by the next available peer not yet launched, in this order, and the verdict names the swap. The review fails with a peer shortfall only when the tier's count cannot be met after fallback.
For each peer's launch and resume lines, placeholders, traps and liveness check, follow the `## agy` and `## codex` sections of `pr-review`'s built-in `PEERS.md`. Only the tier counts and the order above come from this section.
````

The pointer sentence names only the covered peers the user kept. When the section also has its own peer blocks, end the sentence with "Every other peer is defined in its block below." in place of the last sentence.

The user may raise standard to 2. To switch peers off, write `none` as the whole body.

A peer `PEERS.md` does not cover, or a covered peer the user wants with a different model or flags, gets its own `### <cli>` block in the section, after the lines above, with a model, a launch line and a liveness check. The placeholders are `PEERS.md`'s, which `pr-review` fills in before running a line, as `PEERS.md`'s **Placeholders** section says: the line runs after a preamble that loads the checkout and the commits from the review's run directory, so the first three become shell variables, never pasted text. Use these and no others:

| placeholder | `pr-review` fills in |
|---|---|
| `<worktree>` | `$WT`, the absolute path of the checkout under review |
| `<base>` | `$BASE_OID`, the PR's base commit (`baseRefOid`), fetched from the base repository |
| `<head>` | `$HEAD_OID`, the `headRefOid` of the PR, the commit under review |
| `<output-file>` | `<run>/<peer>.md`, in the review's private run directory under `/tmp` |
| `<rubric>` | the run directory's copy of the adversarial-reviewer rubric |
| `<intent>` | the intent-source paths plus `<run>/rules.md`, comma-separated |
| `<files>` | `<run>/head/index`: one line per touched regular file, its copy at `<head>`, a tab, and its path |
| `<snapshot>` | `<run>/<peer>-head`, a directory for a detached checkout of `<head>`, if the line makes one; its liveness check removes it |
| `<session>` | the peer's session id: on a resume line, the id the previous round recorded; on a first-review line, a fresh id the line names, for a CLI that takes one (claude's `--session-id`) |
| `<name>` | `[review]-` and the run directory's basename, for a CLI that titles a session by its prompt's start |

Rules for a launch line:

- Write every placeholder inside double quotes, `"<worktree>"`, `"<base>"`, `"<output-file>"`, or inside the peer's double-quoted prompt (`<rubric>`, `<intent>`, `<files>`), so each expands once, as data. `pr-review` refuses a line with a placeholder anywhere else.
- `cd "<worktree>"` first, then the CLI's read-only review of `<base>...<head>`, redirected with `> "<output-file>" 2>&1`, then `; printf '\ndevkit-exit: %s\n' "$?" >> "<output-file>"`, so the sentinel lands on its own line.
- Hand the peer `<rubric>`, `<intent>` and `<files>` the way that CLI accepts them, usually in its prompt. Tell it to read touched files from the copies in `<files>`: a touched path comes from the PR, so the peer must never open one on disk or put one in a command.
- Ask for evidence the liveness check can read: a first line `Reviewed HEAD: ` followed by the output of `git rev-parse HEAD`, and a last line `Verdict: PASS` or `Verdict: FAIL`, optionally with a ` — <basis>` tail.

A peer whose CLI can resume a session may also get a **resume line**: the launch line's rules, plus the CLI's resume flag with `"<session>"`, and a prompt that says this is a re-review and to apply the paragraph at the top of `<rubric>`. The block then says where the peer's session id comes from (the `<session>` its first-review line named, or a lookup by `<name>`), as `PEERS.md`'s **Review sessions** does. A peer with no resume line starts fresh every round.

Rules for a liveness check:

- It proves the review ran from positive evidence in the output, the way `PEERS.md`'s checks do: a last line `devkit-exit: 0`, a `Reviewed HEAD:` line naming `<head>`, and a `Verdict:` line. For a live run it prints nothing and exits 0; a check that couldn't start also prints nothing, so silence alone never counts.
- It never decides liveness by grepping for an error string: a live review can quote any error message from the diff it read. A dead run often exits 0, so exit 0 alone never counts it.

Example block for a peer `PEERS.md` does not cover (the `acme-review` CLI is illustrative):

````markdown
### acme-review
- Model: `acme-large`
- Launch:
  ```bash
  cd "<worktree>" && acme-review --model acme-large --read-only \
    --prompt "Review this branch against <base> (git diff <base>...<head>). Apply the rubric in <rubric>; intent sources: <intent>; read touched files from the copies listed in <files>. Begin with a line 'Reviewed HEAD: ' then the output of git rev-parse HEAD. End with a line 'Verdict: PASS' or 'Verdict: FAIL'." \
    > "<output-file>" 2>&1; printf '\ndevkit-exit: %s\n' "$?" >> "<output-file>"
  ```
- Live when: `PEERS.md`'s `## agy` check prints nothing and exits 0 for `"<output-file>"`. It checks the same three lines.
````

### consult-peers: which agent CLIs a consult asks

For consults alone, when they should differ from `peers`. Without either section, `consult-peers` follows its built-in `PEERS.md`, in the `consult-peers` skill's folder: every one of `claude`, `codex` and `agy` that is installed, minus the CLI of the harness running the consult. A configured section names the peers; it may also replace a peer's lines, and whatever it leaves unsaid comes from `PEERS.md`. `none` switches the peers off; `/consult-peers --with-advisor` still asks the advisor alone. It never changes who reviews.

````markdown
## consult-peers

Peers: `codex` and `agy`, each when installed. Never `claude`: the host is a Claude session.
For each peer's lines, follow its section of `consult-peers`' built-in `PEERS.md`.
````

A peer `PEERS.md` does not cover needs a block with its own line, here or in `peers`. `consult-peers` runs the line under `deadline.sh`, as `PEERS.md` *Deadline* says, and a consult counts only when its answer, and its session id when it has one, are where the block says. So the block says where. Example (the `acme-review` CLI is illustrative):

````markdown
### acme-review, for consults
- Model: `acme-large`
- First turn:
  ```bash
  { acme-review --model acme-large --read-only --json < "$D/<run>.md" > "$D/<run>.out" 2> "$D/<run>.err"; printf '%s\n' "$?" > "$D/<run>.exit"; }
  ```
- Resume: the same line with `--resume "<id>"` after `--read-only`; `<id>` is the peer's `session` in `sessions.json`.
- Session id: `session_id` in the JSON in `<run>.out`.
- Answer: `answer` in the same JSON.
````

- The prompt is the file `$D/<run>.md`, which `consult-peers` has written. Hand it to the CLI on stdin, or by its path when the CLI reads no stdin; never paste it into the line.
- Keep it one `{ …; }` group with those four file names, whose last command writes the CLI's status to `.exit`.
- Use the CLI's read-only mode. When it has none, say so in the block, and ask for reading only in the prompt.
- For a CLI that keeps no sessions, leave out the resume line and write this in place of the session id: `Session id: none, and a run counts without one. Every consult starts fresh.`

On a Claude-only machine, name `claude` and say to run it anyway, which gets a separate Claude session as the peer: the host's own CLI is skipped from a configured list unless the section says so.

Add a line `Advisor: on` to also ask the host's own advisor (Claude Code's `advisor` tool) at every consult: beside the peers, or alone when no peer runs. Without it, `/consult-peers --with-advisor` asks it for one consult, and the agent may ask it when it judges it warranted, such as when no peer or only one is launched, though never under a `none` section, which only the flag or a skill's step opens. Within a consult the advisor counts as one of the readings, like a peer. `consult-peers` never turns the harness's advisor off, and never changes how or when the harness uses it outside the consult. A section holding only that line keeps the built-in peers:

````markdown
## consult-peers

Advisor: on
````

### followups: who works a review's deferred items

Machine-wide or project-level. Without this section, `merge-pr` files the items a passing review deferred as one issue, then fixes them right after the merge: a background subagent does it while the main work moves on, or the merging session itself on a harness without subagents (the `merge-pr` skill's `followups.md`). A configured section replaces that in your own words. `none` files the issue and starts nothing. `merge-pr` reads the project's section as the PR's base commit has it, so a change committed in a PR applies from the next merge.

````markdown
## followups

File the issue and stop. A long-running agent picks up issues labelled `deferred`.
````

### review-rules: project review rules

Usually project-level. Example: `Paths under src/billing/ are always reviewed at the deep tier. Migrations need a rollback note in the PR body.`

## Editing an existing file

Re-running a setup skill edits the file section by section:

1. Read the existing file whole.
2. For each section, show its current body and ask: keep, replace, switch off (`none`), or remove (fall through to the next layer). Change only the sections the user changes.
3. Keep the preamble, the marker line and every untouched section byte for byte.

## Write and verify

1. Compose the whole file and show it to the user in full.
2. Write only after the user says yes. A change of mind after that is a new edit pass.
3. Run `~/.config/devkit/bin/devkit-config --doctor` from the directory the skill names, and show its output verbatim.
   - Exit 0: done.
   - Exit 1: a git-ignore problem, such as a personal file git would commit. Show the `Problems:` lines and offer the fix each one names.
   - Exit 2, or the resolver is missing: stop and show the error. A missing resolver means devkit's installer has not run with its skills: `node install.js` in a devkit checkout, choosing Full, or Categories with Skills selected.
