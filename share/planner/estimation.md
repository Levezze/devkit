# Estimation (opt-in)

Plans are coarse by default: a Now / Next / Later roadmap and one due date. Read this file only when the user asks for day estimates, a buffer or overrun tracking, and the start card's *Estimates* line says **on**. With it off, no document carries day figures.

## Levels

| Step | Estimates | In |
|---|---|---|
| Opening | the **envelope**: the due date, or a budget | weeks or a date (1 wk = 5 working days) |
| Roadmap (`plan-feature`) | each slice, frozen as its **baseline** | working days |
| Code plan | each unit, **review time included** per its tier | working days, to 0.25 |
| Walkthrough | revises the unit estimates it learns more about | working days |

A slice entered directly in `plan-implementation` has no roadmap step: its baseline is envelope ÷ (1 + buffer%). With `Due: none` and no budget there is no envelope: skip that division and the alignment check, and say `Timeline unconstrained` on the card. Once a slice has units, its **estimate** is the sum of its units, and its baseline stays put. A unit should be a day or less; one over two days is split, or the design doc says why not.

## Where the numbers go

Add *Baseline*, *Estimate* and *Actual* columns to the README §0.3 roadmap table and an *Estimate* column to each design doc's units table, plus two rows at the foot of the roadmap table:

An L plan, so the buffer is 40%; S2 is Next, so neither the buffer nor the total counts it:

| Slice | Bucket | Stories | Blocked by | Baseline | Estimate | Actual | Status | Tracker | Published |
|---|---|---|---|---|---|---|---|---|---|
| S1 signed uploads (api) | Now | US-1, US-2 | — | 4 d | 4.5 d | | designed | | |
| S2 gallery card (web) | Next | US-3 | S1 | 3 d | | | planned | | |
| Buffer (40%, Now only) | | | | | 1.8 d | | | | |
| Total (Now) | | | | | 6.3 d | | ✅ / ⚠ accepted (D-n) | | |

## Buffer

`buffer = size% × Σ over the active Now slices of (estimate, or baseline while the slice has no units yet)`. Active means promoted with the current *Due*: earlier `done` batches and `dropped` slices are history, and a promotion starts a new buffer. size% is S 20, M 30, L 40, XL 40, by the card's size. Next and Later slices are not counted until they are promoted. *Total (Now)* is that same sum plus the buffer. During planning both are recomputed whenever estimates change. Once the build starts it is **fixed**, and overruns draw it down: `buffer left = buffer − Σ(actual − estimate)` over finished units.

## Alignment check

Runs after the roadmap, after each code plan and walkthrough, and on every resume. The result goes on the checkpoint or resume card as:

```
Timeline   <sum> + buffer <b> = <total> vs <envelope>  <✅ | ⚠ +<x> d>
```

- **Slice vs baseline:** a slice's estimate more than 20% over its baseline → ⚠, naming it.
- **Total vs envelope:** Now estimates plus buffer over the envelope → ⚠.

A ⚠ needs the user to choose: **cut scope**, **move the date**, or **accept**, recorded as a D. An accepted ⚠ is not re-asked while the overage stays the same or shrinks; the card shows `⚠ accepted (D-n)`. If it grows, ask again. Once the buffer is gone, recommend moving the date or cutting scope, and say plainly that accepting leaves no margin.

## Actuals and overrun

- Record a unit's actual when it's done: working days from first commit to merge, from `git` and the repo's PR history where possible, otherwise asked. Check a figure the user gives against the record, and ask again if the two can't both be true.
- **Projection = actuals of finished units + estimates of the rest.** The resume card's line becomes `Timeline   <done> + <left> = <proj> · buffer left <b> vs <env>`.
- A unit **50% or more over** its estimate gets an overrun report to the user, or to the orchestrator running the build:

  ```
  ⚠ Overrun U<n>.<u> <name> (<repo>, <tier>)
  Estimate → actual   <e> d → <a> d (+<x>%)          source: <PR/issue | user>
  Reason              <what the user or record says | not given — asked>
  Effect              buffer <left | spent>; total <t> vs envelope <env>
  ```

  If the reason is missing, ask once. If none is given, record `not given`; never infer it.

## Planning time

The transcript's round headers carry times from `date`. With estimates on, the close-out reports total planning time from them.
