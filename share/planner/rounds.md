# Rounds

How topics turn into questions and answers, how each round is recorded, and how a later step revises an earlier one.

## Format

Ask the whole **frontier** in one message: every open question whose prerequisites are already settled. Number each with the next free Q-id and give your recommendation:

```
❓ **Q-7** — **<title>**: <question, with the options if there are any>

➡️ <your recommended answer, and why in one line>
```

**Link every document.** Each document you write, update or ask the user to read is linked in the chat as a clickable markdown link with its absolute path, `[name](/abs/path/to/file.md)`, outside any code block: on creation, when a round or card cites it, and in the close report. A path inside a code block or a card can't be clicked, so a card is followed by a line of links.

The material behind a round goes in the plan documents, not the message: a question about something written there cites its § (one or more) and quotes the lines it concerns, at most three, as [`discussion-doc`](../../skills/discussion-doc/SKILL.md) *In the conversation* says.

A question that depends on another question still open in the same round waits for the next round. A question keeps its Q-id once answered; it is marked `→ D-n` in README §0.6 and the decision moves to §0.5.

When a planner says to grill with `grilling`, that skill drives the questioning and this file still governs the IDs, the transcript and the bounds.

## Transcript

Append every round to `<plan>/transcript.md` **as soon as the user answers**, before acting on the answer. Before a plan folder exists, the opening's rounds go to the `transcript.md` beside its discussion doc ([`opening.md`](opening.md) *Written down from the first step*), which becomes the plan's transcript when the card is approved. It cannot be rebuilt after the conversation is compacted, so a round that isn't written down is lost.

```markdown
## R-<n> · <YYYY-MM-DD HH:MM from `date`> · <skill> · <step>

### Asked
<the round message exactly as sent>

### Answered
<the user's reply exactly as written>

### Result
Q-3 → D-5 · Q-4 → P-1 · Q-5 open
```

Verbatim means verbatim: no summarising, no tidying, except for [`plan-folder.md`](plan-folder.md) *Never in a plan file*, which applies to both Asked and Answered. A link to a file on this machine is the other change: its absolute path is written relative to the transcript's own folder, so the link opens from there, or as `[redacted]` when the file is outside the repository, since the transcript is committed and a home directory names the user. The other exception is a context map, which stays local: where a round quotes one, the transcript records the map's file and `path:line` reference and the decision, never the excerpt. The pause's questions and answers are a round too. Between rounds, add one line per event: `> <YYYY-MM-DD HH:MM> wrote prd.md §1.1–§1.5` or `> … revised §3.2.4 from §4.2.3`.

## ADRs

When an answer becomes a D-n, apply the ADR bar from `domain-modeling`'s [`ADR-FORMAT.md`](../../skills/domain-modeling/ADR-FORMAT.md): hard to reverse, surprising without context, and the result of a real trade-off, all three. A decision that meets it is marked `ADR: yes` in its §0.5 `ADR` cell, and the round says so in one line with the reason, so the user sees the mark and can object. Most decisions don't meet it; leave their cell empty. The ADR itself is written later, by the PR that builds the decision, from the D as it stands then: `plan-implementation` step 1 gives that slice a unit for it.

## Bounds

- **Stay on the step's topic list.** A good question that belongs to a **later** step goes on that step's list. One that belongs to an **earlier** step (usually surfaced by code facts or a cold read) is asked now, and its answer is applied by *Going back*.
- **Depth limit: three rounds per topic.** Still open after three → park it as `P-n` in README §0.7, with one line on why and what would unblock it. Parking is a legitimate outcome.
- **Facts are your job, decisions are the user's.** Look up anything on disk or on the web (in Claude Code, with a research subagent). Put only real choices to the user.
- **A background line for anything the user hasn't seen.** The first time a round, question or summary names a concept, file, rule or decision the user hasn't seen in this conversation (from a peer consult, a subagent, a plan file or your own survey), give it one line: what it is and where it lives. One line, not an essay; the round stays short.
- **A second reading.** When the user asks for one, or a decision turns on how a judgment reads, `/consult-peers` (when installed) puts it to the other agents first; the questions they raise about the user's intent join the round, attributed.
- **User shorthands:** *"your call"* makes your recommendation the decision, recorded as `D-n (agent's call)`. *"park"* creates a `P-n`. *"skip"* marks the topic N/A with a reason.

## Going back

A later step may overturn an earlier one; the walkthrough regularly does this to the code plan, and a slice design regularly does it to the PRD.

1. Edit each affected section in place. On the date line under its heading, update the date and add *revised from <§4.2.3 | Q-9 | cold read> — <one-line reason, D-n>*: `*updated 2026-12-07 · revised from §4.2.3 — <reason>, D-12*`.
2. Keep every § number ([`numbering.md`](numbering.md)).
3. If the change overturns a decision, strike through the old D's row in README §0.5 and add *superseded by D-n*.
4. Log one event line in the transcript per revision, listing every § it touched.
5. List those §s on the next checkpoint card's *Revised* line.

## Cold read and checkpoint

After each document the planner's SKILL.md names:

1. **Cold read.** Give a reader with no conversation history only the plan folder, the step's topic list, and the instruction *"List what a reader cannot act on: ambiguous, contradictory or missing. Cite the §."* In Claude Code that reader is a fresh subagent; elsewhere, re-read the folder yourself as if new to it, before looking back at the conversation. Fix a finding now, or turn it into a Q for the next round.
2. **Checkpoint card.** Update README §0.1, then show:

```
CHECKPOINT  <slug> · <document> written                              <date>
─────────────────────────────────────────────────────────────────────────────
Written    <file: §range; file: §range>
Decided    <this step's D-ids | none>     Parked  <P-ids | none>
Open       <all open Q-ids | none>         Cold read  <n → Q-ids | clean>
Revised    <earlier §s edited this step | none>
Next       ✅ <next step>   ❌ stop (resume later)
```

With estimates on, add the *Timeline* line from [`estimation.md`](estimation.md) above *Next*. The user's reply is the sign-off: record it in `transcript.md` as a round; `✅` signs off, `❌ stop` does not.
