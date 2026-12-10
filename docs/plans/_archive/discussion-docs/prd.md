> **Archived 2026-12-09** — history, not current. Current: [`skills/discussion-doc/SKILL.md`](../../../../skills/discussion-doc/SKILL.md)

# Discussion documents — PRD

Updated: 2026-12-07

## §1.1 Problem and why now
*updated 2026-12-07*

Big discussions produce more material than a chat can hold. It either scrolls away unread or floods the conversation. The planners' documents read as records (decision tables, ID lists), so the readable material ends up in the chat or in local context maps. The format rules are spread over `share/planner/*.md`, the templates and each planner's SKILL.md. Product repos are planning with this working style by hand right now.

## §1.2 Who
*updated 2026-12-07*

- **The developer** talks something through with an agent and reads the document in a side panel. They decide scope and "done".
- **The agent in the session** writes the document and points into it.
- **The planning skills** (`plan-feature`, `plan-implementation`, `pseudocode`, `implement`, the shared planner files) and other skills such as `grilling` and `diagnosing-bugs` use it.

## §1.3 User stories
*updated 2026-12-07*

- **US-1** — As the developer, partway through any conversation, I say "write this up" and the agent puts the material into a document with one or more levels, so I can read it beside the chat at the depth I choose.
- **US-2** — As the developer, when the agent explains something or asks a question, it names the index and quotes the few lines it means, so I find the spot in the side panel without scrolling the chat.
- **US-3** — As an agent picking up work in a lower document, I follow its link up to the parent, even when the parent lives in another repo, so I recover the surrounding context.
- **US-4** — As a later documentation pass, I see when each document and each section was last updated, so I can judge what is still fresh.
- **US-5** — As a planning skill, I take the document format from one skill instead of carrying my own rules, so a format change is made in one place.

## §1.4 Outcome
*updated 2026-12-07*

- `/discussion-doc` exists and works with no plan folder and a single level (US-1, US-2).
- Its rules cover levels, the `2a.3` index, links up and down across repos, per-section dates, the template, diagrams and pseudocode, and the chat convention (US-1–US-4).
- The planners' shared files point at it for those rules, and keep their §0–§4 numbers (US-5).
- Installing a planner or `pseudocode` also installs `discussion-doc`; `npm test` is green.

## §1.5 Scope
*updated 2026-12-07*

In: the new skill, pointer edits in `share/planner/`, the planner templates and SKILL.md files, `pseudocode`, `grilling`, `diagnosing-bugs`, the installer's prerequisites, README.

Out: renumbering the planner's §s or migrating existing plans; any parser or script; a new project-level planner.
