# PRD template

The one PRD shape, used by `write-a-prd`, `plan-feature` and `plan-implementation`. Inside a plan folder it is `prd.md` and the § numbers follow the planners' numbering rules; standalone, the § numbers are harmless and make sections citable.

The PRD is **living**: it is edited in place as decisions land. § numbers and `US-n` ids are assigned once and never change; a dropped story is struck through with the decision that dropped it.

Write it from the user's perspective. Leave out file paths and code snippets: they go stale fast, and the slice design docs hold them.

```markdown
# <Title> — PRD

## §1.1 Problem and why now
<the problem from the user's perspective; what triggers the work now>

## §1.2 Who
<users affected; who decides on scope and on "done">

## §1.3 User stories
<a long, numbered list covering every aspect of the feature>
- **US-1** As a <actor>, I want <feature>, so that <benefit>
- **US-2** …

## §1.4 Outcome
<what is observably different when it ships; each criterion checkable, citing the US-ids it proves>

## §1.5 Scope
**In:** …
**Out:** …

## §1.6 Solution
<the solution from the user's perspective>

## §1.7 Implementation decisions
<modules built or modified and their interfaces; architectural decisions; schema changes;
API contracts and who owns each; specific interactions; technical clarifications.
Actively look for deep modules: a lot of behaviour behind a simple, testable, stable interface.>

## §1.8 Constraints
<legal, privacy, positioning, compatibility, cost>

## §1.9 Heart
<the part where mistakes are most expensive; reviewed at the deep tier>

## §1.10 Testing decisions
<what makes a good test here (external behaviour, not implementation details); which modules
are tested; prior art in the codebase>

## §1.11 Risks and unknowns

## §1.12 Further notes
<anything else, including domain terms settled during the grill>
```

A short PRD (a single-slice plan) fills §1.1–§1.5 and leaves the rest as `—` until a slice design needs them.
