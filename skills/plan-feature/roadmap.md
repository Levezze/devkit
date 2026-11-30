# Roadmap

A coarse roadmap in README §0.3: three buckets, one date. Day estimates are added only when the card's *Estimates* line is on ([`../plan-implementation/shared/estimation.md`](../plan-implementation/shared/estimation.md)).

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

Below it, the roadmap table from the README template: one row per slice, with *Bucket*, *Stories*, *Blocked by*, *Status* and *View*.

## Frozen scope

Some work is in scope but must not be built before a date: a contract that isn't signed yet, a launch embargo, a dependency on another team's release. Each such slice or story is a row in README §0.4 Frozen scope:

| ID | Not before | Why |
|---|---|---|
| S4 | 2027-02-01 | partner API goes live then |

- The heading and table shape are fixed, because `implement` reads them mechanically. What frozen means is stated once, in the README's §0.4 (from `plan-implementation/templates/README.md`).
- A frozen ID still sits in its bucket on the diagram; add ` · not before <date>` to its node label.
- Ask about dates in the full grill (topic 7). A date the user gives later is a D that adds the row.

## Moving slices

A slice changes bucket only by a D. When Now ships, the next session's resume moves Next slices up with the user, publishes them (`prd-to-issues` from-plan) and gives them their `plan-implementation` run.
