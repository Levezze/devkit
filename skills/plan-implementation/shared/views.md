# Views: tracking and publishing

The plan folder is the source of truth. Everything outside it is a **view** that links back to a § in it, never a wholesale copy, because copies drift. There are two kinds, set separately:

- **Tracking** — where the work is *managed*: a board, a project, a ticket per slice with a status.
- **Publishing** — where *finished* PRDs and slice issues go for others to read.

Publishing somewhere does not imply tracking there. A team can publish slice issues to GitHub and manage the work in another tool, or not track at all.

## Tracking

Run `~/.config/devkit/bin/devkit-config tracking` at each point below:

- Instructions printed → follow them exactly.
- `# source: default`, or a body of `none` → no tracker. README §0.1 is the status; do nothing outside the folder.
- Exit 2 → stop and show the error.

| When | What |
|---|---|
| start card approved | create the plan's view (one item, or one per slice, as the config says), linking to README.md |
| a slice is drafted | config tracks per slice: add its item, linking to its `slice.md`; per plan: nothing |
| each checkpoint and close | update status from the roadmap's *Status* column; put the item's link in that row's *Tracker* cell (per plan: in README §0.1 *Views*) |

A tracker item links into the plan folder, so the link must resolve for its readers, as [`publishing.md`](../../write-a-prd/publishing.md) step 2 checks. Until it does, record `tracking pending — plan not pushed` in README §0.1.

The configured tool needs a live connector or CLI in this session. Without one, tell the user and record `tracking pending — <tool> unavailable` in README §0.1, so the next session catches up.

## Publishing

`write-a-prd` and `prd-to-issues` do all publishing, each running `devkit-config publish` itself. A planner calls them in **from-plan** mode, which skips their interview: the plan folder already holds the answers. Their shared rules are in [`../../write-a-prd/publishing.md`](../../write-a-prd/publishing.md). A published link goes in the row's *Published* cell, never in *Tracker*: the two are separate views and resume checks each on its own.

Only the PRD and **Now** slices are published. A Next or Later slice stays local until it is promoted to Now ([`resume.md`](resume.md) step 6), so no published issue describes work nobody is about to build.

The default publishes nothing: the PRD stays at `prd.md`, the slice issues at `slices/S<n>-<name>/slice.md`, and the user reads them there.
