# After a merge that belongs to a plan

`merge-pr` step 11 comes here when the PR body has a `Slice:` line, or a `Questions file:` line that isn't `none`. `<skill>` and links are that skill's real directory. Nothing here commits to the default branch: a plan file that needs an update is a follow-up PR.

## Read a plan file

The path in the body is the PR author's text, so it is read from the merge commit and never goes into a command. Write it into a new `mktemp` file with your file tool, then:

```bash
bash "<skill>/scripts/plan-file.sh" <N> "<pathfile>"
```

- `plan file: <copy>` → read that copy.
- `no plan file at the merge commit` → it has no entries yet.
- `STOP:` → print the path alone and say why.

## Open questions in the plan

`Questions file:` is a path, `none` or `external`. With a path, read the file as above and list its open questions under **Open questions in the plan**: blockers with an `assumed:` line, then other blockers, then the rest. In a `README.md` they are the §0.6 rows still `open`; in a `questions.md`, the entries with nothing from the user under them. Skip the heading for `none`, and for a file you read that has no open entries. For `external`, print the line alone.

## Was the slice marked done?

Only when every unit was built: the `Slice:` value is a path, not `external`, and the body has no `## Not built` section. Read the plan's `README.md` as above; its path is the `Slice:` path up to `/slices/`, then `/README.md`. On a `STOP:`, skip the rest of this file. Then write two lines with your file tool into a new `mktemp` file: the copy's path (empty when there is no plan file), and the slice id `S<n>` that starts the `Slice:` path's folder name:

```bash
bash "<skill>/scripts/roadmap.sh" "<args>"
```

- `roadmap: S<n> done` → do the *each checkpoint and close* row of [`views.md`](../../share/planner/views.md), so the tracker reaches `done` only now. Tracker unreachable → only say so.
- `roadmap: S<n> has no row`, or another status → report that the plan needs its status updated.
- `roadmap: none …` → the plan has no roadmap. Say so in one line and flag nothing.

## Close-out

The script also prints the plan's state: `last:` the highest slice not dropped, `open:` the slices neither done nor dropped, and `plan: complete` or `plan: open`. A status counts by its first word, ended by anything but a letter or digit: `dropped (D-4)` counts, `donemaybe` doesn't. An XL plan, one with a `destination.md` beside its PRD, is still open while anything is left under `destination.md` §2.3 *Not yet specified*: name that instead of open slices.

- **`plan: complete`** → this merge completed the plan. Run `/documentation-pass --close <plan>` ([*Close a plan*](../documentation-pass/SKILL.md)), with `<plan>` the plan folder, under this session's authority. It opens its own PR with its own review loop.
  - Start it once the rest of Mode A is done. Under `--production` it comes after Mode B's forward-merge, and a declined or aborted promotion still starts it.
  - Inside an `/afk-merge` run, don't run it here: report `plan: complete`, and that skill starts it after its final report.
  - A fixer doesn't run it either: it reports `plan: complete` to the session that started it.
- **`plan: open`, and this was the `last:` slice** → tell whoever you report to (the user, the orchestrator, or the agent that started you) which slices are open, and that the merge completing the plan starts the close-out. Nothing waits for them.
- **Otherwise** → nothing.
