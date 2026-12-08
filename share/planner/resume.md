# Resume

Both planners resume the same way, given a slug or a plan folder path.

1. **Read** README §0.1–§0.8: where we are, the card, the roadmap, frozen scope, decisions (for the next free IDs), open questions, parked topics and where the documents and maps are. In XL, also `destination.md` §2.1–§2.3. Read the transcript's last round. Open other files only when a step needs them.
2. **Re-check the maps.** For each `*.map.md` the next step relies on, compare the stamp on its second line with each repo's `HEAD`.
   - Committed changes under the map's areas (`git -C <repo> diff --stat <stamp>..HEAD -- <paths>`), or a stamp git can't resolve (rebased away, shallow clone) → regenerate the map through [`opening.md`](opening.md) §4, ignore check first, and tell the user what moved. A missing map (it is never committed, so a fresh clone has none) is regenerated the same way.
   - Uncommitted changes under those areas (`git -C <repo> status --porcelain -- <paths>`) → a map describes committed code only, so it does not show them. Name them on the card's *Maps* line.
3. **Estimates on** → record actuals and run the alignment check ([`estimation.md`](estimation.md)). Overrun reports come before the card.
4. **Show the resume card:**

```
RESUMED     <slug> · last: <§0.1 line>                               <date>
─────────────────────────────────────────────────────────────────────────────
Maps       <fresh | regenerated: <names>> · committed code only
           <uncommitted under mapped areas: <paths> | nothing uncommitted>
Open       <all open Q-ids | none>
Frozen     <IDs whose Not-before date is still ahead | none>
Next       ✅ <§0.1's next action | open Qs | plan-implementation S<n> | views | promote Next>
           ❌ stop
```

With estimates on, add the *Timeline* line above *Next*.

5. **Answer open Qs** in a round, in every case. A question never waits a session for a branch that doesn't ask it.
6. **Continue.** README §0.1's *Next action* comes first: if it is still possible, do it, unless it is a build step (`build U<n>.<m>`), which resume only reports, after first retrying any pending view below, as the handoff to the `implement` skill (`/implement <plan> S<n>`) before stopping, never building. An action that moves a slice past its step-4 checkpoint (step 5, its views, or setting `designed`) first needs that checkpoint's `✅` reply in `transcript.md`; without one, show its checkpoint card again instead. Only when it is done, stale or missing, take the first of these that applies (a `dropped` row is final and is never picked as work):
   - **An approved document is unwritten** (the user stopped at a checkpoint) → that step.
   - **A Now slice has no design doc, is still `planned`, or is `needs redesign`** → `plan-implementation` for that slice; its step 5 publishes it. A `planned` slice that has a `design.md` stopped before its design was approved: first apply each D from step 5's round to `design.md` and `walkthrough.md` as step 3's *Going back* does, grilling any Q it opens; then pick up at the first of `plan-implementation` steps 1–5 not yet complete: steps 1 and 3 by their *Done when*, step 2 by `pseudocode`'s *Done when* for every unit in the *Walk* scope (or the design header's `walkthrough: none` line), step 4 by a filled §3.n.10 plus the user's `✅` checkpoint reply in `transcript.md` (none, or `❌ stop` → show its checkpoint card again), and step 5 always, since it is what sets `designed`.
   - **A view is pending**, checked per view ([`views.md`](views.md)), reading links through [`plan-folder.md`](plan-folder.md) *Link library*:
     - tracking configured per slice and a slice that is not `dropped` has an empty *Tracker* cell, or per plan and §0.1 has no tracker key → tracking, unless §0.1 records `tracking declined` ([`views.md`](views.md));
     - publish configured and `prd.md` has no `Published:` line, or a Now slice that is not `dropped` has an empty *Published* cell, counting only what the config produces (one that publishes only the PRD leaves every *Published* cell empty) → publishing;
     - README §0.1 lists a pending view → that one.
   - **Every slice is `done` or `dropped`**, with at least one slice row in §0.3 → the plan may be finished. In XL, `destination.md` §2.3 Not yet specified still holding in-scope work → report it and the decision or information needed to slice it, and leave the plan open. A `done` counts only on the default branch, as [`implement`](../../skills/implement/SKILL.md) §1 *Eligible* tells it apart: a slice `done` only on an unmerged branch → record its delivery (push, PR or merge) as the README's *Next action*, and leave the plan open. That test reads the plan folder's own repository, which says nothing about the work when the plan lives elsewhere: in a shared docs repository a `done` row can reach that repository's default branch before the implementation PR merges, and a hosted plan has no branch at all. For such a plan a `done` counts only once the slice's implementation PR is merged in the repository that owns the slice: `gh pr view <PR URL> --json state -q .state` prints `MERGED`, for the PR the slice's build reported or, failing that, the one its branch has in that repository. Delivery that can't be verified (no PR found, or the repository or `gh` out of reach) → record verifying it as the README's *Next action*, and leave the plan open. A `dropped` slice with an item (a *Published* value, an `S<n>` key in the link library, or a match from [`publishing.md`](../../skills/write-a-prd/publishing.md) step 5's search) not yet closed or cancelled → record a search match, once verified, under `S<n>` in the link library, then run `prd-to-issues` from-plan for it, even outside Now, so its cancellation lands; deferred, declined or failed → record the pending cancellation as the next action, and leave the plan open. Then set README §0.1's *Step* to `complete` with today's date and its next action to `none`, run the [`views.md`](views.md) *each checkpoint and close* tracking row (unavailable → a pending view in §0.1, keeping `none`), and close (step 7). Schedule no design, build or promotion.
   - **Every Now slice is `done` or `dropped`, and Next or Later has slices** → promote. Ask which Next slices (Later ones when Next is empty, or defer them) move to Now and the new due date, in a round; a promoted slice's unfinished blockers move with it, or it stays. Record a D, update the roadmap's buckets and mermaid and the card's *Due*, then publish the promoted slices (`prd-to-issues` from-plan) and update tracking. Their `plan-implementation` runs come next.
   - **Build in progress** → nothing more; §0.1 names the next unit.
   - **Otherwise** (a wait that may have expired) → check the `designed` Now slices for eligibility (blockers done, not-before date passed), refresh §0.1's wait, and report the first eligible slice's next unfinished unit as the `implement` handoff, or the wait that still holds.
7. **Close** as the planner's SKILL.md says, and list the Ds made this session: the resume card has no *Decided* line. When §0.1's *Step* is `complete`, run only its report item, so §0.1 keeps `none` as its next action; a plan left open runs the full close, keeping the next action the all-done check recorded instead of recomputing `/plan-implementation …` or a promotion.
