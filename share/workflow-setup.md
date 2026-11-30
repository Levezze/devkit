# Writing a devkit workflow file

Shared reference for `/setup-devkit` and `/setup-project`. Both write a workflow file the resolver (`~/.config/devkit/bin/devkit-config`) reads; this file is how to write one it reads correctly, and what each section usually says.

## File format

The resolver's parser is strict, and a file that breaks these rules is read wrong without failing:

- A section is a `## <name>` heading. Only five names exist: `docs`, `tracking`, `publish`, `review-peers`, `review-rules`. Any other `##` heading is ignored with a warning.
- Inside a section, structure with `###` subheads, lists and fenced code. A `##` line outside a code fence ends the section.
- A section is replaced whole, never merged with a lower layer. Write each one complete.
- To switch a section off, write `none` as its whole body. That stops the fall-through to lower layers, and the skills reading it skip that step. An empty body is ignored, so it falls through instead.
- Leave a section out to fall through to the next layer that sets it, in the resolver's order: this checkout's personal file, the main checkout's personal file (from a linked worktree), the committed project file, the user file, then the skill's built-in default.
- Anything before the first `##` heading is a preamble the resolver ignores. Keep the one that is there.
- A personal, never-committed file has this exact first line, em dash included:

      <!-- devkit:local — never commit -->

- Write each section body as instructions to an agent: name the tool, the place, and what to create there. Use `example.com` / `acme`-style placeholders only when the user has not given the real value.

## Section shapes

Offer the shapes as examples and take the user's own words. Every example below is illustrative.

### docs: where plan folders live

- In the repo: `Plans live in docs/plans/<type>/<slug>/ in the repo that owns the work. Context maps are named *.map.md and are not committed.`
- A shared docs repo: `Plans live in the acme-docs repo (git@example.com:acme/docs.git), under plans/<project>/<slug>/. Clone it beside this repo if it is missing.`
- Google Drive: `Plans live in the Google Drive folder "Acme / Plans / <project>" (https://drive.google.com/drive/folders/<id>). Create one doc per plan, named <slug>.`

### tracking: where work is managed

Tracking is where work items are managed; it is separate from publishing (D-8).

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

### review-peers: which external reviewer CLIs review a PR

Usually machine-wide, since it depends on what this machine has installed. `pr-review` runs each invocation as written after filling in its placeholders, so use these and no others:

| placeholder | `pr-review` fills in |
|---|---|
| `<worktree-abs-path>` | absolute path of the checkout under review |
| `<rubric>` | absolute path of the adversarial-reviewer rubric |
| `<intent>` | the intent-source paths, comma-separated |
| `<pr#>`, `<TS>` | PR number and run timestamp, for the output file |

Rules for an invocation:

- It writes to `/tmp/pr-review-<pr#>-<TS>-<peer>.md`, where `<peer>` is the peer's name. A branch name has slashes and breaks the redirect.
- It hands the peer `<rubric>` and `<intent>` in a way that CLI accepts. Where its review mode takes a prompt, put them in the prompt. `codex review --base` refuses a prompt, so codex takes them as `-c developer_instructions="..."`, placed before `review`.
- Its liveness check greps only the tail of the output file (`tail -50`). A live review can quote an error marker from the diff it read.

Write the section in this shape:

````markdown
## review-peers

Peers per tier: light 0, standard 1, deep 2.
Skip any peer whose CLI is the harness running the review (no codex peer from inside Codex).
Fallback: a dead peer is replaced by the next peer in the list and named in the verdict.
The review fails only when the tier's count cannot be met after fallback.

Peers in fallback order:

### codex
- Model: CLI default
- Invocation:
  ```bash
  cd <worktree-abs-path> && codex -C <worktree-abs-path> \
    -c developer_instructions="Review per the rubric in <rubric>. Intent sources: <intent>. Before your verdict, give the rubric's Intent conformance and Questions blocks. Write no files." \
    review --base origin/main \
    > /tmp/pr-review-<pr#>-<TS>-codex.md 2>&1
  ```
- Alive when: the run took tens of seconds or more, the output names files in the PR diff and ends with a verdict sentence, and this prints nothing:
  ```bash
  tail -50 /tmp/pr-review-<pr#>-<TS>-codex.md | grep -E -e '"status":4[0-9][0-9]' -e 'Specify --uncommitted'
  ```
````

The user may raise standard to 2. Each peer needs all four parts: CLI, model, invocation, liveness check. A dead run often exits 0, so the liveness check reads the output, never the exit code. Write one `-e` per alternative in a liveness grep: an escaped `\|` in an ERE matches a literal pipe.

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
