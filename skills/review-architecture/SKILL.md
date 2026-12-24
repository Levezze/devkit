---
name: "review:architecture"
description: "Reviews the structure of a repository or system: boundaries, coupling, shallow modules, and parts that are hard to change or test. Compares better designs and recommends one. Use when the structure or a boundary feels wrong, when one change has to touch many places, or to find refactoring opportunities."
---

# Review: architecture

Are the parts of this system the right parts, with the right things between them?

Follow [`../../share/review/repo-review.md`](../../share/review/repo-review.md): it has the scope, the reading order, the proof, the outcomes and the report. Every `../` path is relative to this skill's real directory: resolve it with `realpath` first.

A **deep module** hides a lot behind a small interface. It can be tested at its edge, and changed inside without anyone noticing. Most findings here are places where that isn't true.

## Questions

- **What changes together?** Read the history: files that keep changing in the same commits belong together, or are held apart by a boundary in the wrong place.
- **What takes many files to understand?** One idea spread over small pieces, each passing the work on.
- **Which modules are shallow?** The interface is almost as complicated as what is behind it.
- **What reaches around an interface?** One part reading another's tables, internals or shared state.
- **Which dependency points the wrong way**, or crosses a line an ADR or a rule draws?
- **What is decided in two places?** The same rule, limit or status in two parts, with nothing to keep them equal.
- **What holds a contract between services?** A shared type, a schema, a test, or only habit.
- **What can only be tested by faking its insides?** Real bugs then sit in how the pieces are called.
- **What stops working first** as use grows, and is that growth expected?

## Design it twice

Group the findings by cause: which parts are involved, why they are tied together, and which kind of dependency it is ([REFERENCE.md](REFERENCE.md)). Show the user the groups and ask which to go into. *Unattended:* take the one to three that cost the most.

For each one, get at least two designs that really differ, from separate subagents where you have them: the smallest interface; the easiest for the most common caller; ports and adapters where the dependency is remote. Each gives the interface, how a caller uses it, what it hides, and what it costs.

Compare them, include leaving it as it is, and recommend one. The user chooses. *Unattended:* take your recommendation when it can be undone; otherwise it is an **ask**.

## Carrying it out

- Behaviour stays the same. Tests at the new edge come first. An old test goes only when you have seen its replacement catch the same fault.
- Move callers in small steps that each work alone. A big rewrite in one PR is a plan that was skipped.
- A contract with another repository or service changes on both sides, in an order where each step works with the old and the new. Agree on it with whoever works there.
- A choice that is hard to undo, surprising, and a real trade-off gets an ADR ([`../domain-modeling/ADR-FORMAT.md`](../domain-modeling/ADR-FORMAT.md)).
