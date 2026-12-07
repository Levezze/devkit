# XL mode

For work wrapped in fog: too big for one session to see the whole way, often months, often architectural. The plan is **deliberately incomplete**. Chart what you can see, name where it ends, and let each resolved decision clear the fog ahead of it. Everything stays local markdown in the plan folder; trackers get views, as usual.

## destination.md

Create `destination.md` beside the PRD, § numbers §2.n:

```markdown
# <Plan title> — Destination

Updated: <YYYY-MM-DD>
Up: [README](README.md)

## §2.1 Destination
*updated <YYYY-MM-DD>*

<what reaching the end of this plan looks like: a spec to hand off, a decision locked,
a migration done. One or two lines; every session orients to it first.>

## §2.2 Notes
*updated <YYYY-MM-DD>*

<domain; skills every session should consult; standing preferences for this effort>

## §2.3 Not yet specified
*updated <YYYY-MM-DD>*

<in-scope fog: suspected questions and areas to revisit, as loose or full as the view allows>

## §2.4 Out of scope
*updated <YYYY-MM-DD>*

<one line each: the gist, why it is beyond the destination, and the D that ruled it out>
```

Name the destination **first**, in the full grill's first round: it fixes the scope, and every later question is judged against it. Decisions so far stay in README §0.5; `destination.md` never restates them.

## Fog or slice?

The test is whether you can state the question or the slice **precisely now**, not whether you can answer or build it now.

- **Sharp** → a Q (a decision) or a slice row, even if blocked.
- **Not sharp yet** → §2.3. Don't pre-cut fog into slice-sized pieces; one patch may become several slices, or none.

When a decision makes a patch specifiable, **graduate** it: create the Q or slice, and delete the patch from §2.3, so it lives in one place.

## Out of scope

Fog only gathers *toward* the destination. Work beyond it goes to §2.4, never §2.3, and never graduates; it comes back only if the destination is redrawn, as a new plan. A slice or story that turns out to sit past the destination is dropped by a D (`dropped (D-n)` in the roadmap, struck through in the PRD) with its line in §2.4.

## Plan, don't build

XL planning produces decisions, not deliverables. The pull to just do the work usually means you have reached the edge of what is specified: hand the Now slices to `plan-implementation` and leave the rest in the fog. Later slices stay roadmap rows until a resume reaches them.
