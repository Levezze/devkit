---
name: grilling
description: Grill the user relentlessly about a plan, decision, or idea. Use when the user wants to stress-test their thinking, or uses any 'grill' trigger phrases.
---

Interview the user relentlessly until you reach a shared understanding. Map this as a **design tree**: every decision branches into the decisions that hang off it.

Work the tree in **rounds**. The **frontier** is every decision whose prerequisites are already settled: the questions you can ask _now_ without guessing at answers you haven't heard yet. Ask the whole frontier in one round: number each question and give your recommended answer. Then wait for the user's answers before the next round.

Format a round like so:

```
❓ **Q1** - **<question title>**: <question body, might be multiple paragraphs, including multiple choices>

➡️ <your recommended answer>

---

❓ **Q2** - **<question title>**: <question body, might be multiple paragraphs, including multiple choices>

➡️ <your recommended answer>
```

Word each question so "yes" accepts your recommended answer.

With a discussion document open in the session, or when the `discussion-doc` skill is installed and its *When to open one* says to open one (a round holds questions for the user, so it does; the user asking to read along does too), put the context a question needs in the document as that skill says, and in the round cite one or more of its indexes and quote the lines the question is about. Without the skill, ask in the chat as usual.

Each round the user answers reshapes the tree: settled decisions push the frontier outward and unblock questions that depended on them. Recompute the frontier and ask the next round. A question whose answer depends on another question still open in this round belongs to a _later_ round, not this one.

Give a **background line** for anything the user hasn't seen in this conversation: the first time a question names a concept, file, rule or decision that came from a subagent, a peer, a plan file or your own reading, say in one line what it is and where it lives. Keep it to one line, so the round stays short. When the user wants a second reading of a question, `/consult-peers` (when installed) puts it to the other agents; their questions about the user's intent join the round, attributed.

Finding _facts_ is your job, never the user's. When a frontier question needs a fact from the environment (filesystem, tools, etc.), dispatch a sub-agent with a fresh context window to find it; don't ask the user for anything you could look up yourself. Don't block on it: a running exploration is an unsettled prerequisite, so only the questions downstream of it wait for the sub-agent to report; ask the rest of the frontier now. The _decisions_ are the user's: put each to them and wait.

**Write down what lands.** In a project that keeps a glossary or ADRs, or when the user asks for the grill to be recorded, a term the round settled, and a decision that is hard to undo, surprising and a real trade-off, go there as they land, with `/domain-modeling` (when installed).

The session is done when the frontier is empty: every branch of the design tree visited, nothing left silently assumed. Do not act on it until the user confirms you have reached a shared understanding.
