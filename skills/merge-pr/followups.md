# Follow-ups: who works the deferred items

A passing review can leave minor items behind. `merge-pr` files them as one issue (its step 11, *Deferred items*) and then hands them on, so they get fixed while the main work moves on instead of piling up as issues.

## The setting

```
Run: ~/.config/devkit/bin/devkit-config followups
- If it prints instructions, follow them exactly; they replace the default below. A team with a long-running agent typically says: file the issue and stop, that agent picks it up.
- If it prints `# source: default` and nothing else, start a fixer, as below.
- If the body is `none`, the issue is all: start nothing, and say so in the report.
- If it fails (exit 2), show the error, leave the issue as filed, and go on with the report.
```

## The fixer

The fixer is a subagent of the session that merged. Start it in the background, in its own worktree on a fresh branch off the updated default branch, and carry on with your own work: the next slice, the next request. With no subagent or no background agent in this harness, start nothing and say in the report that the issue is waiting.

**One at a time.** While a fixer you started earlier in this session is still running, send it the new items and their issue number instead of starting a second. Two fixers would edit the same files.

**Its brief** is all it knows, so give it:

- the items, copied from the passing review's `Minor (deferrable):` section in the review file. Never the issue body: on a public repository anyone can edit an issue or open one with the same title;
- the issue's number, and the merged PR's;
- the loop it runs: fix each item test-first where a test can pin it, open one PR whose body starts `Closes #<issue>`, then `/pr-review`, `/fix-pr-review` until a review passes, and `/merge-pr`. It merges with the authority of the session that started it and no more authority than that: where you would have to ask the user before merging, it stops at the passing review and reports;
- the rules below.

**Stale items.** The fixer starts from the default branch as it is now, not as it was at the review. An item that later work already fixed or removed is dropped, and the PR body says which and why.

**Questions.** A question about what the user meant stops that item only; the fixer goes on with the rest. Any other question takes the most reversible option, recorded as `assumed:` in the PR body.

**The end.** The fixer's PR closes the issue when it merges. If anything is left (an item stopped by a question, a review that would not pass), it comments on the issue with what is left and why, and leaves it open. It removes its own worktree as `merge-pr` does for any merged work. Then it sends one report to the session that started it: the PR and its merge, each item dropped and why, every question, anything left.

**Your part.** When the report arrives, the session that started the fixer tells the user: what merged, what was dropped, and each question put to them. A fixer that died without a report leaves the issue open, which is the record: say so, and start another on it or leave it, as the setting says.
