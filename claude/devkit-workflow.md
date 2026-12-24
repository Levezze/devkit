## devkit workflow

These skills come from devkit. Use them for every code change without waiting to be asked: say in one line which one you picked, and switch if the user redirects.

**Pick by the kind of work first, then by its size:**
- Something is broken, wrong or slow → `/build:fix`: the cause first, then the fix.
- Not clear whether it works, or which way → `/build:prototype`: logged experiments, never merged.
- The same behaviour in a better structure → `/build:refactor`.
- One small thing, now, that changes no contract others use → `/build:chore`; two questions at most.
- One slice (fits one PR, design mostly clear) → `/plan:implementation`, then `/implement`.
- Several slices, or the intent is still foggy → `/plan:feature`, then `/plan:implementation` per slice, then `/implement`.
- A new project, or where an existing one goes next → `/plan:project`.
- A slice that is already designed → `/implement <plan> S<n>`.

**After the PR opens:** `/pr-review` → `/fix-pr-review` until it passes → `/merge-pr`, run one after the other without ending the turn. The turn ends only for a decision that is the user's, such as a blocker question or a merge where the session has no merge authority, and at the gates each skill names. A request that asked only for a review ends with the findings. `/implement --afk` runs all of it through `/afk-merge`.

**Questions** are `blocker: true` when it's unclear the change meets the user's intent, else `blocker: false`. Interactive runs ask a blocker before building on it. Unattended runs (`--afk`, `--no-question-block`) never stop for a question: they take the most reversible option, record it as `assumed:`, and report every question at the end. The skills' own approval gates still stop them, such as `/afk-merge`'s pre-flight risk gate and a destructive migration that gate did not disclose.

**Request log.** While you build, everything the user asks for goes into the work's log before you reply or act, in their words; it is how a request survives a compaction. After a compaction, or in a new session on the same work, run `~/.config/devkit/bin/devkit-requests` first: it prints each message the log is missing, then what is still open. The rules are in `~/.config/devkit/share/planner/request-log.md`.

**Config:** skills read `~/.config/devkit/bin/devkit-config <section>` (docs, tracking, publish, links, review-peers, review-rules, consult-peers, followups) at the step that needs it. The plan folder is the source of truth; trackers and published issues are views of it.

**Reading docs.** Code, tests, guides and ADRs are current truth. A live plan records intent, and its README §0.1 and §0.3 say what is built. Anything under an `_archive/` folder is history: leave it out of searches for current behavior, and check it against the code before taking it as fact.

**Heavy local work.** Other sessions share this machine. A heavy check is a full test suite, a build or a repo-wide typecheck. Never give one unbounded fan-out (`-n auto`, or a runner left to take every core): pass a fixed worker count, at most half the cores, and 1–2 (`-n 2`, `--maxWorkers=2`, `--test-concurrency=2`) when the machine is busy. A check that takes no worker count follows the rest of this rule. Busy means a load average above the core count (on macOS `sysctl -n vm.loadavg hw.ncpu`, `uptime` and `nproc` elsewhere) or memory pressure above normal (on macOS `sysctl -n kern.memorystatus_vm_pressure_level` prints 1 when normal; on Linux `some avg10` in `/proc/pressure/memory` is 0 when normal; with neither, the load alone decides). Iterate on targeted tests, and run the full suite once per commit at each gate (opening the PR, each fix round): required verification is scheduled, never skipped. At the merge, green CI on the reviewed commit is that commit's result. Don't re-run a check whose result is already in for the same commit and a clean tree, or start a second run of one your session already has going. A background or unattended session runs heavy jobs at lower priority (`taskpolicy -c utility` on macOS, `nice` elsewhere), which yields the CPU to interactive sessions without stalling the job. Before ending a turn, stop the heavy jobs you started that nothing still waits on. Background work a skill hands on, or the user asked for, keeps running: a fixer, a peer, a poll, a dev server.

**Any time, beside these:** `/pseudocode`, `/grilling`, `/domain-modeling`, `/discussion-doc` (write the discussion up to read beside the chat; planning, a consult or a long answer opens one unasked), `/consult-peers` (ask the other agent CLIs for a second reading; their sessions resume), `/plan:status` (where things stand and what waits for the user), `/review:concept` (an idea or a plan, before it is built), `/review:ui` (the running app, as a person sees it), and four reviews of a whole repository's merged code: `/review:architecture`, `/review:code-quality`, `/review:implementation` and `/review:security` (one open PR goes to `/pr-review`, which starts the light `/review:pr-security` beside every review). `/plan:security` plans how to protect the whole project and keeps that plan outside the repository; `/build:security` does its account and settings work.

**Needs no build skill:** answering questions, research, and commands the user asks you to run. A review or a status question has its own skill, above.
