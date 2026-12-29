# The loop's stops

Read this when Step 2's loop stops. Each stop ends the turn with one message to the user. It holds on a resumed run too: the run does nothing until the user says the cause is fixed or picks an option.

## Peer shortfall

`FAIL (peer shortfall)`: too few reviewers ran, and a fix round can't change that. Set `review-verdict: FAIL (peer shortfall)` and `next-action: STOPPED — peer shortfall; do not run /fix-pr-review; wait for the user to repair a peer, configure peers or review-peers or pick a tier, then re-run /pr-review`. Leave `review-findings-file` on the previous review: a shortfall judged nothing, and the next review rounds from that one.

> Review needs <required> peers, got <live>: <peer status lines>. Install or repair a peer, configure peers or review-peers, or rerun at a lower tier. Findings so far: <summary>.

## Blocker questions

A blocker question with no `assumed:` line, from a review or from a fix round's summary, while blocking is on. Never pick an option yourself. Set `review-verdict` to the review's verdict, `review-findings-file: <run>/final.md` and `next-action: STOPPED — blocker questions; wait for the user to answer them, or to rerun with --no-question-block`.

> The review raised questions only you can answer: <blocker questions>. Answer them (they go into the plan's open questions, README §0.6 or questions.md, or here with no plan folder), or rerun /afk-merge --no-question-block to let me pick and record my assumptions. Other findings: <summary>.

## Only the security check holds it

A check couldn't run (`Security: incomplete`), or a pushed secret hasn't been replaced: no fix round clears either. Set `review-verdict: FAIL`, `review-findings-file: <run>/final.md` and `next-action: STOPPED — security check; wait until <the missing check can run | the user says the secret was replaced>`.

> The security check holds the merge: <what is missing, or where the secret is>. Nothing was merged.

**The escalation.** The loop isn't converging, so the user decides. Hand back one message:

- what keeps coming back, with the round each finding first appeared in;
- the options, each one the run can carry out:
  - **redesign the change:** the run ends (`status: DONE`) and the PR stays open for the user to replan;
  - **merge now and defer the rest:** the user accepts the open findings by name (the serious ones on a re-review; every finding listed on a restarted first review). Write them under `authorizations.accepted-findings` and re-run `/pr-review` (top of the loop): it lists them under `Minor (deferrable):` as accepted, so it can pass, and `/merge-pr` files them with the other leftovers;
  - **keep going for <n> more rounds:** write `round-cap: <rounds so far + n> (the user raised it at an escalation)` under `authorizations:`, where rounds so far is the larger of the review's `Round` and `cycle + 1`, the number the cap check reads, then resume at `Update run-state: next-action=run /fix-pr-review` in the loop, the P1 recheck included, on the current review's findings; the stall check counts from this round. After a fix round that committed nothing, this also needs the user's direction on the pushed-back findings, or it only repeats the stop;
- your recommendation and why.

The user's answer lifts the `STOPPED` state for that option alone.
