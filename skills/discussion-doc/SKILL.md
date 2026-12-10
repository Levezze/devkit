---
name: discussion-doc
description: "Write a discussion up as a document the user reads beside the chat, with one level or several, stable indexes, dates and links, then point into it from the conversation. Use when the user asks to write something up, to read along, or to put it in a doc; and when a planning or other skill writes its documents through it."
---

# Discussion document

Every `../` path below is relative to this skill's **real** directory: resolve it with `realpath` first, since an installed skill is a symlink into the devkit checkout.

When a discussion has more material than a chat can hold, put the material in a document the user opens beside the conversation (an IDE pane, a file viewer, another window) and keep the chat short. The document holds the explanations, diagrams, pseudocode and options. The conversation points into it by index.

It works on its own: in any conversation, with no plan folder and no other skill, a single level is a complete discussion document. Other skills use it too. The planners write their documents this way, and `pseudocode`, `grilling` or `diagnosing-bugs` write into one when it is open.

A discussion document is a **dated record of the discussion**: the thinking, the options and what was decided. It does not document the system as built. While the work runs it stays live (a planner's documents are edited until the plan is archived); once the work has moved on, nobody goes back to edit it. A later documentation pass can mine it. Read one that way: code, tests, guides and ADRs are current truth. A live plan records intent, and its README §0.1 and §0.3 say what is built. Anything under an `_archive/` folder is history: leave it out of searches for current behavior, and check it against the code before taking it as fact.

## Where it lives

- **A calling skill** names the folder (the planners use their plan folder).
- **The user** names a place: use it.
- **Otherwise**, one folder per discussion: `docs/discussions/<slug>/` in the repo's main checkout, never in a worktree, matching an existing docs layout if the repo has one, or `./<slug>/` outside a repo. A standalone doc is never committed, so a worktree removed after its merge would take the only copy with it. Find the main checkout the way `setup-project` step 1, item 2 does (the common dir's parent, only when the common dir ends in `/.git` and the repository isn't bare). A submodule's own checkout is a home too, when three checks hold: its `git rev-parse --path-format=absolute --git-dir` equals its `--git-common-dir`; `git rev-parse --show-superproject-working-tree` prints a path; and that path is its superproject's main checkout, the one the rule finds when run there, the same path and not merely a checkout that has one. A superproject that is itself a submodule passes the third check only by this submodule rule in turn. A submodule inside a superproject's linked worktree passes the first two checks and fails the third: it goes when that worktree goes. Any other layout (a bare repository with worktrees, a separate git dir, a worktree of a submodule, a submodule in a superproject's worktree) has no safe home: ask the user where the doc goes.

**An unrelated topic.** When the session is in a worktree or on a branch whose work has nothing to do with the topic, say so in one line, naming that work, and ask whether to start a new session for the discussion.

A place the caller or the user names is the folder itself, with no `<slug>/` added.

**Local by default.** A standalone discussion doc (no calling skill) is a working record, never committed: before its first write, keep its folder out of git through the repository's own exclude file (`git rev-parse --git-path info/exclude`; in a submodule `.git` is a file, not a folder), with the exclude block of the planner's [`opening.md`](../../share/planner/opening.md) §4 *Ignore it first* (installed at `~/.config/devkit/share/planner/opening.md`), with the folder's path, ending in `/`, in place of `*.map.md`, and check it is ignored before writing. Outside a repo it needs nothing. A place the user names follows the user's choice: they say whether it is committed. A calling skill's documents follow that skill (a planner commits its plan folder).

**Folded into a plan.** When a planner starts from a discussion doc, it folds the doc in: its settled points go into the PRD and README §0.5, its open points into §0.6, and the transcript's context line names it. The plan's own files are the discussion from then on; the local doc is left for the user and never committed.

**Link it.** Every time you create a document, update one the user is reading, or ask them to read one, link it in the chat as a clickable markdown link with its absolute path, `[name](/abs/path/to/file.md)`, outside any code block: a path inside a code block or a card can't be clicked, so a card is followed by a line of links.

## Levels

Start with **one document**. A new topic goes in it as a new section. Add a level only when a part needs more detail than a reader of this document wants: a long pseudocode walk, an exploration, alternatives compared at length, a trace through the code. A short snippet or diagram stays where it is. Move that detail into a document one level down. The document above keeps a short summary of it, a link down, and one or more diagrams of how the parts interact.

Levels run from broad to detailed. In planning they are often project → feature → implementation, but the topic decides how many there are and what each holds.

## Index

Every section has an index: the **document's key**, then the section number. `2a.3` is section 3 of document `2a`.

- The key's number is the level: `1` is the broadest. A letter tells apart documents at the same level: `2a`, `2b`, `3a`. A single-level discussion is document `1`, with sections `1.1`, `1.2`, …. The first document at a level may go without its letter; a second one there takes `b`, and the first keeps its key.
- A level added below takes new keys. A level added above, when the discussion turns out to belong to something broader, takes `0`, and the documents below add it to their `Up:` line. Only one level can be added above: a discussion that turns out to need more above `0` becomes part of a new discussion, whose lowest document links down to this one. Nothing already cited moves.
- Headings carry the index: `## 2a.3 Upload retries`, `### 2a.3.1 Backoff`.
- **Never renumber.** A new section takes the number after the highest ever used in that document, even if it sits earlier on the page. A removed section keeps its heading as `## 2a.4 (removed: <why>)`, so old citations still resolve. Renaming changes the text, never the index.
- Across files or repos, cite the file as well as the index: `2a-upload.md 2a.3`.

Files are named `<key>-<name>.md`, with a short name for the topic: `1-overview.md`, `2a-upload.md`. Once a file is cited, its name stays, even if the title changes.

A calling skill may keep its own keys. The planners keep §0 README, §1 PRD, §2 destination, §3.n design and §4.n walkthrough: each is a document key in this sense, and their sections are never renumbered either. A document below one of their §s takes that § plus a letter (`§3.2.4a`).

## Links

Each document's header links **up** to its parent and **down** to its children, so a human or an agent in any document can recover the context around it. Inside a section, link down wherever a reader might want more.

Use relative paths when the documents sit on the same disk in a known layout, for example a project document at a workspace root and feature documents inside its repos. When the other document lives in a repo that isn't checked out beside this one, write `<repo>:<path>` as plain code, never as a link target: a markdown viewer reads `<repo>:` as a URL scheme.

## Dates

Every document and every section shows when it last changed:

- the header's `Updated: YYYY-MM-DD` line;
- an italic `*updated YYYY-MM-DD*` line directly under each `##` heading. A `###` subsection shares its section's date. A *revised from* note, when a skill adds one, shares that line.

Take the date from `date`, and update it whenever the section changes. Dates go on their own line, never in the heading text: other tools read headings.

## Readable by default

- **Short prose.** A few sentences per idea, then a list or table when there are several items.
- **Diagrams in mermaid**, top-down, one idea per diagram. Under each, one plain line saying what it shows, for viewers that don't render mermaid.
- **Pseudocode and snippets short**, in fenced blocks with a language tag.
- **Real code is linked, not pasted:** `path:line` or a file link. Pasted code goes stale and can't be committed safely. A skill whose documents stay local, like the planners' context maps, may paste excerpts.
- **Tables for comparisons**: options against criteria.

The template is [`template.md`](template.md).

## In the conversation

Once a document is open, it holds the material and the chat stays short:

1. Put explanations, findings, diagrams and options **in the document**, not in the chat.
2. In the message, name what changed by index: `wrote 1.4–1.6, revised 2a.2`.
3. When you explain something or ask a question, cite the index of the section it concerns and quote the few lines you mean, at most three lines or sentences, in a blockquote, so the user finds the spot in the side panel:

   > **1.3** — *Retries stop after three attempts; the fourth goes to the dead-letter queue.*

   Q-3: should the dead-letter queue alert?

4. Record each question in the document's open questions too, with the index it concerns. Question IDs count across the whole discussion (`Q-1`, `Q-2`, … in whichever document they sit), so `Q-3` names one question. A question that needs more than a few lines of context gets a section in the document; the chat cites it.

Other skills keep their own question format (a grill's rounds, a planner's Q-ids) and add the citation and the quote.
