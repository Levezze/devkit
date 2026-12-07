# Roadmap

A coarse roadmap in README §0.3: three buckets, one date. Day estimates are added only when the card's *Estimates* line is on ([`../../share/planner/estimation.md`](../../share/planner/estimation.md)).

| Bucket | Means | Date |
|---|---|---|
| **Now** | being designed and built; ships by the due date | the card's *Due* |
| **Next** | starts when Now ships | none |
| **Later** | in scope, not yet sequenced | none |

## Mermaid

One top-down diagram, slices as nodes, blocking as arrows:

```mermaid
flowchart TD
  subgraph now["Now · due 2026-12-15"]
    S1["S1 signed uploads"] --> S2["S2 gallery card"]
  end
  subgraph next["Next"]
    S3["S3 sharing links"]
  end
  subgraph later["Later"]
    S4["S4 bulk import"]
  end
  now --> next --> later
```

Under it, one plain line saying what it shows, for viewers that don't render mermaid: *S1 blocks S2 in Now; S3 is next and S4 later.*

## Table

Below the diagram, the roadmap table from the README template. This file owns the rows: `plan-feature` step 4 writes one row per approved slice, and later steps change only the cells named below.

| Column | Written by |
|---|---|
| *Slice*, *Bucket*, *Blocked by* | this step; a later change is a D |
| *Stories* | this step, from the slice's `slice.md`; `plan-implementation` step 4 edits it when a design moves a story |
| *Status* | `planned` here; `plan-implementation` sets `designed`, or `needs redesign` on a slice a later design moved a story out of or into; the build sets the rest |
| *Tracker* | the tracking step, with the library key `S<n> tracker` (never the tracker's own id, such as `ACME-123`; the link itself only when cleared for sharing), its link kept in `links.local.md` ([`../../share/planner/views.md`](../../share/planner/views.md)) |
| *Published* | the publish step, with the library key `S<n>` (never the issue's own number; the link itself only when cleared for sharing), its link kept in `links.local.md` ([`../write-a-prd/publishing.md`](../write-a-prd/publishing.md)) |

An empty *Tracker* or *Published* cell means that view does not exist yet, or is not configured.

## Frozen scope

Some work is in scope but must not be built before a date: a contract that isn't signed yet, a launch embargo, a dependency on another team's release. Each such slice or story is a row in README §0.4 Frozen scope:

| ID | Not before | Why |
|---|---|---|
| S4 | 2027-02-01 | partner API goes live then |

- The heading and table shape are fixed, because `implement` reads them mechanically. What frozen means is stated once, in the README's §0.4 (from `plan-implementation/templates/README.md`).
- A frozen ID still sits in its bucket on the diagram; add ` · not before <date>` to its node label.
- Ask about dates in the full grill (topic 7). A date the user gives later is a D that adds the row.

## Moving slices

A slice changes bucket only by a D. When every Now slice is done, the next resume promotes Next slices with the user ([`../../share/planner/resume.md`](../../share/planner/resume.md) step 6): a new due date, a D, publishing (`prd-to-issues` from-plan), tracking, and then their `plan-implementation` runs.
