---
name: "build:refactor"
description: "Changes the structure of code and nothing it does: merging duplicates, moving a boundary, splitting a module, removing what is no longer used. The existing tests stay as they are and keep passing. Use for the structural work a code-quality or architecture review found, or when the user asks to restructure or clean up code."
---

# Build: refactor

A better shape, with the same behaviour for everyone who uses it.

**Around it.** The branch, the request log, the docs, the PR and what follows are [`/implement`](../implement/SKILL.md)'s: its §0, §4, §5 and §6, as its plan-less path says. Every `../` path is relative to this skill's real directory: resolve it with `realpath` first. `--afk` means what it means there. More than one PR of work, or the new shape is still open → `/plan-implementation` first.

## 1. Before you move anything

- **Name the problem** in one sentence, with what it costs: "three upload helpers, and each bug gets fixed in one of them". No cost, no refactor.
- **Write down what must stay the same:** results, errors, side effects and their order, stored data, public names, speed where it matters.
- **Find everyone who uses it**: callers, routes, jobs, configuration, generated code, other repositories. A search with no hits is no proof.
- **Check that the tests would notice.** Break the behaviour on purpose and see whether one fails, then undo that. Where none does, add tests for what the code does today, as a commit of its own. If today's behaviour turns out to be wrong, that is `/build:fix`'s, not this PR's.
- **Look who else is in these files.** Another open PR there goes first.

## 2. Move in small steps

- One kind of change per commit, each with passing tests: move, then rename, then merge.
- When two versions become one, keep the better one, move every caller, and delete the other in the same PR. Old and new side by side is how the next agent picks the wrong one. When the old one has to stay for a while, mark it in the code with the name of its replacement, and say what removes it.
- Things that look alike but change for different reasons stay apart.
- **A test that fails is telling you something.** It checks behaviour → your change broke it: fix the change. It checks the inside of the code → replace it with one that checks the behaviour, and say so in the PR. Never loosen one to get through.

**Stop** when the work needs a decision about behaviour, a data migration, or a change for users of a public contract. Finish the part that stands on its own and ask about the rest. *Unattended:* leave the rest for the user, with your recommendation.

## 3. Show that nothing changed

The PR says what the shape was and what it is now, who used the old one and where they went, which tests held the behaviour, and what was deleted. A result that differs anywhere, even for the better, is named.
