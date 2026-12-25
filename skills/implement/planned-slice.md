# Building a slice of a plan

For `/implement <plan> S<n>`, beside the skill's own steps. § numbers from §0.1 to §3 are the plan's. `scripts/` is this folder's.

## Before you build

**Find the plan.** Run `~/.config/devkit/bin/devkit-config docs`. If it prints instructions, follow them exactly. If it prints only `# source: default`, use a path as given, and find a slug as [`plan-folder.md`](../../share/planner/plan-folder.md) *Where it lives* says, asking when two folders match. If the body is `none`, there is no plan folder: the contract is what the user gives you. If it fails (exit 2), stop and show the error.

**Read** README §0.1–§0.6, the slice's stories in `prd.md`, `slice.md`, `design.md`, and `walkthrough.md` when the design links one. The design's §3.n.9 units, in the order they depend on each other, are the work, and the `D-n` in §0.5 bind it. Anything under an `_archive/` folder is history: check it against the code before you believe it.

**What you may write** depends on the plan. Every plan-file edit below also sets that section's `*updated YYYY-MM-DD*` line and the document's `Updated:` line to today, when it has them.

- **A planner plan** (a local folder whose README has the §0 sections): everything below.
- **A local plan without a planner README:** only the design doc's `Built:` line, the plan line and `<plan>/questions.md`. A section it lacks binds nothing.
- **No plan files here** (`none`, or a hosted plan): nothing. Read the same sections where they live, and keep the built units in line 3 of `<args>`. When the script needs the design doc, write its §3.n.9 into a `design.md` in a `mktemp -d` folder.

An edit you may not make goes in the report. A plan in another repository is committed by that repository's own workflow; tell the user.

**Eligible.** The slice is in §0.3's **Now**, `designed` or `in progress`, and everything in its *Blocked by* is `done`.

- `designed`, but in Next or Later → stop and name the promotion it needs ([`resume.md`](../../share/planner/resume.md) step 6).
- `planned`, `needs redesign`, or no `design.md` → stop and recommend `/plan-implementation <plan> S<n>`.
- `done` on the default branch, or `dropped` → final; new work is a new slice. `done` only on an unmerged feature branch → it was finished but not delivered: go straight to the push (§5).
- A plan with no §0.3 has nothing to check: a `design.md` is enough.

**Frozen scope (D-10).** A local plan with no `README.md` file has no §0.4: nothing is frozen, so skip this check. For a hosted one, write its §0.4 into a `README.md` in a `mktemp -d` folder. Then:

```bash
sh "<this skill>/scripts/frozen.sh" "<plan folder>"
```

`frozen: S<n>` for this slice → stop, and say until when. `frozen: US-<n>` → skip every unit that carries it. `no frozen-scope table` → nothing is frozen. `STOP` → stop and show it.

**Already built.** Run `state.sh` with nothing skipped: `built` is what the `Built:` line records, and isn't built again. When a partial PR has merged, go on from a fresh branch off the updated default branch. `unknown built unit` → the design changed after that unit was built: a question.

**Buildable units.** Decide every skip before any code: a unit with a frozen story, with `--afk` one marked HITL (interactive: ask now whether the user does that step or skips it), and every unit that depends on a skipped one. Run `state.sh` again with the skips, and do what `next` says:

- `next: build U<n>.<u>` → start there.
- `next: deliver` → every remaining unit is already built or skipped, and there are commits to ship: go to §4 and §5.
- `next: stop: nothing to build or ship` → no unshipped commits either: stop before any status edit or PR, and say why.
- `next: stop: no unit is ready: …` → stop and show the chain: a missed skip, or units that wait on each other, is a question.
- `STOP: more than one open PR` → ask the user which one carries this slice.

**Status.** Set §0.3 to `in progress`, and §0.1 to `build in progress` with the next action `build U<n>.<u>`; update the tracker as [`views.md`](../../share/planner/views.md)'s *each checkpoint and close* row says. Commit that before the first unit. With `--afk`, a link that no `links` rule matches stays in `links.local.md` without asking.

**Plan line.** `--afk` lets blocker questions through the review, by this line in the slice's `design.md`, written in the closing commit:

```markdown
<!-- written by implement --afk -->
Questions: do not block merge
```

It is good for one run: an interactive run removes a pair marked like this in its status commit (or in the closing commit when it goes straight there), and says so. An unmarked line is the user's: keep it, and say in the report that blocking stays off.

## While you build

With each unit's commit, set §0.1's next action to the next unit; the plan's edits (§0.1, §0.5, §0.6, `questions.md`) go in the same commit. A changed decision gets a `D-n` of its own in §0.5 and strikes the old one through: never rewrite one.

**A big decision made during the build.** When an answer changes a decision that already has an ADR (its `ADR` cell holds a path), update that ADR in this PR instead of writing a second one; when it becomes a new D that strikes the old one, that moves the path into the new D's `ADR` cell. Any other new or changed decision: hold it against [`rounds.md`](../../share/planner/rounds.md) *ADRs*, and when it meets the bar, ask "this would be an ADR; write one?". On a yes, mark the D `ADR: yes`, write it in this PR as [`ADR-FORMAT.md`](../domain-modeling/ADR-FORMAT.md) says, and put its path in the cell. AFK: decide yourself, and name every ADR you wrote in the report and the PR body.

## The closing commit

- **With `--afk`,** the plan line, once, when the plan lives in this repository.
- **When `state.sh` now prints `slice: complete`** (every unit of the slice, in this run or an earlier one, is built):
  - §0.3 says `done`, and §0.1's next action is the next eligible slice, so that both land with the merge. The outside tracker goes to in review, when it has that state; `/merge-pr` sets `done` after the merge.
  - The *As built* notes: under each unit that was built differently from its design, one line, `*As built:* <what was built instead, and why>`. The design above it stays as it was.
  - Is every other slice `done` or `dropped`? Then this merge completes the plan, and `/merge-pr` starts the close-out PR after it. Say so on the PR body's `Close-out:` line; otherwise name the slices still open there.
- **When it prints `slice: partial`,** the slice stays `in progress`. A partial slice with a published issue references it as `Part of`.

## The report

Add the `Close-out:` line, every ADR you wrote, a plan line you removed or kept, links kept local, the plan edits you couldn't make, and §0.1's next action.
