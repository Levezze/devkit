# Handing the typing to a cheaper coder

For a unit that `/implement` §3 lets you delegate. Claude Code only: elsewhere build it yourself.

You are the manager: you plan tightly and review hard. A `low-effort-coder` agent, the same model at low effort, types. That is cheaper only when there is a lot to type and nothing to decide: a known pattern over many files, scaffolding from a fixed shape, a mechanical refactor, a settled design written out. **If the spec costs as much as the code, write the code.** Anything unclear, dense in logic or in need of a decision on the way stays with you.

The scripts are in `scripts/delegate/` of this skill's real directory. Run them from your checkout with `sh`. A `STOP` changes nothing in your checkout: do what it says, and where it says nothing, ask the user.

## 1. Before you start

- **You run at high effort or more.** At low or medium, stop and tell the user; when you can't tell, ask.
- **The Agent tool lists `low-effort-coder`.** Missing, but `~/.claude/agents/low-effort-coder.md` exists → Claude Code needs a restart. No file → devkit's `agents` package is missing. Tell the user, or build it yourself.
- **`reserve.sh <slug>`**, on a feature branch with a clean tree. It prints `RUN=`, the run's folder, `<run>` below. A dirty tree → ask the user; never stage, stash or commit it for them. The slug is taken → choose another.

## 2. Write the spec

One file, `<run>/spec.md`, with every path relative to the repository root, since the coder works in another worktree. It is ready when nothing in it is vague:

- the exact files to change, create and delete, and what must not be touched;
- the exact signatures, types and schema shapes;
- each file's edits, as a pseudo-diff or a precise description;
- how you will judge it done, and the exact command that checks it;
- the mode, and the chunks with what each depends on and its own check.

**Mode `--tdd`:** you write the failing tests, and they replace the per-file edits. Write a chunk's tests just before you hand that chunk out, and watch them fail for the right reason: a test that already passes proves nothing. **Mode `--spec`:** the coder follows the edits. Write the tests yourself here too, or read the coder's as hard as its code.

**Chunks that depend on each other** go one at a time, each reviewed and landed before the next. **Independent ones** can go out together, several agents in one message.

**Your tests are frozen.** Commit everything of yours the chunk needs, through `/git-commit`; a hook that refuses red tests → ask the user, never skip it. That commit is the **chunk base**, and it stays the base for every attempt at this chunk. Add a line `<base SHA> <path>` to `<run>/frozen` for each test you wrote, and don't tell the coder about that file. To extend a frozen test later, commit the extension alone, write its path into `<run>/rebaseline-path` with your file tool, and run `extend-test.sh <run> <that commit> <new chunk base>`.

## 3. Send the coder

Each attempt has a branch, `delegate/<slug>/c<N>-r<k>` (chunk N, attempt k), and a start: the chunk base, or a rejected attempt's tip to build on. Record it with `attempt.sh <run> <branch> <chunk base> <start>`, then start `low-effort-coder` by that name, with `isolation: "worktree"`:

> Implement chunk N of the spec at `<run>/spec.md`, `<--tdd | --spec>` mode, as your agent definition says. Manager checkout: `<absolute path>`. Start: `<start SHA>`. Branch: `delegate/<slug>/c<N>-r<k>`. Verification: `<setup command, then the chunk's command>` | `skip`. Report the edits as path:line, what you ran, and your toplevel, branch and tip SHA.

A fresh worktree has no installed dependencies and no `.env`: name the setup command. Say `skip` when parallel checks share a port or a database, and run them yourself.

## 4. Review it

Never optional, and never from the coder's report. `review.sh <run> <branch>` prints the attempt's `worktree`, `base`, `onto`, `tip` and changed paths. Read `git diff <onto> <tip>` in full:

- Does it do what the spec says, and only that?
- Is it a real implementation, or one shaped to the tests: expected values written in, test inputs treated specially, errors swallowed, an assertion loosened?
- **`FROZEN CHANGED:`** fails the attempt, whoever made the edit. **`SUBMODULE:`** → ask the user.

Then run the chunk's command yourself in its worktree.

**A small fix:** make it in that worktree. Take a path that doesn't belong out with `git -C <worktree> restore --source=<onto> --staged --worktree -- <path>`. Commit there with `git -C <worktree> -c core.hooksPath=/dev/null commit --no-verify --no-gpg-sign`: that branch is only transport, and the hooks run on your own commit. Every commit there moves the tip, so run `review.sh` again.

**A real miss:** a new attempt, with a fresh coder and one precise sentence on what is wrong. After two failed fixes, finish it yourself on that branch. The coder stopped early → correct the spec before you send out the rest. An attempt you drop gets a line `status <branch> discarded` in `<run>/ledger`.

## 5. Land it

1. `integrate.sh <run> <branch> <tip>`, with the tip you reviewed. `APPLIED` puts the change in your working tree; `EMPTY` means there was none.
2. Commit exactly the paths in `<run>/paths` through `/git-commit`: that file is its `<list>`. A hook refuses → fix it and commit again.
3. `landed.sh <run> <branch> <tip>`. `DIFFERS` → read `git diff <tip> HEAD`: a formatter's change or your own fix is fine, and you add `status <branch> integrated <commit>` to the ledger. Anything else is somebody's edit: stop and ask. Never rewrite the commit.
4. `cleanup.sh <run> "refs/heads/delegate/<slug>/c<N>-*"` at once, before any wider check: linters may scan a leftover worktree. It throws away what is still in those worktrees.

Independent chunks land one at a time, each after a new `review.sh`.

After a compaction, `<run>/ledger` and `git worktree list` tell you where you were.

## 6. Finish

With every chunk landed and the tree clean, run the spec's command and the project's full checks yourself; a fix is a commit of your own. With a plan, the unit is built only now: record it as `SKILL.md` §3 *Commit* says, in a commit of its own, since the ones before hold exactly `<run>/paths`. After your last commit, run `frozen-tests.sh <run>`: a test it names may differ only by an extension you made on purpose, which you tell the user about; show them the diff of any other. Then `cleanup.sh <run> "refs/heads/delegate/<slug>/*"`, and delete `<run>`. A coder that stopped before it made its branch leaves a worktree on another one: look for it with `git worktree list`, and remove it when it is this run's and clean.
