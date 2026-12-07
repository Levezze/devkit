# Publishing

Shared by `write-a-prd` and `prd-to-issues`. The file in the plan folder is the source of truth; a published PRD or issue is a **view** that links back to it, never a copy that drifts.

## Where to

Run: `~/.config/devkit/bin/devkit-config publish`

Run it from the repo that owns the work, as [`opening.md`](../../share/planner/opening.md) §2 says, never from a docs checkout that only holds the plan. The plan's README §0.2 *Repos* line names that repo; when it names none, or several without saying which owns the work, ask.

- Instructions printed → follow them exactly; they name the tool, the place and what to create there. They replace the default.
- `# source: default` and nothing else → publish nothing. The result is the file in the plan folder; tell the user its path.
- A body of `none` → publishing is switched off by config; same as the default.
- Exit 2 or any other failure → stop and show the error.

The steps below apply only when the config names a destination. With `docs: none` there is no source file in a repo (a local scratch copy is not a durable source): ask the user where to save it first and use that, or publish nothing if they decline.

## Steps

1. **Tool live?** The destination needs a CLI that is authenticated or a connector that is live in this session. If not, publish nothing, record `publish pending — <tool> unavailable` in the plan's README §0.1 when the folder has one, and tell the user.
2. **Links must resolve.** Each body links to its file and § in the plan folder. A plan folder in a git repo must be committed and pushed where readers can open it; if it isn't, ask the user to approve that first, or to accept links that won't resolve yet. Committing follows the repo's own workflow. A plan folder on a hosted docs service already has working URLs: link those, no push needed.
3. **Draft everything** — every title, body and destination, shown as one list, under [`plan-folder.md`](../../share/planner/plan-folder.md) *Never in a plan file*. Each body stays short: what a reader needs, then the link to the plan for the rest.
4. **Labels** (slice issues only, never a PRD). If the destination uses labels, propose `review:deep|standard|light`, plus `HITL`/`AFK` if it already uses them. Create a missing label only after the user approves it. Tier and HITL/AFK appear in the body either way.
5. **Create after approval**, blockers first, so *Blocked by* can cite real ids. Every link a body cites (*Blocked by* ids, cross-repo links) passes [`plan-folder.md`](../../share/planner/plan-folder.md) *Never in a plan file*'s same-destination or sharing check; one that fails is written by key, or left out with a note. An item whose key is already in `links.local.md` exists: write its missing `Published:` marker and create nothing. So does a slice whose `S<n> tracker` issue is in this same repo ([`views.md`](../../share/planner/views.md)): reuse it as `S<n>`, updating its body. An item with no key may still exist if a run stopped between creating it and recording its link: before creating one, search the destination for an item that carries this file's canonical plan link and is the same kind of document (a PRD or a slice issue), matching the slice ID for a slice only, and adopt a match; where the destination can't be searched, ask. Record each returned link under its key in `links.local.md` as soon as that item exists, before creating the next, so an interrupted batch never makes duplicates.
6. **Record each view.** Put the view's key directly under the source file's title, above any `Updated:` line (`Published: <key>`, written per [`../../share/planner/plan-folder.md`](../../share/planner/plan-folder.md) *Link library*). When the plan folder has a README (any plan a planner made), also put it in the slice's roadmap *Published* cell, or for the PRD in README §0.1 *Views*. The *Tracker* cell is for tracking, not publishing; leave it alone.

**Updating.** A file that already carries a `Published:` line updates that view in place; it never creates a second one. Before writing to any saved link, read through the link library (a `Published:` link here, or a tracker item in [`views.md`](../../share/planner/views.md)), compare its destination (project, board or repo) with the configured one; on a mismatch, show both and ask before writing.

**Multi-repo.** When the destination is per repo, the PRD goes to the repo that owns the parent contract and each slice to the repo its work changes most, with cross-repo links.
