# Request log

One table per piece of work, holding everything the user asked for while it was built: in their words, with what became of it. A long chat is compacted many times, and a request that lives only in the agent's context goes with it. The log outlives the context, and a script checks it against the chat's own record.

The agent the user talks to keeps it, from `/implement`'s start until every row is closed. A subagent keeps none: it reports to that agent, and its session id is the parent's.

## Where it lives

`<git common dir>/devkit/requests/<work>.md`, where `<work>` is `<plan>-S<n>` for a slice, else the branch's slug. Every worktree shares that folder, removing a worktree keeps it, and git never commits it. It holds the user's own words, so nothing from it goes into a commit, a PR, an issue or a tracker except as a neutral summary. Make the folder first, owner-only, and write the file into the path this prints:

```bash
G=$(git rev-parse --path-format=absolute --git-common-dir) && D="$G/devkit/requests" && {
  { mkdir -p "$D" && chmod 700 "$D" && ( : > "$D/.write" ) && rm -f "$D/.write"; } 2>/dev/null || {
    B="/tmp/devkit-requests-$(id -u)"; D="$B/$(printf '%s' "$G" | git hash-object --stdin)"
    [ ! -L "$B" ] && mkdir -p "$D" && chmod 700 "$B" "$D"
  }
} && printf '%s\n' "$D" || { echo "STOP: no private folder for the request log" >&2; false; }
```

Some harnesses don't let you write under `.git` (a sandboxed Codex). The block then gives a folder in `/tmp`, which the script reads too: say in one line that the log is there, since `/tmp` is cleaned out now and then. When only your file tool is refused under `.git`, run the block again with `false &&` in front of its first `mkdir`, which gives that folder. On `STOP`, tell the user and keep the table in your replies. Link the log in the chat when you create it.

```markdown
# Requests: <what the work is>

status: ACTIVE
branch: <the branch it is being built on>
pr: <its URL, once it is open>
chat: claude-<session id> since <time of the message that asked for the work>

| ID | Asked | Your words | Status | Priority | Needed | Where it went | Msg |
|---|---|---|---|---|---|---|---|
| REQ-1 | 12-24 09:20, again 11:40 | the panel should stay open | done (abc1234) | high (you) | this PR (you) | U2.1 | m-1a2b3c4d, m-5e6f7a8b |
| REQ-2 | 12-24 12:10 | add an export | open | normal (guess) | must do by Friday (you) | — | m-9c0d1e2f |

Not requests: m-3a4b5c6d, m-7e8f9a0b
```

- **`branch:`** and **`pr:`** follow the work: a follow-up PR's replace them.
- **`chat:`** is one line per chat that worked on this, with the time its first request for the work was sent. The script prints the line to add. Cursor and Antigravity have none.
- **`status:`** stays `ACTIVE` until the PR has merged and no row is open, then becomes `DONE`: a finished log is no longer checked.

## The rows

- **One row per request**, not per message: a message asking for three things is three rows with one `Msg` id. A slice's stories stay in the plan: they are one row, "build S2 of `<plan>`". What the user decides during the build is a row too, and its `D-n` goes under *Where it went*.
- **Asked** holds every time they asked. A second time means the first was missed or could not be found: raise its priority and say what happened to it.
- **Your words** is a quote. Write `|` as `\|`.
- **Status** is `open`, `doing`, `done (<commit>)`, `later (<link>)`, `replaced by REQ-n` or `dropped (<who said so>)`. A row is never deleted.
- **Priority** and **Needed** end in `(you)` when the user said it, and `(guess)` when you did.

**Needed** is what the row holds up:

| Needed | Holds up |
|---|---|
| `this PR` | the merge |
| `must do`, with `by <when>` when the user gave a deadline | the end of the work: it can be a follow-up PR, and you keep going until it is done |
| `can wait` | nothing: it goes to the tracker |

A request that arrives during the build starts as `must do`. It is `this PR` when the PR would be wrong to merge without it: it corrects or changes what the PR delivers. Only the user moves a row to `can wait`.

## When

1. **At the start.** Write the log and its first rows, then settle the minimum for this PR: what has to be in it, what has to get done but can be its own PR and by when, and what can wait. Unless the user already said, ask once, with your proposed split, in the same message as your other questions. A tiny fix asks nothing: the fix is `this PR`. An unattended run posts its split as an assumption and starts.
2. **When a message arrives**, write its rows before you reply or act on it. Run the check for its id; a message that asks for nothing goes on the `Not requests` line. A `quick reply` printed under a message is one the app already gave in your voice: whatever it promised is part of the row.
3. **Check** at every commit, a fix round's included, after a compaction, at the start of a new session on this work, before opening the PR, before the merge and before the final report. Run it from the checkout you work in:

   ```bash
   ~/.config/devkit/bin/devkit-requests
   ```

   It prints each message the log is missing, then the rows still open. Give every message a row or a place on the `Not requests` line; the open rows are the work you still have, which after a compaction may be more than you remember. It only reads. `devkit-requests show <id>` prints a long message whole, and `devkit-requests <log>` checks one log from any branch, checkout or session of the repository. When it exits 2, or isn't installed (an older install: re-running devkit's installer adds it), or the harness is one it can't read (Cursor, Antigravity), say so and go through the conversation by hand.

## Closing

- **Before the PR opens, and again before the merge**, finish every open `this PR` row. For one you can't finish, an interactive run asks the user whether it can move to a later PR. An unattended run never stops for it: when only the user can finish it, the run goes on, leaves the row open and names it first in its report.
- **After the merge**, the open `must do` rows are the next work, on the same log: set `branch:` to the new branch and go on, without waiting to be asked.
- **`can wait` rows** go where the project tracks work ([`views.md`](views.md) *Tracking*), else to the plan's README §0.7, in the PR's closing commit; with neither, they stay in the log and the report lists them. The row then says `later (<link>)`.
- **The final report** lists every row still open, by level, with why, and links the log.
