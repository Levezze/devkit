# Context map template

A map's **first line** is the stamp below, exactly in this shape. It carries the `devkit:local` marker, so `devkit-config --doctor` reports a map that git would commit, and one `repo@sha` per repo the map covers. This template file itself starts with a heading, so it is not mistaken for a map.

```markdown
<!-- devkit:local — never commit · snapshot of <repo>@<short sha>[, <repo>@<short sha>] · <YYYY-MM-DD> -->
# <slug> — context map (<macro | S<n> micro>)

## Shape

<one top-down mermaid diagram: macro maps show repos, services and the contracts between
them; micro maps show the modules, functions and data the slice touches>

## Where things live

| Area | Files | Role in this plan |
|---|---|---|

## Code that matters

<short excerpts, each headed by `path:line`, only where the reader must see the real code
to ask a good question: the entry point, the contract, the awkward part>

## Gaps

<what surprised you, what the code does not say, what the next grill should ask>
```

Keep it to what the reader needs before the next grill. A map that tries to cover the whole repo is too long to read in the pause.
