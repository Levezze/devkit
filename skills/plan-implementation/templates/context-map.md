# Context map template

A map's **first two lines** are exactly in this shape. Line 1 is the `devkit:local` marker alone: `devkit-config --doctor` reads only a file's start, so the marker stays short however many repos the map covers, and the doctor reports a map that git would commit. Line 2 stamps one `repo@sha` per repo the map covers; resume compares it with each repo's `HEAD`. A repo with no commit yet is stamped `<repo>@none` and gets no excerpts; resume regenerates the map once it has one. This template file itself starts with a heading, so it is not mistaken for a map.

```markdown
<!-- devkit:local — never commit -->
<!-- snapshot of <repo>@<short sha>[, <repo>@<short sha>] · <YYYY-MM-DD> · committed code only -->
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

<what surprised you, what the code does not say, what the next grill should ask;
uncommitted changes under the map's areas, which the map does not show>
```

Keep it to what the reader needs before the next grill. A map that tries to cover the whole repo is too long to read in the pause.
