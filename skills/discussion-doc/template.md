# Discussion document template

One shape for every level. Copy the block below into `<key>-<name>.md`, replace the `<values>`, and drop the sections you don't need; a dropped number is never reused. The sections are a starting set, not fixed slots: a second topic takes the next number (`<key>.6`, wherever it sits on the page), with its own options and questions as `###` subsections under it, and `<key>.1` and `<key>.2` are updated to cover it. `<key>.1 Start here` is what the user reads first: what waits on them, every pending question linked to its section (the broadest document lists the whole discussion's), and any correction to an earlier chat message.

````markdown
# <key> <Title>

Updated: <YYYY-MM-DD>
Up: <[<parent key> <parent title>](<relative path>) | `<repo>:<path>` <parent key> <parent title> | none>
Down: <[<child key> <child title>](<relative path>) | `<repo>:<path>` <child key>, … | none>

<one or two sentences: what this document discusses and for whom>

## <key>.1 Start here
*updated <YYYY-MM-DD>*

Status: <where the discussion stands, and the next step>

| Q | Waits on you | Section |
|---|---|---|
| Q-<n> | <the question in a few words, or its answer once given> | [<index>](#<anchor>) |

<the gist a reader needs before anything else; at a higher level, a summary of each
document below, each with its link down. Corrections to earlier chat messages go here.>

## <key>.2 How it fits together
*updated <YYYY-MM-DD>*

```mermaid
flowchart TD
  A["<part>"] --> B["<part>"]
```

<one plain line saying what the diagram shows>

## <key>.3 <Topic>
*updated <YYYY-MM-DD>*

<short prose; real code linked as `path:line`, never pasted>

### <key>.3.1 <Detail>

```<language>
<short pseudocode or snippet>
```

## <key>.4 Options
*updated <YYYY-MM-DD>*

| Option | <criterion> | <criterion> |
|---|---|---|

## <key>.5 Open questions
*updated <YYYY-MM-DD>*

- **Q-<n>** (<indexes it concerns>): <question> Recommendation: <answer>
````

For a single-level discussion, `<key>` is `1`: sections `1.1`, `1.2`, …. For example, the first section of `1-overview.md`:

```markdown
## 1.1 Start here
*updated 2026-12-07*
```
