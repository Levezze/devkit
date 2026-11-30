# The plan folder

The plan folder is the **source of truth**. Tracker items and published PRDs or issues are views that link back to it, never copies.

## Where it lives

Look up `docs` first (hook in [`opening.md`](opening.md) §2). Configured instructions name the place; follow them. A body of `none` switches the plan folder off: write no plan files, show each document (maps included) in full in the conversation instead, and say on the card that the plan cannot be resumed. A configured tracking or publishing view that needs a durable link first asks the user where to save its source, and saves only that. With the default, detect a place in this order and put it on the start card. The user always has the last word.

The plan is one folder, `<docs root>/<type>/<slug>/`, where `<type>` is the plural from the scale questions. Multi-repo work still lives in **one** place.

1. **A shared docs repo.** A sibling git repo the team commits planning or design docs to, which the other repos link to. A symlink used only for fixtures or assets doesn't count; if unsure, ask. Propose `<that repo>/docs/plans/<type>/<slug>/`. This is the default for multi-repo work.
2. **A planning area in this repo**, such as `docs/plans/`, `docs/planning/` or `planning/`, tracked in git. Use it and match its layout. If two tracked candidates are equally good, ask. Untracked folders are someone's local notes: mention them, never propose them as the default.
3. **An unusual docs structure.** A tracked folder clearly holds feature or design docs under a name or layout you don't recognise. **Ask**: show what you found, propose a path that matches its layout, and offer option 4.
4. **Nothing found.** Propose `docs/plans/<type>/<slug>/` in the repo that owns the work (for multi-repo work, the repo that owns the parent contract), and ask.

**Hosted docs** (Notion, Confluence, …) are a `docs` config value, not a default. With that config but no live connector for the service in this session, write the markdown locally and tell the user it is a working copy for them to move. A plan written to a hosted service has its own working URLs, so nothing needs a git push before it is linked. Its context maps stay local ([`opening.md`](opening.md) §4).

## Layout

```
<plan>/
  README.md              §0  index: where we are, card, roadmap, decisions, questions
  prd.md                 §1  living PRD, user stories US-n
  destination.md         §2  XL mode only
  transcript.md              every round, verbatim, append-only
  <slug>.map.md              macro context map            (never committed)
  slices/S<n>-<name>/
    slice.md                 what to build: the slice's issue body
    design.md            §3.n  code plan, units, PRD delta
    walkthrough.md       §4.n  pseudocode per unit
    S<n>.map.md              micro context map            (never committed)
```

Numbering follows [`numbering.md`](numbering.md).

## What is committed

Everything except context maps. `*.map.md` files are snapshots of committed code that moves on; each is stamped with the commits it describes and kept out of git by `.git/info/exclude` ([`opening.md`](opening.md) §4). Committing the rest follows the repo's own workflow, and the user says when.

**Never in a plan file.** No credential, token, or value taken from a local or user config layer (URLs, IDs, workspace names) is ever written to a plan file — README, transcript (both Asked and Answered), slice, design, decision table or published body. Record the tool kind only, write `[redacted]` in place of a value, and re-resolve from config when a view needs it.
