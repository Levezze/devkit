# PRD template

The one PRD shape, used by `write-a-prd`, `plan-feature` and `plan-implementation`. Inside a plan folder it is `prd.md` and the § numbers follow the planners' numbering rules; standalone, the § numbers are harmless and make sections citable.

The PRD is **living**: it is edited in place as decisions land. § numbers and `US-n` ids are assigned once and never change; a dropped story is struck through with the decision that dropped it.

Write it from the user's perspective. Leave out file paths and code snippets: they go stale fast, and the slice design docs hold them.

## User stories

Every story names a real user and is told from that user's side: *As <actor>, when <situation>, I want <behaviour from me or the agent or tool I work with>, so that <why>*. The wording can vary. "I expect" works as well as "I want", and *when* can go when the situation adds nothing. The named user and their side of it stay.

- **The user is a human or an agent.** A human: the developer at the keyboard, the developer who started an unattended run and walked away, a teammate setting up the tool, someone writing a hook, a plan author. Agents invoke skills too, so agents are users: the implementing agent, a review agent's synthesis step, a peer-review agent it spawns, a fixer subagent, an orchestrator driving several skills.
- **List the actors first**, then write each one's stories. One decision usually means something different to each user it touches, and those different stories are how intent reaches whoever builds it.
- **Every story has a user in it.** "The leftovers are fixed in the slice that touches them" has none. It is a decision restated as a bullet, so record it as a decision, or find the user it serves and write their story. Tests and cleanups go in acceptance criteria: §1.4's checkable criteria, or a slice's *Acceptance criteria*.

Examples:

- As the developer who started an unattended merge, I want it to keep fixing only while something blocking is left, so I come back to a merged PR.
- As a peer-review agent, when I rate a finding blocking, I want it to stay blocking unless it's disproved, so the gate can't be argued down.
- As a teammate setting up the tool on a new machine, when a step needs a credential only I have, I want it to stop and name that credential, so I know why it is waiting.
- As a fixer subagent, when a review hands me a finding, I want the file and the failing case with it, so I fix the defect the reviewer saw.

```markdown
# <Title> — PRD

Updated: <YYYY-MM-DD>
Up: <[README](README.md) inside a plan folder | none>

## §1.1 Problem and why now
*updated <YYYY-MM-DD>*

<the problem from the user's perspective; what triggers the work now>

## §1.2 Who
*updated <YYYY-MM-DD>*

<users affected; who decides on scope and on "done">

## §1.3 User stories
*updated <YYYY-MM-DD>*

<a long, numbered list covering every aspect of the feature, each story naming a real user (see *User stories* above)>
- **US-1** As <actor>, when <situation>, I want <behaviour>, so that <why>
- **US-2** …

## §1.4 Outcome
*updated <YYYY-MM-DD>*

<what is observably different when it ships; each criterion checkable, citing the US-ids it proves>

## §1.5 Scope
*updated <YYYY-MM-DD>*

**In:** …
**Out:** …

## §1.6 Solution
*updated <YYYY-MM-DD>*

<the solution from the user's perspective>

## §1.7 Implementation decisions
*updated <YYYY-MM-DD>*

<modules built or modified and their interfaces; architectural decisions; schema changes;
API contracts and who owns each; specific interactions; technical clarifications.
Actively look for deep modules: a lot of behaviour behind a simple, testable, stable interface.>

## §1.8 Constraints
*updated <YYYY-MM-DD>*

<legal, privacy, positioning, compatibility, cost>

## §1.9 Heart
*updated <YYYY-MM-DD>*

<the part where mistakes are most expensive; reviewed at the deep tier>

## §1.10 Testing decisions
*updated <YYYY-MM-DD>*

<what makes a good test here (external behaviour, not implementation details); which modules
are tested; prior art in the codebase>

## §1.11 Risks and unknowns
*updated <YYYY-MM-DD>*

## §1.12 Further notes
*updated <YYYY-MM-DD>*

<anything else, including domain terms settled during the grill>
```

A short PRD (a single-slice plan) fills §1.1–§1.5 and leaves the rest as `—` until a slice design needs them.
