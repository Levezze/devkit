# Views: tracking and publishing

The plan folder is the source of truth. Everything outside it is a **view** that links back to a § in it, never a wholesale copy, because copies drift. There are two kinds, set separately:

- **Tracking** — where the work is *managed*: a board, a project, a ticket per slice with a status.
- **Publishing** — where *finished* PRDs and slice issues go for others to read.

Publishing somewhere does not imply tracking there. A team can publish slice issues to GitHub and manage the work in another tool, or not track at all.

## Tracking

Run `~/.config/devkit/bin/devkit-config tracking` at each point below:

- Instructions printed → follow them exactly.
- `# source: default`, or a body of `none` → no tracker. README §0.1 is the status; do nothing outside the folder.
- Exit 2 or any other failure → stop and show the error.

A recorded `tracking declined` in README §0.1 *Views* settles every row of the table below: ask nothing and write no tracker, at a checkpoint, a close, a promotion or a resume, until the user asks for one; then that tracker's line replaces the record. It is a no to a tracker kept as a local file, the only kind that is asked about: when the `tracking` instructions name a service, follow them.

| When | What |
|---|---|
| start card approved | per plan: create the plan's item, linking to README.md, and record its key in README §0.1 *Views*; per slice: nothing yet |
| a slice is drafted (or S1 written on direct entry) | per slice: add its item, linking to its `slice.md`, and record its key in the row's *Tracker* cell; per plan: nothing |
| each checkpoint and close | per slice: update each changed slice's item from the roadmap's *Status* column (creating a missing one) and record its key in that row's *Tracker* cell; per plan: update the plan's item (creating a missing one), linked in README §0.1 *Views* |

Recording a key puts the link in `links.local.md` ([`plan-folder.md`](plan-folder.md) *Link library*); an item counts as missing only when neither the cell nor the library has it, and with no library, ask or search as that section says. The config decides per plan or per slice; the planners' tracking steps only run the hook and follow this table. When publishing and tracking both put a slice's issue in the same repo, one issue serves both, in either order: whichever step runs second reuses the issue the first created, recording the same link under its own key (`S<n>` or `S<n> tracker`), and tracking adds it to the board. Updating an existing item first passes the destination check in [`publishing.md`](../../skills/write-a-prd/publishing.md) *Updating*.

A tracker item links into the plan folder, so the link must resolve for its readers, as [`publishing.md`](../../skills/write-a-prd/publishing.md) step 2 checks. Until it does, record `tracking pending — plan not pushed` in README §0.1. A tracker kept in the plan folder itself, such as `<plan>/STATUS.md`, needs no push and no connector: write it now, never holding it pending. That shortcut is only for a local plan folder. With `docs: none` or a hosted plan there is no `<plan>` folder to write into, and a scratch copy is not one: ask the user where to save the tracker file, and on a no write none and record `tracking declined` in README §0.1 *Views*, so it is asked once. Under `docs: none` that is the scratch README, so the no holds for this run, which is all such a plan has. An unattended run can't ask: it writes none, records nothing, and says so in its report.

The configured tool needs a live connector or CLI in this session. Without one, tell the user and record `tracking pending — <tool> unavailable` in README §0.1, so the next session catches up.

## Publishing

`write-a-prd` and `prd-to-issues` do all publishing, each running `devkit-config publish` itself. A planner calls them in **from-plan** mode, which skips their interview: the plan folder already holds the answers. Their shared rules are in [`publishing.md`](../../skills/write-a-prd/publishing.md). A published link goes in the row's *Published* cell, never in *Tracker*: the two are separate views and resume checks each on its own.

Only the PRD and **Now** slices are published. A Next or Later slice stays local until it is promoted to Now ([`resume.md`](resume.md) step 6), so no published issue describes work nobody is about to build.

The default publishes nothing: the PRD stays at `prd.md`, the slice issues at `slices/S<n>-<name>/slice.md`, and the user reads them there.
