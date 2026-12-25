---
name: "review:code-quality"
description: "Finds what a codebase has twice, no longer uses, replaced but kept, or made hard to read. Proves each one and says which version stays. Use when the code feels messy, when there are two of something, or after a stretch of fast building."
---

# Review: code quality

What is here twice, unused, replaced or unclear, and which version should stay?

Follow [`../../share/review/repo-review.md`](../../share/review/repo-review.md): it has the scope, the reading order, the proof, the outcomes and the report. Every `../` path is relative to this skill's real directory: resolve it with `realpath` first.

## 1. List by job, not by file

Name each job the code does (upload a file, check a permission, format a date, call a service, a dialog), every implementation of it, and who calls each one. Two names for one job hide duplicates that a text search misses.

Run the duplicate and unused-code tools the project already has. Adding one is the user's decision.

## 2. Compare the duplicates

Side by side: what they share, what really differs, which one is better and why, and what it costs to move the others. A difference may be a bug that was fixed in only one of them.

Code that looks alike but changes for different reasons stays apart.

## 3. Prove that something is unused

Trace it from every way in: routes, registrations, configuration, names built at run time, generated code, scripts, scheduled jobs, templates, and the other repositories that call this one: the guides or their checkouts beside this one name them, and one you couldn't search is written down as such. Then remove it in your worktree, build, and run the tests that reach it. No hits in a search is where the proof starts, and green tests don't finish it.

## 4. Read as a newcomer

- a name that says something else than the code does;
- a function or file doing several jobs, or one too long to hold in mind;
- a comment, a flag or a setting about something that no longer happens;
- an error swallowed, or a fallback that hides one;
- a workaround whose reason is gone.

Style that a formatter or linter settles is theirs.

## 5. Break the guards

Take the checks that protect people's data, money or files. In your worktree, switch each one off in turn and run the tests that should notice. A guard whose loss nobody notices is a finding: the next clean-up can remove it.

## 6. Leave one

This is the fix for a duplicate. When you may not fix, it is what the report recommends.

- Move the callers to the version that stays and delete the other in the same PR. Existing tests pass unchanged.
- When it can't go yet, mark it where the next person looks: a comment at its definition saying what replaces it and what has to happen before it can go.
- One PR per job, even when the job had several faults. Mixing clean-ups of different jobs makes each harder to check and to undo.
