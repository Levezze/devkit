# Delegate spec — <task title>

> Fill this in BEFORE spawning the coder. If any section is vague, the task isn't ready to delegate.
> Write the filled copy to `/tmp/delegate-<slug>.md` and pass that path to the coder.

**Mode:** `--tdd` | `--spec`
**Design settled?** yes / no  ← if no, STOP: plan first, this skill is for transcription only.

## Files
- Change: `path` — <what changes at a high level>
- Create: `path` — <what it is>
- Delete: `path` — <why> (the coder deletes only files listed here)

## Contract (exact)
- Signatures / types / schema shapes the code must match:
  ```
  <paste exact signatures — e.g. function foo(x: T): U, or the Zod/DTO shape>
  ```

## Per-file edits (pseudo-diff or precise description; required in --spec, optional in --tdd)
- `path`:
  - <edit 1 — where, what, to what>
  - <edit 2>

## Do NOT touch
- <files / functions / tests the coder must leave alone>

## Tests (`--tdd` mode)
- Failing tests are at: `path` — the coder makes them green WITHOUT editing them.

## Acceptance criteria
- <observable condition 1 that means "done">
- <condition 2>

## Verification command
```
<exact build / test / lint invocation — the final gate, which the manager runs>
```
Per chunk (when split): a targeted command that covers only that chunk's tests. In sequential
`--tdd`, later chunks' tests are written just before those chunks are delegated, so they don't
exist yet while chunk 1 runs. Each handoff says whether the coder runs its chunk's command or
skips it (a parallel fan-out whose checks share build output or other resources skips).

## Chunks (if split)
1. <chunk 1 — files/scope> — depends on: none — verify: `<targeted command>`
2. <chunk 2> — depends on: chunk 1   ← dependent ⇒ sequential review
   (all independent ⇒ parallel fan-out)
