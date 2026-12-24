# Picking up an interrupted review

Read this when `/pr-review` was cut off and its run directory is still there, for example when the user pastes its path.

1. Check for `<run>/pr/CAPTURED` and `<run>/head/COPIED`. If either is missing, the inputs aren't whole: start a fresh review in a new run directory.
2. With both there, stay in this run directory and never run step 0 or step 4's copies again. The reviewers already used those bytes, and `Policy:` is their hash.
3. Step 4 was finished on a re-review only if `<run>/delta.diff` exists and `<run>/rubric.md` starts with the re-review paragraph, and on a first review with accepted findings only if `<run>/rubric.md` starts with theirs. Otherwise go on from "Now decide whether this is a re-review".
4. In `main.md`, `## Tier and peers` says which peers ran and where their transcripts are. Files under `## Files reviewed` are done; go on with the others. Audit the last one listed again, since the review may have stopped inside it.
5. A `<run>/security.md` that isn't whole (step 9) means the security check never finished: start it again.
6. Give the sub-agent the same `OUTPUT_FILE:` and tell it to read what is there and continue.
