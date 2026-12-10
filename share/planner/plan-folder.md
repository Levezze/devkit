# The plan folder

The plan folder is the **source of truth**. Tracker items and published PRDs or issues are views that link back to it, never copies.

## Where it lives

Look up `docs` first (hook in [`opening.md`](opening.md) §2). Configured instructions name the place; follow them. A body of `none` switches the plan folder off, and no plan file goes in a repo. Every document the plan would have (README, transcript, PRD, slices, designs, walkthroughs, maps) goes instead to one local scratch folder outside every repo, such as `/tmp/<slug>-plan/`. Give the user its path so they can read it beside the chat, and say on the card that the plan cannot be resumed: a scratch folder can be cleared, and nothing points the next session at it. A configured tracking or publishing view that needs a durable link first asks the user where to save its source, and saves only that. With the default, detect a place in this order and put it on the start card. The user always has the last word.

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
  links.local.md             view links, key → link       (never committed)
  <slug>.map.md              macro context map            (never committed)
  slices/S<n>-<name>/
    slice.md                 what to build: the slice's issue body
    design.md            §3.n  code plan, units, PRD delta
    walkthrough.md       §4.n  pseudocode per unit
    S<n>.map.md              micro context map            (never committed)
```

Numbering follows [`numbering.md`](numbering.md). Every plan document is written as [`discussion-doc`](../../skills/discussion-doc/SKILL.md) says: an `Updated:` line under its title, a date line under each section heading, links up to the document it belongs to, diagrams and `path:line` links rather than pasted code. Three documents carry no date lines: `slice.md`, whose body is also the published issue's; `transcript.md`, an append-only log whose rounds are dated as they are written; and context maps, stamped with the commits they describe instead. Git dates the first two. A plan that belongs to a broader one (a feature inside a project, maybe in another repo) links up to it from README's `Up:` line.

The readable material goes in the documents too, not only in the chat or a map: how the parts fit, an exploration, alternatives weighed. At plan level it sits in the PRD section it explains (§1.6 *Solution*, §1.7 *Implementation decisions*); at slice level in `design.md`, under the § it explains, with a mermaid diagram of how the units interact in §3.n.9. When it outgrows its section, it moves one level down as `discussion-doc` *Levels* says: a document beside the one it explains, linked down from that section, which keeps a summary. Its key is the parent § plus a letter, and its file is named after it: under design §3.2.4, `3.2.4a-<name>.md` with sections `§3.2.4a.1`, `§3.2.4a.2`, …; a second one there is `3.2.4b`. That never collides with §2 or §4, and nothing above it moves.

## Reading a plan

Code, tests, guides and ADRs are current truth. A live plan records intent, and its README §0.1 and §0.3 say what is built. Anything under an `_archive/` folder is history: leave it out of searches for current behavior, and check it against the code before taking it as fact. Say so wherever a skill reads a plan.

## Kept current

A plan stays current while it is built, because agents read the designs of slices that already shipped. When a slice's PR completes the slice, `/implement` adds an *As built* line under each unit whose build differed from the design, and records a changed decision as its own D-n; the planned text stays. A later slice's design reads those notes before it builds on an earlier one.

## Archiving a plan

A finished plan is kept as history, not deleted: it moves to an archive folder, where its path and its first line say it is not current.

**Who.** The merge that completes the plan (every §0.3 slice `done` or `dropped`) starts its close-out: `/merge-pr` runs `/documentation-pass --close <plan>` after that merge, as a separate PR that goes through the usual review loop. When the plan's last slice (its highest-numbered slice not `dropped`) merges while others are still open, its agent tells whoever it reports to (the user, an orchestrator, or the agent that spawned it) which ones; the later merge that completes the plan starts the close-out. `/documentation-pass --close <plan>` also starts one by hand.

**Where.** `_archive/` beside the plans: `<parent>/_archive/<slug>/`, so `docs/plans/<slug>/` moves to `docs/plans/_archive/<slug>/`, and `<root>/<type>/<slug>/` to `<root>/<type>/_archive/<slug>/`. A repo that keeps its archive elsewhere says so with one line in its `docs` config section, `Archive: <path>`; the plan then moves to `<path>/<slug>/`. The move is a `git mv`, so history follows.

**The `Archived` line.** The first line of every markdown file in the archived plan, above its title:

```markdown
> **Archived YYYY-MM-DD** — history, not current. Current: <links to the ADRs and the docs that now describe the feature, or "the code">
```

The *Current* links are the ADRs of the plan's `ADR: yes` decisions and the docs that now describe the feature: those the plan's PRs produced and those the close-out edited; for an older plan with no `ADR` column, the ADRs and docs that exist for the feature, else `the code`. Open P-n and Q-n, filed as one follow-up issue at close, are linked on the same line as `Still open: <issue>`.

**Links.** Every link to the old path is repointed at the archived plan, never at the current docs, since a PR or issue that cited the plan meant the plan. Existing ADRs are the exception: they are never edited, and their `Origin:` line stands on its own. Links are repointed in the repository by a search for the old path; in issues and tracker items through the link library's keys (`PRD`, `S<n>`, `plan tracker`), with `gh issue edit` or the tracker's tool.

**Hosted and `docs: none` plans.** A hosted plan gets the `Archived` line on its pages and is not moved. With `docs: none` there is nothing to archive.

## What is committed

Everything except context maps and the link library. `*.map.md` files are snapshots of committed code that moves on; each is stamped with the commits it describes and kept out of git by `.git/info/exclude` ([`opening.md`](opening.md) §4). Committing the rest follows the repo's own workflow, and the user says when.

**Never in a plan file.** No credential, token, or value taken from a local or user config layer (URLs, IDs, workspace names), and no view link a tool returns, is ever written to a plan file — README, transcript (both Asked and Answered), slice, design, decision table or published body. Record the tool kind only, write `[redacted]` in place of a value, name a view by its key in the link library (below), and re-resolve from config when a view needs it. Two exceptions: a view link the link rules or the user clear for sharing, and a published body citing another view of the same plan on the same publish destination.

## Link library

`<plan>/links.local.md` holds the plan's view links, one per line as `<key>: <link>`, with stable keys: `PRD`, `plan tracker`, `S<n>` (its published issue) and `S<n> tracker`. Line 1 is `<!-- devkit:local — never commit -->`. Before every write, ignore it as [`opening.md`](opening.md) §4 *Ignore it first* does, with `links.local.md` in place of `*.map.md`, in the repo that holds the plan folder; a hosted plan keeps it beside its maps.

Wherever a skill says to put a view link in a plan file (a `Published:` line, a *Tracker* or *Published* cell, README §0.1 *Views*), write the link here and its key there. The link itself goes in the committed file only when it is cleared for sharing:

- Run `~/.config/devkit/bin/devkit-config links` from the repo that owns the work ([`opening.md`](opening.md) §2); exit 2 or any other failure → stop and show the error, and `none` or the default means no rules. Each rule is a line `share: <url prefix>` or `private: <url prefix>`; the longest matching prefix wins, and between a `share:` and a `private:` rule with the same prefix `private:` wins; a prefix matches only at a boundary: it ends with `/`, or the URL ends there or continues with `/`, `?` or `#`.
- No rule matches → on the plan's first link to each new destination, ask: commit it, keep it local, or make a rule. Local is the default. A rule names a workspace, so it is written only to the user or local config layer, and only after the user agrees. A local rule goes in the file `devkit-config links` names on its `# source:` line when that is a local layer, keeping its rules; otherwise in the owning repo's `.devkit/workflow.local.md`, in the main checkout from a linked worktree ([`setup-project`](../../skills/setup-project/SKILL.md) step 2), first copying in the rules `links` resolves to today, or telling the user they would be shadowed. Before creating or editing it, run [`setup-project`](../../skills/setup-project/SKILL.md) steps 4–5 for the personal file (marker line, exclude entry, `check-ignore` before the write); if it can't be confirmed ignored, write the rule to the user layer or ask. Afterwards rerun `devkit-config links` from the requesting worktree; if the new rule isn't in effect, tell the user.

Every check that reads a view link (resume, and the destination check in [`publishing.md`](../../skills/write-a-prd/publishing.md) *Updating*) reads this file first, then the plan files. With no library (a fresh clone, another machine), never create a second view silently: ask the user for the link, or search the tracker for the item, and rebuild the line.
