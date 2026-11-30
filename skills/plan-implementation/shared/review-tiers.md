# Review tiers

Every unit gets a tier in its slice's design doc. The tier sets how the unit is reviewed and the label on its issue. The start card's *Walk* line decides which tiers get a walkthrough.

| Tier | For | Review | Budget |
|---|---|---|---|
| **deep** | the product's heart (the logic the product exists for), money, data integrity, anything hard to undo | every reviewer the repo has, plus a human reads the diff | set per unit, generous |
| **standard** | most code | the repo's normal review | ~1 h |
| **light** | plumbing, glue, config, copy, UI polish | security and infrastructure only; code quality is not policed | ~30 min |

**Walkthrough:** the card's *Walk* line sets it. *deep units* walks deep units only; *deep + standard* adds standard units; *all* walks every unit, light ones included. A unit outside the walk has each open design choice recorded as a Q during the code plan, answered in the grill.

**Security floor:** every tier checks auth, secrets, permissions, public exposure and infrastructure blast radius. A light unit that opens a bucket, a port or a credential gets a full-depth review of that part; only its code quality is reviewed lightly.

**Choosing a tier:** ask *"if this is wrong, who notices, and how bad is it?"* Users or data are harmed → deep. A developer notices and fixes it → standard. Nobody much notices → light. The product heart named on the card is deep by default.

**HITL / AFK is a separate axis.** HITL means a human must decide or act *during the build* (a design review, a credential, a manual step). A deep unit can be AFK; its human involvement happens at review.

**Tripwire:** a review running past 2× its budget means something upstream is wrong: the unit is too big, the design is unclear, or the tier is wrong. Stop and report it instead of pushing through.
