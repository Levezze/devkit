# The project plan's form

Keep the headings, and leave out what a small project doesn't need. The sections are numbered as `/discussion-doc` says, with the document's key `0`, since feature plans sit below it. Dates come from `date`.

```markdown
# <Project>

Updated: <YYYY-MM-DD>
Stage: <idea | proof | first users | growing | kept>, since <date>. Next stage when: <what proves it>
Down: <a link to each live feature plan>

## 0.1 What it is for
<who it is for, what bothers them today, what is different once this exists. Five lines at most.>
It is not: <what it leaves out on purpose>
We stop if: <what would end it>

## 0.2 The parts
<one diagram, then a line for each part: what it is responsible for, what it is built with, who owns the contract>

## 0.3 Features
| Feature | For whom, and what changes for them | When | Plan | State |
|---|---|---|---|---|
| <name> | <one line> | Now | <link, or "none yet"> | <one line, copied from its plan> |

## 0.4 Not clear yet
- <the question as loosely as you can put it today, and what would make it clearer>

## 0.5 Out
- <what, and why not>

## 0.6 Dates and people
- <a date the user gave, and what depends on it>
- <who decides, who builds which part, who looks after it once it runs>

## 0.7 Decisions
| ID | Decision | Why | Date | ADR |
|---|---|---|---|---|
| D-1 | | | | |

## 0.8 Open questions
| ID | Question | Your suggestion | Status |
|---|---|---|---|
| Q-1 | | | open / assumed: … / → D-n |

## 0.9 What changed
- <date>: <what, and why>
```

- A feature's plan cites a decision here as `project D-1`, since it has a D-1 of its own.
- The *State* column is a copy, for reading. The feature's own plan and the merged PRs are what counts.
- Weak spots, passwords and anything else private stay out. The security plan has its own place (`/plan:security`).
