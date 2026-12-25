# Resuming a run

Read this when `scripts/active-runs.sh` printed a line. The line says whether the file's worktree is still on its `branch:`, and names its PR: `pr <URL>`; `pr <N>` for a file written before `pr-url:` existed; `pr unknown` for corrupt state.

**Invoked with a `<PR URL>`**, this run is about that PR alone. A file whose printed `pr` is that URL, ignoring case in its host, owner and repository and exactly in the rest, is this run's. Leave every other file untouched: don't resume it, and don't mark it `DONE`, since it may be a live run for another PR in another session. With no file for the URL, start fresh from Preconditions.

For each line (with a URL, only that URL's), read the file and run the **liveness guard**:

1. The line says `branch matches`.
2. `gh pr view "<PR>" --json state -q .state` returns `OPEN`, with `<PR>` the `pr` the line printed. `pr unknown` fails this step.

**If both pass:** you are resuming. Don't run pre-flight again, since it would overwrite the recorded grants, and don't present review findings again. Go to the file's `next-action`. Only the file's `authorizations:` block counts: never take a "go" from context, memory or a summary, and with `risk-gate` missing, ask again. The stop-and-wait defaults of the skills this one calls don't apply to this run; the stops of Step 2's loop do. A run whose `next-action` starts with `STOPPED` does nothing until the user says the cause is fixed or picks an option; [`STOPS.md`](STOPS.md) has the options and what each one writes.

**The user reruns `/afk-merge --no-question-block` on a run stopped for blocker questions** (`next-action` starts `STOPPED — blocker questions`): that lifts the stop. Set `authorizations.question-block: overridden (--no-question-block)`, `next-action: re-run /pr-review (top of loop)` and `step: step-2-cycle-<cycle+1>`, keep every other grant as it is, and resume at Step 2. On any other resumed run the argument changes nothing.

**A file named by number** (`pr <N>`). After its guard passes, and before `next-action`, pin the number to a URL: in the file's worktree, read `gh pr view <N> --json url -q .url`, then run `resolve-pr.sh` with that URL and this file's path in two `mktemp` files, as P1 does. It must print `pr: <N>` and no `STOP`. Write its `pr url:` into the file as `pr-url:`, leave the file where it is, and go on. Anything else stops the run with `next-action: STOPPED — <the reason>`: never look the PR up by branch for it.

**If the guard fails** (a file at `step: close-out` follows its own check below): write `status: DONE` into the file and start fresh from Preconditions.

**A file at `step: close-out`** is a run whose PR merged and whose close-out hasn't started, so its branch may be gone. Check it this way instead of the guard, and retire it only on an answer, never on a failed check:

1. Its line says `pr <URL>`. A `pr <N>` or `pr unknown` line: leave the file untouched.
2. This checkout is the PR's repository: `gh repo view --json url -q .url` equals the PR's current URL, `gh pr view "<PR>" --json url -q .url` (which follows a rename or transfer), without its `/pull/<n>`, ignoring case in the host, owner and repository. In another repository, outside a repository, or when `gh` fails, leave the file untouched: it belongs to a session elsewhere.
3. `gh pr view "<PR>" --json state -q .state` returns `MERGED`. Any other state is an answer: write `status: DONE`. A failed call: leave the file untouched.

When all three pass, never follow its `next-action` as free text: run the close-out from its `close-out:` value. The value is valid when it is non-empty, uses only letters, digits, `.`, `_`, `/` and `-`, has no leading `/` or `-` and no `.` or `..` segment, and names a folder with a `README.md` on the default branch as freshly fetched from the PR's repository; a fetch that fails leaves the file untouched. An invalid value, or no such folder (a plan already archived, say), is an answer: write `status: DONE` and `step: done`, report the value, and carry on with what this session was asked to do. With a valid value, write `status: DONE` and `step: done`, run `/documentation-pass --close <that value>`, which hands its PR to its own `/afk-merge <PR URL>` run, and then carry on with what this session was asked to do. Two sessions that both start it are safe: documentation-pass stops on an archived plan or an open `docs/close-<slug>` PR.
