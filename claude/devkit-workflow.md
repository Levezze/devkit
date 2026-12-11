## devkit workflow

These skills come from devkit. Use them for every code change without waiting to be asked: say in one line which rung you picked, and switch if the user redirects.

**Pick the rung by size:**
- Tiny fix (one obvious change, no design choice) → `/implement`; its plan-less path asks one or two questions.
- One slice (fits one PR, design mostly clear) → `/plan-implementation`, then `/implement`.
- Several slices, or the intent is still foggy → `/plan-feature`, then `/plan-implementation` per slice, then `/implement`.
- A slice that is already designed → `/implement <plan> S<n>`.

**After the PR opens:** `/pr-review` → `/fix-pr-review` until it passes → `/merge-pr`, run one after the other without ending the turn. The turn ends only for a decision that is the user's, such as a blocker question or a merge where the session has no merge authority, and at the gates each skill names. A request that asked only for a review ends with the findings. `/implement --afk` runs all of it through `/afk-merge`.

**Questions** are `blocker: true` when it's unclear the change meets the user's intent, else `blocker: false`. Interactive runs ask a blocker before building on it. Unattended runs (`--afk`, `--no-question-block`) never stop for a question: they take the most reversible option, record it as `assumed:`, and report every question at the end. The skills' own approval gates still stop them, such as `/afk-merge`'s pre-flight risk gate and a destructive migration that gate did not disclose.

**Config:** skills read `~/.config/devkit/bin/devkit-config <section>` (docs, tracking, publish, links, review-peers, review-rules, consult-peers, followups) at the step that needs it. The plan folder is the source of truth; trackers and published issues are views of it.

**Reading docs.** Code, tests, guides and ADRs are current truth. A live plan records intent, and its README §0.1 and §0.3 say what is built. Anything under an `_archive/` folder is history: leave it out of searches for current behavior, and check it against the code before taking it as fact.

**Any time, outside the ladder:** `/pseudocode`, `/grilling`, `/domain-modeling`, `/diagnosing-bugs` (find the cause first, then fix through `/implement`), `/discussion-doc` (write the discussion up to read beside the chat; planning, a consult or a long answer opens one unasked), `/consult-peers` (ask the other agent CLIs for a second reading; their sessions resume).

**Not routed:** answering questions, research, reviews, and commands the user asks you to run.
