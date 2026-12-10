> **Archived 2026-12-09** — history, not current. Current: [`skills/discussion-doc/SKILL.md`](../../../../skills/discussion-doc/SKILL.md)

# Handoff: a standalone "discussion document" format skill, used by the plan skills and usable on its own → devkit

**From:** a `/plan-feature` session in a product repo (multi-repo workspace)
**Date:** 2026-12-06
**Related:** none yet. This handoff came out of a live planning session.

## Context

While running `/plan-feature` on a real multi-repo feature, the user wanted to plan with the plan documents open in a side panel: an IDE pane, an agent app's file viewer, or a separate window. The agent would put explorations, diagrams and pseudocode into the documents and keep the chat short. Each question would point at an index, such as "look at 2.1.3", quote the relevant lines, and ask. The user wants **one skill that owns how these documents are written**. It must stand on its own rather than be tied to the planning skills.

- **Standalone use.** The user can ask any agent to talk something through with them and write it up in this format, so the two can read it side by side and discuss it in depth. No plan, slice or devkit workflow has to be involved.
- **Planning use.** The planning skills use this skill to explain their thinking, lay out the plan, and ask their questions. They defer to it instead of repeating format rules in each of them.

The working model is the same either way: the document holds the material, and the conversation points into it by index.

In planning, these documents record **the planning and design process**: project → feature → implementation. In standalone use, they record whatever is being discussed. In neither case are they a documentation pass describing a system as built. Once a phase is planned and implemented, nobody is expected to go back and edit these documents. They stay as a dated record that a later documentation pass can mine.

## Current state (our side, as a consumer of devkit)

What we saw using the planners today:

- The plan folder and its files exist: README, PRD, slice, design, walkthrough and transcript. Sections carry stable § numbers whose first digit is the **file type**: §0 README, §1 PRD, §2 destination, §3 design, §4 walkthrough.
- The files read as **records**: decision tables, ID lists, the verbatim transcript. The readable material lives elsewhere: diagrams and code excerpts in the context map (which stays local and is never committed), or posted straight into the chat. The chat fills up, and the user scrolls back to find things.
- Format rules are spread across `share/planner/*.md`, the templates, and each skill's SKILL.md (numbering, rounds, plan-folder layout, the PRD template). A change to "how a plan document looks" means editing several files and keeping them in sync.
- A plan is one folder. There is no tier above a feature for a workspace-level project. Plans don't link up to a parent or down to children, so an agent working in a slice can't walk upward for context.
- Sections don't record when they were last updated.

## What we're changing (our side)

Nothing in devkit. In our own planning session we'll start using the working style by hand: findings go into the PRD and design docs, and every question cites a § and quotes it.

## What we need from you

A single skill whose only job is **how these documents are written and used in conversation**. It has two consumers, and both are first-class:

- **A person, directly.** "Let's talk about X; write it up so I can read along." The skill alone must be enough: no plan folder, no planner state, no devkit workflow required.
- **Other skills.** The planning skills (`plan-feature`, `plan-implementation`, `pseudocode`, `implement`, and the shared planner files) use it to explain themselves, present plans and ask questions. They point at it rather than restate its rules. Other skills, such as a grill, a diagnosis or a review, might use it too.

What we need it to cover:

1. **A level system: macro to micro, as deep as the topic needs.** A surface-level discussion can be a single level, one document, and still gets the full format: template, indexing, dates, and the chat pointing into it. More levels appear only when the material calls for them. In planning, the user named three levels, project, feature and implementation, and asked that the system have a logic that always applies without being rigid. Each lower level holds the detail; for example, `plan-implementation`'s pseudocode and explorations land in a lower-level document. The level above summarizes it and gives one or more easily readable diagrams of how the parts interact.
2. **Indexing that shows depth.** The user's idea is that the first number of an index is the document's level: everything in a level-2 document starts at `2.`. Anyone seeing an index then knows which file it lives in and roughly how technical it is. Indexes must stay unique across sibling documents at the same level. The user accepted adding a short per-document prefix to handle that.
3. **Links both ways.** A higher document points down to the lower ones wherever a reader might want more. A lower one points up to its parent, so agents and humans can always recover the surrounding context. This has to work when levels live in different places, for example a project plan at the workspace level and feature plans inside individual repos.
4. **Dates everywhere.** Every document, and every part of it, shows when it was last updated. A later documentation pass can then judge how fresh each part is at a glance.
5. **A fixed template per level**, so documents are never shaped at random: naming convention, section order, indexing, where diagrams go, where pseudocode goes.
6. **Readable by default.** Mermaid diagrams, short syntax-highlighted pseudocode or snippets, and short prose. When something real needs referencing, use a file link or `path:line`, not a pasted excerpt of current code.
7. **Chat conventions for any session using a document.** Content goes into the document. When the agent says something, explains something or asks a question, it names the index and quotes the few lines in question, so the user can find the spot in the side panel or wherever the document is open.

## Why

Planning big work produces too much material for a chat. Today it either goes unread because the conversation moves on, or it floods the chat and gets lost in scrollback. A document open beside the conversation, with stable indexes the agent can cite, lets the user read at the depth they choose and answer questions in context. Putting the format in one skill means changing it in one place.

## Our constraints

- Must work with no planning context at all, and with a single level.
- Must work for multi-repo work where levels live in different repos or directories.
- Must keep existing plan folders readable. We have a plan in progress under the current numbering, and whether it migrates or stays as it is is your call.
- Indexes, once given, are cited in transcripts, commits and PRs, so they must stay stable.
- Must render acceptably in common side-panel viewers. Whether every viewer renders mermaid is unverified.

## Not our place

- The skill's name, and whether it's a skill, a `share/` reference, or both.
- How the level numbering maps onto, or replaces, today's §0–§4 file-type numbering, and whether README, PRD and design are renamed, merged or kept.
- How the existing skills are refactored to defer to it, and in what order.
- How dates are stored and kept current (per section, per document, automatic or manual).
- Whether the context map's role changes.
- Migration of existing plans, and tests or validation on your side.

## Open questions for you

- Where does a standalone document live when there is no plan folder: a default location, the repo the session runs in, or wherever the user says?
- How does the agent decide to add a level mid-discussion, and what happens to indexes already cited when a single-level document grows a second level?
- Is "level = first index digit" compatible with the existing never-renumber rule and the ID scheme (US-n, D-n, Q-n, S-n, U-n.u), or does the scheme need a different anchor?
- Where does the project level live for multi-repo work: a workspace root that may not be a git repo, a shared docs repo, or something else?
- Do the decision log and transcript stay as appendices to the readable documents, or as separate files the readable ones link to?
- Should cold-read and checkpoint cards also cite indexes in the new format?
- Fallback for viewers that don't render mermaid?

## How to reach us

This originated in a `/plan-feature` session in another workspace. The user carries the context between sessions, so ask them directly.
