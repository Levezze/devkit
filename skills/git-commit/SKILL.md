---
name: git-commit
description: Git add and commit with conventional commit format. No AI watermarks.
disable-model-invocation: false
---

Use the git-master subagent to add and commit files with proper conventional commit format. Never uses AI watermarks or bot attributions. When git-master can't be dispatched, commit directly with the fallback below, which runs the same checks.

## Branch protection

NEVER commit directly to `main`, `master`, `demo`, `production` or the remote's default branch. If the current branch is one of these, STOP and ask the user to create or switch to a feature branch first. Only commit to protected branches if the user EXPLICITLY instructs you to.

## With git-master

Use it when your harness can dispatch it: in Claude Code, `git-master` appears in the Agent tool's list of agent types; in Cursor, `~/.cursor/agents/git-master.md` is installed. The git-master subagent will:
1. Check git status and diff to understand changes
2. **Verify current branch is NOT `main`, `master`, `demo`, `production` or the remote's default branch** — abort if it is
3. Detect project's commit convention
4. Add relevant files to staging area
5. Create atomic, focused commit with professional message (no watermarks)
6. Ensure the commit message explains the "why" and follows established patterns

## Without git-master

Codex and Antigravity have no agent to dispatch, a manual install can lack it, and a subagent can't always start another. Then commit yourself:

1. Read `git status --porcelain` and `git diff` to understand the changes, and `git log --oneline -10` for the project's commit convention.
2. Pick the files that belong to this commit; never stage everything by default. Write their paths, one per line, into a new file from `mktemp` with your file-writing tool (`<list>`). A name can come from a PR, so it never goes into a command line.
3. Write the message into another `mktemp` file (`<msg>`): conventional commit format, a subject in the project's style, and a body that explains why. No AI watermarks, `Co-Authored-By` lines for an AI, or bot attributions.
4. Run this as one call, from anywhere in the work tree: it moves to the repository root first, so write the paths as `git status --porcelain` prints them. It stops on a protected or default branch, a detached HEAD, a merge, cherry-pick, revert or rebase in progress, anything already staged, an empty message, an AI attribution in the message, or a changed path with a newline in its name, and otherwise commits exactly the listed files. The staged check and the newline scan fail closed: if git can't list what is staged or changed, or the scan itself fails, it stops rather than reading an empty answer as clean. The scan counts bytes in the C locale. Its scratch files (what is staged, what changed, the NUL-separated list) live in an owner-only `mktemp -d` directory, removed when the block exits on any path: the changed-path listing names files that have nothing to do with the commit. The default branch is the one of the branch's own remote, else of the only remote, else of `origin`; when it's unset locally the block asks the remote, and with remotes but no answer it stops. A failed add or commit unstages the listed paths again:

```bash
LIST="<list>"; MSG="<msg>"
W=$(mktemp -d) && trap 'rm -rf "$W"' EXIT || W=""
AI='claude|anthropic|codex|openai|chatgpt|gemini|antigravity|copilot|cursor|\[bot\]'
ROOT=$(git rev-parse --show-toplevel 2>/dev/null) && cd "$ROOT" || ROOT=""
BRANCH=$(git symbolic-ref --quiet HEAD 2>/dev/null) || BRANCH=""
BRANCH=${BRANCH#refs/heads/}
REMOTE=$(git config --get "branch.$BRANCH.remote" 2>/dev/null) || REMOTE=""
[ "$REMOTE" != . ] || REMOTE=""
if [ -z "$REMOTE" ]; then
  if [ "$(git remote | wc -l)" -eq 1 ]; then REMOTE=$(git remote)
  elif git remote get-url origin >/dev/null 2>&1; then REMOTE=origin
  fi
fi
DEFAULT=""
if [ -n "$REMOTE" ]; then
  DEFAULT=$(git symbolic-ref --quiet "refs/remotes/$REMOTE/HEAD" 2>/dev/null) || DEFAULT=""
  DEFAULT=${DEFAULT#"refs/remotes/$REMOTE/"}
  [ -n "$DEFAULT" ] || DEFAULT=$(git ls-remote --symref "$REMOTE" HEAD 2>/dev/null | awk '$1 == "ref:" && $3 == "HEAD" { sub("^refs/heads/", "", $2); print $2 }')
  [ -n "$DEFAULT" ] || DEFAULT="?"
elif [ -n "$(git remote)" ]; then DEFAULT="?"
fi
OP=""
for f in MERGE_HEAD CHERRY_PICK_HEAD REVERT_HEAD rebase-merge rebase-apply; do
  [ -z "$ROOT" ] || [ ! -e "$(git rev-parse --git-path "$f")" ] || OP="$OP $f"
done
if [ -z "$W" ]; then echo "STOP: cannot make a private scratch directory"
elif [ -z "$ROOT" ]; then echo "STOP: not inside a git work tree"
elif [ -z "$BRANCH" ]; then echo "STOP: detached HEAD, not on a branch"
elif [ "$BRANCH" = main ] || [ "$BRANCH" = master ] || [ "$BRANCH" = demo ] || [ "$BRANCH" = production ] || [ "$BRANCH" = "$DEFAULT" ]; then
  printf 'STOP: %s is protected; switch to a feature branch\n' "$BRANCH"
elif [ "$DEFAULT" = "?" ]; then printf "STOP: the remote's default branch is unknown (remote: %s)\n" "${REMOTE:-none chosen among several}"
elif [ -n "$OP" ]; then printf 'STOP: a git operation is in progress (%s); finish or abort it first\n' "${OP# }"
elif ! git diff --cached --name-only > "$W/staged"; then echo "STOP: cannot read what is staged"
elif [ -s "$W/staged" ]; then echo "STOP: something else is already staged:"; cat "$W/staged"
elif [ ! -s "$MSG" ]; then echo "STOP: the message is empty"
elif grep -qiE "^co-authored-by:.*($AI)|^[^a-z]*generated (with|by) .*($AI)" "$MSG"; then
  echo "STOP: the message carries an AI attribution; remove it"
elif [ ! -s "$LIST" ]; then echo "nothing to commit"
elif ! git ls-files -z --modified --deleted --others --exclude-standard > "$W/changed"; then echo "STOP: cannot list the changed paths"
elif ! { LC_ALL=C tr -cd '\n' < "$W/changed" > "$W/nl" && NLS=$(LC_ALL=C wc -c < "$W/nl"); }; then echo "STOP: cannot scan the changed paths' names"
elif ! [ "$NLS" -eq 0 ]; then
  echo "STOP: a changed path has a newline in its name, which the list can't hold; ask the user"
elif ! tr '\n' '\0' < "$LIST" > "$W/nul"; then echo "STOP: cannot write the NUL-separated list"
elif GIT_LITERAL_PATHSPECS=1 git add --pathspec-from-file="$W/nul" --pathspec-file-nul &&
     GIT_LITERAL_PATHSPECS=1 git commit -q --pathspec-from-file="$W/nul" --pathspec-file-nul -F "$MSG"; then
  git log --oneline -1
else
  GIT_LITERAL_PATHSPECS=1 git reset -q --pathspec-from-file="$W/nul" --pathspec-file-nul
  echo "STOP: git add or git commit failed; the listed paths are unstaged again"
fi
```

A `STOP` on a branch, or on an unknown default branch → ask the user, as **Branch protection** says. A `STOP` on an operation in progress, staged files or a newline in a path → ask the user about them. An empty message → write it and run the block again. A failed add or commit → read git's error above it (an ignored path or a hook, usually), fix the cause and run the block again. `nothing to commit` → report it and make no empty commit.

Additional details: $ARGUMENTS
