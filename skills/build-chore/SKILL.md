---
name: "build:chore"
description: "Does one small thing now, without a plan: a text, a setting, a rename, a small addition. Two questions at the most, then a PR with a light review, and a follow-up when it took a shortcut. Not for stored data, sign-in, payments, or a contract other code depends on."
---

# Build: chore

The user wants one small thing now. Do it, say what you skipped, and be done.

**Is it one?** It fits in one sitting, everybody would agree when it is done, and undoing it is one revert. It isn't one when it touches stored data, sign-in or permissions, payments, a contract other code depends on, a major version of a dependency, or a file that tells agents, hooks, builds or releases what to do, or when nobody has decided yet how it should behave. Then say so in one line and go where it belongs: something broken → `/build:fix`; the same behaviour in a better shape → `/build:refactor`; the rest → `/plan-implementation`. The same goes for a chore that grows while you work on it.

**Around it.** The branch, the request log, the docs, the PR and what follows are [`/implement`](../implement/SKILL.md)'s: its §0, the *Plan-less path* in §1, §2, and §4 to §6. The questions asked here are that path's questions. This skill takes the place of §3's coding; its commits and checks stay. Every `../` path is relative to this skill's real directory: resolve it with `realpath` first. `--afk` means what it means there. *Unattended*, when it turns out to need a plan: finish the part that stands on its own, and put the rest into the PR or the report with what you propose.

1. **Look first.** Is it there already, or half there? Use that instead of adding a second one.
2. **Ask at most two questions**, each with your recommendation, and none when the request says it all. *Unattended:* take the reading that is easiest to undo and note it as `assumed:`.
3. **Do it.** Behaviour that changes gets its test first, as `/tdd` does it; the request stands in for the approvals it asks for. A mechanical change gets checked by running it.
4. **Review.** `/pr-review --light`, unless the project's rules ask for more on these files. The security check runs in every case. *Unattended:* `/afk-merge` picks the usual tier.
5. **Any shortcut gets a follow-up.** Say in the PR what you skipped of what was asked and what that can cause, and log it as `must do` with the words it completes: the merge hands it on, so it gets done and doesn't stay a note. An idea of your own is a suggestion in the report, not a follow-up.
