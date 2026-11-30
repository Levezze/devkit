# Resume

Both planners resume the same way, given a slug or a plan folder path.

1. **Read** README §0.1–§0.7: where we are, the card, the roadmap, frozen scope, decisions (for the next free IDs), open questions and parked topics. Read the transcript's last round. Open other files only when a step needs them.
2. **Re-check the maps.** For each `*.map.md` the next step relies on, compare its first-line stamp with each repo's `HEAD`. Changed files under the map's areas (`git -C <repo> diff --stat <stamp>..HEAD -- <paths>`) → refresh the map and its stamp before using it, and tell the user what moved. A missing map (it is never committed, so a fresh clone has none) is regenerated the same way.
3. **Estimates on** → record actuals and run the alignment check ([`estimation.md`](estimation.md)). Overrun reports come before the card.
4. **Show the resume card:**

```
RESUMED     <slug> · last: <§0.1 line>                               <date>
─────────────────────────────────────────────────────────────────────────────
Maps       <fresh | refreshed: <names> | regenerated: <names>>
Open       <all open Q-ids | none>
Frozen     <IDs not before their date | none>
Next       ✅ <open Qs | the next step | plan-implementation S<n> | views>
           ❌ stop
```

With estimates on, add the *Timeline* line above *Next*.

5. **Answer open Qs** in a round, in every case. A question never waits a session for a branch that doesn't ask it.
6. **Continue** with the first that applies:
   - **An approved document is unwritten** (the user stopped at a checkpoint) → that step.
   - **A view is pending** (README §0.1 says so, or a Now slice has no *View* entry while tracking or publishing is configured) → [`views.md`](views.md).
   - **A Now slice has no design doc** → `plan-implementation` for that slice.
   - **Build in progress** → nothing more; §0.1 names the next unit.
7. **Close** as the planner's SKILL.md says, and list the Ds made this session: the resume card has no *Decided* line.
