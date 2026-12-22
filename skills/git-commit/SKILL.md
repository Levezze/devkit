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

1. Read `git status --porcelain=v1 -z --untracked-files=all --no-renames | tr '\0' '\n'` and `git diff` to understand the changes, and `git log --oneline -10` for the project's commit convention. That listing prints one changed file per line as `XY <path>`, paths from the repository root, names unquoted even with spaces or quotes in them, each file in an untracked directory on a line of its own, and a moved file as its two paths, each with its own status (` D` for the old name, ` A` for a new one added with `-N`).
2. Pick the files that belong to this commit; never stage everything by default. Write their paths, each copied whole from after the listing's three-character status (a file, never a directory), one per line, into a new file from `mktemp` with your file-writing tool (`<list>`). A name can come from a PR, so it never goes into a command line.
3. Write the message into another `mktemp` file (`<msg>`): conventional commit format, a subject in the project's style, and a body that explains why. No AI watermarks, `Co-Authored-By` lines for an AI, or bot attributions.
4. Run this as one call, from anywhere in the work tree: it moves to the repository root first, so write the paths as the listing prints them. It stops on a protected or default branch, a detached HEAD, a merge, cherry-pick, revert or rebase in progress (a multi-commit cherry-pick or revert counts until its sequence ends, even once a conflict's resolution is committed), anything already staged, an empty message, an AI attribution in the message, a changed path with a newline in its name, a listed path that isn't one of the changed files (a quoted name, a directory written without its slash), or a listed path that is a directory (an untracked nested checkout lists as `nested/`, and adding it would commit an empty gitlink; a tracked submodule's new commit is still committed), and otherwise commits exactly the listed files. The staged check and the newline scan fail closed: if git can't list what is staged or changed, or the scan itself fails, it stops rather than reading an empty answer as clean. The scan counts bytes in the C locale. Its scratch files (what is staged, what changed, the NUL-separated list) live in an owner-only `mktemp -d` directory, removed when the block exits on any path: the changed-path listing names files that have nothing to do with the commit. The default branch is the one of the branch's own remote, else of the only remote, else of `origin`. The cached `refs/remotes/<remote>/HEAD` is protected along with the fixed names before anything else. The remote itself is asked last, only once every local check has passed, so a stop never waits on the network: what it advertises now (`git ls-remote --symref`), since the cached ref still names the old default after the remote changes it. That call never prompts and gives up after about 10 seconds: SSH `BatchMode` and `ConnectTimeout` go ahead of your own `core.sshCommand` or `GIT_SSH_COMMAND` options (kept, not replaced; ssh keeps the first value an option gets, so a `BatchMode=no` of yours can't undo it), and a command that isn't `ssh` (a wrapper) can't take them, so the remote isn't asked. HTTP gets a low-speed limit and no credential prompt, and no askpass program runs (a credential helper that answers without prompting still does). The call runs in its own process group (through `setsid`, else `perl`), and at the limit a watchdog ends the group, ssh included, with TERM and then KILL; with neither program it ends the processes it can list, children first. On any failure the cached ref decides, and with remotes but neither answer it stops. A failed add or commit unstages the listed paths again:

```bash
LIST="<list>"; MSG="<msg>"
W=$(mktemp -d) && trap 'rm -rf "$W"' EXIT || W=""
[ -z "$W" ] || ( umask 077; for f in staged changed nl known unknown dirs head nul; do : > "$W/$f" || exit 1; done ) || { rm -rf "$W"; W=""; }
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
sshx() {
  BS=${GIT_SSH_COMMAND:-$(git config --get core.sshCommand 2>/dev/null)}
  BX=""
  [ -n "$BS" ] || [ -z "${GIT_SSH:-}" ] || return 0
  BS=${BS:-ssh}; BW=${BS%%[[:space:]]*}
  case ${BW##*/} in
    ssh) BX="$BW -o BatchMode=yes -o ConnectTimeout=10 -o ServerAliveInterval=5 -o ServerAliveCountMax=2${BS#"$BW"}" ;;
    *) return 1 ;;
  esac
}
bounded() {
  BO=${1}; shift
  BX=""
  [ "${1}" != git ] || sshx || { : > "$BO"; return 1; }
  BG=""
  if command -v setsid > /dev/null 2>&1; then BG=setsid
  elif command -v perl > /dev/null 2>&1; then BG=perl
  fi
  ( [ -z "$BX" ] || { GIT_SSH_COMMAND=$BX; export GIT_SSH_COMMAND; }
    GIT_TERMINAL_PROMPT=0 GCM_INTERACTIVE=never GIT_ASKPASS=false SSH_ASKPASS=false SSH_ASKPASS_REQUIRE=never
    GIT_HTTP_LOW_SPEED_LIMIT=1000 GIT_HTTP_LOW_SPEED_TIME=10
    export GIT_TERMINAL_PROMPT GCM_INTERACTIVE GIT_ASKPASS SSH_ASKPASS SSH_ASKPASS_REQUIRE GIT_HTTP_LOW_SPEED_LIMIT GIT_HTTP_LOW_SPEED_TIME
    case $BG in
      setsid) exec setsid "$@" > "$BO" 2>/dev/null ;;
      perl) exec perl -e 'setpgrp(0, 0); exec @ARGV or exit 127' -- "$@" > "$BO" 2>/dev/null ;;
      *) exec "$@" > "$BO" 2>/dev/null ;;
    esac ) &
  BP=$!
  ( trap 'kill "$BZ" 2>/dev/null; exit 0' TERM
    sleep 10 & BZ=$!
    wait "$BZ"
    trap '' TERM
    [ -n "$BG" ] || BL=$(ps -A -o pid= -o ppid= | awk -v r="$BP" '{ k[$(1)] = $(2) } END { t[r] = 1; do { c = 0; for (p in k) if (!(p in t) && (k[p] in t)) { t[p] = 1; c = 1 } } while (c); for (p in t) if (p != r) print p; print r }')
    for s in TERM KILL; do
      if [ -n "$BG" ]; then kill -"$s" -- -"$BP"; kill -CONT -- -"$BP"
      else printf '%s\n' "$BL" | while read -r p; do kill -"$s" "$p"; kill -CONT "$p"; done
      fi
      [ "$s" = KILL ] || sleep 1
    done ) > /dev/null 2>&1 &
  BK=$!
  wait "$BP" 2>/dev/null; BRC=$?
  kill "$BK" 2>/dev/null; wait "$BK" 2>/dev/null
  return "$BRC"
}
CACHED=""; ADV=""
if [ -n "$REMOTE" ]; then
  CACHED=$(git symbolic-ref --quiet "refs/remotes/$REMOTE/HEAD" 2>/dev/null) || CACHED=""
  CACHED=${CACHED#"refs/remotes/$REMOTE/"}
fi
OP=""
for f in MERGE_HEAD CHERRY_PICK_HEAD REVERT_HEAD sequencer rebase-merge rebase-apply; do
  [ -z "$ROOT" ] || [ ! -e "$(git rev-parse --git-path "$f")" ] || OP="$OP $f"
done
if [ -z "$W" ]; then echo "STOP: cannot make a private scratch directory"
elif [ -z "$ROOT" ]; then echo "STOP: not inside a git work tree"
elif [ -z "$BRANCH" ]; then echo "STOP: detached HEAD, not on a branch"
elif [ "$BRANCH" = main ] || [ "$BRANCH" = master ] || [ "$BRANCH" = demo ] || [ "$BRANCH" = production ] || [ "$BRANCH" = "$CACHED" ]; then
  printf 'STOP: %s is protected; switch to a feature branch\n' "$BRANCH"
elif [ -z "$REMOTE" ] && [ -n "$(git remote)" ]; then printf "STOP: the remote's default branch is unknown (remote: %s)\n" "none chosen among several"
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
elif ! { LC_ALL=C tr '\0' '\n' < "$W/changed" > "$W/known" && { LC_ALL=C grep -vxFf "$W/known" "$LIST" > "$W/unknown"; [ $? -le 1 ]; }; }; then
  echo "STOP: cannot check the list against the changed paths"
elif [ -s "$W/unknown" ]; then
  echo "STOP: these listed paths are not changed files; copy each file's path, unquoted, from the listing:"; cat "$W/unknown"
elif ! while IFS= read -r p || [ -n "$p" ]; do
       if [ -d "$p" ] && [ ! -L "$p" ] && ! GIT_LITERAL_PATHSPECS=1 git ls-files -s -- "$p" | awk '$(1) == "160000"' | grep -q .; then printf '%s\n' "$p"; fi
     done < "$LIST" > "$W/dirs"; then echo "STOP: cannot check the listed paths for directories"
elif [ -s "$W/dirs" ]; then
  echo "STOP: these listed paths are directories (an untracked nested checkout would be committed as an empty gitlink); list their files instead, or ask the user:"; cat "$W/dirs"
elif [ -n "$REMOTE" ] && { ! bounded "$W/head" git ls-remote --symref "$REMOTE" HEAD || ADV=$(awk '$(1) == "ref:" && $(3) == "HEAD" { sub("^refs/heads/", "", $(2)); print $(2) }' "$W/head"); [ "$BRANCH" = "$ADV" ]; }; then
  printf 'STOP: %s is protected; switch to a feature branch\n' "$BRANCH"
elif [ -n "$REMOTE" ] && [ -z "$ADV" ] && [ -z "$CACHED" ]; then printf "STOP: the remote's default branch is unknown (remote: %s)\n" "$REMOTE"
elif ! tr '\n' '\0' < "$LIST" > "$W/nul"; then echo "STOP: cannot write the NUL-separated list"
elif GIT_LITERAL_PATHSPECS=1 git add --pathspec-from-file="$W/nul" --pathspec-file-nul &&
     GIT_LITERAL_PATHSPECS=1 git commit -q --pathspec-from-file="$W/nul" --pathspec-file-nul -F "$MSG"; then
  git log --oneline -1
else
  GIT_LITERAL_PATHSPECS=1 git reset -q --pathspec-from-file="$W/nul" --pathspec-file-nul
  echo "STOP: git add or git commit failed; the listed paths are unstaged again"
fi
```

A `STOP` on a branch, or on an unknown default branch → ask the user, as **Branch protection** says. A `STOP` on an operation in progress, staged files or a newline in a path → ask the user about them. Listed paths that are not changed files, or directories → fix the list from the listing (each file on its own line) and run the block again; a nested checkout you didn't mean to commit → ask the user. An empty message → write it and run the block again. A failed add or commit → read git's error above it (a hook, or a file git can't read, usually), fix the cause and run the block again. `nothing to commit` → report it and make no empty commit.

Additional details: $ARGUMENTS
