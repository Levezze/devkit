# Opening

The shared start of both planners, `plan-feature` and `plan-implementation`. It runs **once per plan**: a short intent grill, a context map, then a pause where the user reads the map and asks before the second grill. A slice that arrives from `plan-feature` already has its intent in `prd.md`, so it skips to [4. Context map](#4-context-map) with a micro map. Switching planners partway never repeats a step: see [*Switching planners*](#switching-planners).

**Written down from the first step.** The plan folder waits for the card, which decides where it goes, but the opening's material doesn't wait: from step 1, write it into the discussion doc already open in this conversation (a consult's, or one the user points at), else into a new standalone one ([`discussion-doc`](../../skills/discussion-doc/SKILL.md) *When to open one* and *Where it lives*, `docs/discussions/<slug>/`, kept local), with the survey's findings, the scale round and its recommendations, the card, and anything discussed while the card waits, and append each round verbatim to a `transcript.md` beside it ([`rounds.md`](rounds.md) *Transcript*). Questions cite its indexes and take its next free Q-ids, since IDs count across the whole discussion. One discussion keeps one standalone document: never open a second standalone one for it, though a document a level down, as *Levels* in `discussion-doc` says, is part of it. A new plan starts its own. When the user approves the card, it is folded into the plan (step 2). A slice that arrives from `plan-feature` already has its plan folder and writes there.

This file lives in devkit's `share/planner/`, installed at `~/.config/devkit/share/planner/`. `plan-implementation` and `plan-feature` read it as `../../share/planner/opening.md`, relative to their real directory (resolve it with `realpath`: an installed skill is a symlink into the devkit checkout, where `share/` sits beside `skills/`).

## 1. Orient (facts are your job)

Look these up before asking anything. A question whose answer is on disk wastes a round.

- **Does it already exist?** Survey the current state per likely repo: relevant code, data, contracts, tests, recent PRs. Partial or complete support changes the scope, so the survey comes **before** the scale questions. In Claude Code, dispatch one research subagent per repo in parallel; elsewhere, survey each repo yourself in turn.
- **Where the plan lives:** follow [`plan-folder.md`](plan-folder.md). The result is a proposed folder plus the reason.
- **Existing plan:** if a plan with this slug already exists there, offer `resume` instead ([`resume.md`](resume.md)).
- **A project plan:** when the plans folder holds a `project.md` (`/plan:project`), read it first: its purpose, its *Out* list and its decisions hold here too. The new README links it in an `Up:` line.
- **A discussion doc to start from:** when the user points at one, the opening writes into it (above), and it is folded into the plan when the card is approved (step 2), as [`discussion-doc`](../../skills/discussion-doc/SKILL.md) *Folded into a plan* says.
- **Conventions:** each repo's `CLAUDE.md` / `AGENTS.md`.
- **Product heart:** the logic the repo exists for. This becomes the proposed deep review tier ([`review-tiers.md`](review-tiers.md)).

If the survey changes what the idea means (for example, half of it has already shipped), say so in one paragraph before the scale questions.

## 2. Scale questions and start card

Ask one round in the [`rounds.md`](rounds.md) format, four questions at most with the next free Q-ids (Q-1 to Q-4 in a new discussion), each with your recommendation:

1. **Type** — feature, architecture, refactor, migration, or other. This names the folder (`features/`, `architecture/`, `refactors/`, `migrations/`, or the plural of what the user says).
2. **Repos** — which repos this touches.
3. **Due** — the date the Now work must ship by, or none.
4. **Slice** — one slice, or several?

Pick a **size** and the route it implies. When the size says the other planner, recommend switching before the card; the user decides.

| Size | Looks like | Route | Walkthrough covers |
|---|---|---|---|
| S | one module, one repo | `plan-implementation` | deep units |
| M | a few modules, one slice | `plan-implementation` | deep units |
| L | several slices, or several repos | `plan-feature` | deep + standard |
| XL | foggy, architectural, built over months | `plan-feature`, XL mode | deep + standard |

Then look up the three settings the card shows. Each uses the same hook:

```
Run: ~/.config/devkit/bin/devkit-config <section>
- Instructions printed → follow them exactly; they replace the default.
- `# source: default` and nothing else → use the default.
- A body of `none` → switched off by config; skip what the section drives.
- Exit 2, or any other failure (a missing resolver exits 127) → stop and show the error. A missing resolver means devkit's installer has not run with these skills.
```

Run every lookup from the repo that owns the work ([`plan-folder.md`](plan-folder.md) step 4), not from a docs repo elsewhere; if that repo can't be found, stop and ask.

- `docs` → the *Docs* line. Default: the detection in [`plan-folder.md`](plan-folder.md). `none`: no plan folder ([`plan-folder.md`](plan-folder.md)).
- `tracking` → the *Tracking* line. Default: none, the plan folder's README §0.1 is the status.
- `publish` → the *Publish* line. Default: nothing leaves the plan folder.

Show the start card **exactly in this format**: every line present, in this order, with only the `<values>` changing. A value that doesn't fit continues on the next line, indented to the value column. Ask the user to approve it or edit specific lines.

```
PLAN  <slug>                          <type> · size <S|M|L|XL> (<guess|ok>)
─────────────────────────────────────────────────────────────────────────────
Route      <plan-implementation | plan-feature | plan-feature XL>
Due        <YYYY-MM-DD | none>
Repos      <repo-a>, <repo-b>                   (from: <request | survey>)
Exists     <nothing yet | what the survey found, one line>

Docs       <plan folder>   (<config | detected: reason>) · alt: <second option>
Tracking   <none | one line from config>
Publish    <plan folder only | one line from config>
Review     deep: <proposed heart> · standard: rest · light: <plumbing, copy>
           security floor on every tier
Walk       <deep units | deep + standard | all>
Estimates  <off | on: days, buffer, actuals>

Ends when  <the planner's end condition, from its SKILL.md>
```

*Estimates* is off unless the user asks for day estimates; when on, follow [`estimation.md`](estimation.md).

When the user approves the card:

- The card's values become **D-1 onward**. Later edits to the card are new Ds.
- With `docs: none`, create no plan folder: [`plan-folder.md`](plan-folder.md) says where the documents go instead. Otherwise create the plan folder with `README.md` from [`plan-implementation/templates/`](../../skills/plan-implementation/templates/), and move the opening's `transcript.md` into it as the plan's transcript, under the template's header (from the template alone when there is none), rewriting its relative links for the new folder; it already holds the scale round ([`rounds.md`](rounds.md)). Copy the card into README §0.2, under [`plan-folder.md`](plan-folder.md) *Never in a plan file*. Fold the opening's discussion doc in as [`discussion-doc`](../../skills/discussion-doc/SKILL.md) *Folded into a plan* says: its open questions keep their Q-ids in §0.6, so the questions already cited in the chat still resolve. With `docs: none`, the same goes into the scratch folder.
- A docs folder outside the current repo counts as confirmed. Committing or pushing in any repo is not implied: it follows that repo's workflow, and the user says when.
- Tracking is configured → create the tracker view now ([`views.md`](views.md)).

### Switching planners

Before the card, recommending the other planner costs nothing: the user switches and this opening carries on under it. After the card, a switch (the intent grill or the map shows one slice is really several, or the reverse) keeps everything already done:

1. Record a D that changes the card's *Route* and *Ends when* lines and rechecks, against the new route, the size in its header, its *Walk* scope and, when *Estimates* is on, the buffer's size% ([`estimation.md`](estimation.md) *Buffer*), keeping any value the user set on the card. Apply it to README §0.2.
2. Continue under the new planner from the **first opening step that has not run**. Nothing that ran is redone: the plan folder, card, transcript, `prd.md` §1.1–§1.5 and any map stay as written.
3. A map already shown in a pause counts as that planner's map, and the pause is never shown twice. Moving to `plan-feature` after a micro map, its full grill starts at go; moving to `plan-implementation` after the macro map, that map is the slice's map.
4. Moving to `plan-implementation`: the plan becomes one slice, `S1-<slug>`, in Now. Write its `slice.md` and roadmap row as `plan-implementation` §0 *Entered directly* says. Moving to `plan-feature`: an S1 already written (its `slice.md`, row, map and any tracker item) is the first draft that its step 3 revises or splits; S1 keeps its ID and new slices start at S2.

## 3. Intent grill (short)

One or two rounds, [`rounds.md`](rounds.md) format. Topics:

1. **Problem and why now** — what hurts today, for whom, and what triggers the work now.
2. **Who** — users affected, and who decides on scope and on "done".
3. **User stories** — `US-1`, `US-2`, …, each naming a real user, human or agent, and told from that user's side: *As <actor>, when <situation>, I want <behaviour>, so that <why>*. List the actors first, then each one's stories. The rule and its examples are in [`prd-template.md`](../../skills/write-a-prd/prd-template.md) *User stories*. IDs are stable from here on ([`numbering.md`](numbering.md)).
4. **Outcome** — what is observably different when it ships. At least one checkable criterion, citing the US-ids it proves.
5. **Scope** — in and out.

Write them into `prd.md` §1.1–§1.5 from [`prd-template.md`](../../skills/write-a-prd/prd-template.md), one or two lines per topic. `plan-feature` deepens this PRD later; `plan-implementation` keeps it short.

**Done when** every topic is settled (D), parked (P) or N/A with a reason, and §1.4 has at least one checkable criterion.

## 4. Context map

A **context map** shows the reader the code this plan touches, macro to micro, so they can ask informed questions before the second grill. It is a snapshot, so like the link library it is never committed.

- **Name:** `<plan>/<slug>.map.md` for the whole plan (macro), `<plan>/slices/S<n>-<name>/S<n>.map.md` for one slice (micro). `plan-implementation` entered directly writes only the micro map.
- **Always local.** A map never goes to a hosted docs service: its code excerpts would be published there. When the plan folder is hosted, write maps to the same layout under `docs/plans/<type>/<slug>/` in the repo that owns the work, and record that path in README §0.8 so the pause and resume find them.
- **Committed code only.** A map describes each repo at its `HEAD` commit. Uncommitted changes are not in it; if `git -C <repo> status --porcelain -- <areas>` shows any, list them under the map's *Gaps* and on the MAP card, so the reader knows what the map does not show.
- **Ignore it first.** Every write of a map, the first and every regeneration on resume, comes through here. In the repo that holds the **map** (`git -C <the map's nearest existing folder> rev-parse --show-toplevel`; for a hosted plan, the repo that owns the work), with the map's path relative to that repo's root:

  ```bash
  if ! git -C "<repo>" check-ignore -q -- "<map>"; then
    exclude="$(git -C "<repo>" rev-parse --path-format=absolute --git-path info/exclude)"
    mkdir -p "$(dirname "$exclude")"
    if [ -s "$exclude" ] && [ -n "$(tail -c 1 "$exclude")" ]; then printf '\n' >> "$exclude"; fi
    grep -qxF '*.map.md' "$exclude" 2>/dev/null || printf '*.map.md\n' >> "$exclude"
  fi
  git -C "<repo>" check-ignore -q -- "<map>"   # must succeed before writing
  ```

  The last line must succeed before the map is written; if it fails (a negated rule elsewhere wins, say), stop and show the user. If you added the line, tell the user which exclude file you changed. A map outside any git repo needs nothing.
- **Content:** follow [`templates/context-map.md`](../../skills/plan-implementation/templates/context-map.md). A map pastes code excerpts, which is why it stays local; it is the one plan document exempt from [`discussion-doc`](../../skills/discussion-doc/SKILL.md)'s *link, don't paste*. Line 1 is the local marker alone, so `devkit-config --doctor` flags a map that ever stops being ignored; line 2 stamps every repo's commit (`<repo>@<short sha>`).
- In Claude Code, research subagents can gather per-repo facts in parallel; you write the map.

## 5. Pause (read and ask)

Stop and hand the map to the user:

```
MAP  <slug> · <macro | S<n> micro>                                   <date>
─────────────────────────────────────────────────────────────────────────────
Read       <map path>
Covers     <areas, one line>
Gaps       <what surprised you, one line | none>
Next       ask anything about the map · say "go" for the <full grill | code plan>
```

Then a link line, since the card's path can't be clicked: `[<map file>](/abs/path/to/<map file>)`, plus any other document the pause asks the user to read.

Answer the user's questions from the code, citing files. Each question that turns out to be a decision becomes a Q for the next round. Append the exchange to the transcript like any round.

**Done when** the user says go. Silence is not a go; the pause has no timeout.
