# PR body for `/implement`

The body `/implement` passes to `/pr`. Write neutral summaries only: no links beyond the plan's own files and the slice issue, and no config values. Leave out a section that has nothing in it, except **How this meets your intent**, **Assumptions & Deviations** and the `Docs:` line, which every PR carries.

```markdown
Slice: <repo-relative path to slice.md | external>
Design: <repo-relative path to design.md | external>
Tier: <the design doc's Tier: value, when it has one>
<Closes <slice issue>, only when every unit of the slice, in this run or an earlier one, is built | Part of <slice issue>, for a partial slice | slice issue kept private | No slice issue, when the slice has none published>

## How this meets your intent

- US-<n> — <what was built for it>; <why this approach>; <deviation and its reason, if any>
- D-<n> — <how the change honours it>

## Not built

- U<n>.<u> — US-<n> — frozen until <date> | needs human: <what> [(via U<n>.<u>)]

## Assumptions & Deviations

Questions file: <path | none | external>

- Q-<n> (blocker: true|false) — <question> — <status, or assumed: <option> — <why>>
- Deviation: <what changed from the design doc> — <why>

Docs: updated <files> | Docs: no impact
Close-out: follows this merge | Close-out: after <open slice IDs> merge
```

**How this meets your intent.** One line per `US-n` the slice carries and per `D-n` the change touches: what was built, why that approach, and any deviation with its reason. Plain words, no quiz; the reader should be able to tell from it whether the work does what they asked. Plan-less path: one line per thing the user asked for in the conversation, against their own words.

**Not built.** Every unit the run skipped, with its `US-n` and the reason: `frozen until <date>` (a §0.4 row), `needs human: <what>` (a HITL unit in an AFK run, or one the user chose to skip). A unit skipped only because it depends on a skipped one carries that unit's reason followed by `(via U<n>.<u>)`, naming the root unit, so the review can follow its *Depends on* chain. A PR with this section references the slice issue, when it has one, as `Part of`, never with a closing keyword, and the slice stays `in progress`. Reviewers defer only the listed unit's own work, directly or through `(via …)`; every built unit is still checked against its acceptance criteria.

**`Questions file:`** is exactly one of:

- a bare repository-relative path ending in `README.md` or `questions.md`, with nothing after it (no `(§0.6)`, no link): for a local plan, its canonical questions file, whether or not this build asked anything and even before the file exists (the README when it has §0.6, else `<plan>/questions.md`), since `/fix-pr-review` may add questions after the PR opens;
- `none` only for a plan-less fix;
- `external`, when the plan lives outside this repository (another repository or a hosted doc). Never write a repository name or a config value here.

`/afk-merge` and `/merge-pr` read this line; with a path, `/merge-pr` reads the file from the merge commit and prints its open questions.

**Slice issue.** Three places can name a slice's published issue: its `slice.md`'s `Published:` line ([`plan-folder.md`](../../share/planner/plan-folder.md) *Link library*); the slice's `S<n>` key in `<plan>/links.local.md`, where a link kept private lives (the `Published:` line then holds only the key); and, for a plan outside this repository, an issue you were given. Check all three. Only when none of them names one, write `No slice issue` on that line: nothing closes, and a partial slice is still marked partial by its *Not built* section and its `in progress` status. When it has one, name it only as a same-repository `#<n>`, or as a URL that a `share:` rule of `devkit-config links` clears. Otherwise leave the link out and write `slice issue kept private`.

**`Close-out:`** only on a complete slice of a planner plan (§5 step 1): `follows this merge` when its merge completes the plan, so `/merge-pr` starts the close-out PR ([`plan-folder.md`](../../share/planner/plan-folder.md) *Archiving a plan*), else the slices still open.

**`Docs:`** names the files §4 updated, or says `Docs: no impact`. A reason is optional when no doc is stale; a doc that is stale and left alone needs a concrete reason it is out of scope, or the review reports docs drift.
