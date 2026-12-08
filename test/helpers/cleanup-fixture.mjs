// The fixture for merge-pr's cleanup of merged worktrees and branches (step 7, "Then remove what
// merged"): a scratch repository, a stub gh and a stub git, and the block as the skill has it.
// A test file calls cleanupFixtures() once and registers `dispose` with node:test's after().
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { gitIn, stepBlock } from './pr-fixture.mjs';
import { isolatedGitEnv } from './git-env.mjs';

const merge = fs.readFileSync(new URL('../../skills/merge-pr/SKILL.md', import.meta.url), 'utf8');

export function cleanupFixtures() {
  // No GIT_* variable of the caller's reaches the fixtures: under a git hook, GIT_DIR or
  // GIT_INDEX_FILE would point their commits at the caller's repository.
  const isolated = isolatedGitEnv('cleanup-home-');
  const gitEnv = isolated.env;
  const REAL_GIT = spawnSync('sh', ['-c', 'command -v git'], { env: gitEnv, encoding: 'utf8' }).stdout.trim();
  const scratch = [];
  const cleanup = () => stepBlock(merge, '**Then remove what merged', '8. **Detect post-merge work.**');
  // Git's environment settings that change how a pathspec is read. A check for `*.local.md` must
  // find a nested file under each: noglob reads the star literally, glob stops it at a slash.
  const PATHSPEC_SETTINGS = [{ GIT_LITERAL_PATHSPECS: '1' }, { GIT_NOGLOB_PATHSPECS: '1' }, { GIT_GLOB_PATHSPECS: '1' }, { GIT_ICASE_PATHSPECS: '1' }];

  // A root checkout on main with one commit, and a stub gh that answers per repository: the one a
  // call names with `-R`, else the one GH_REPO names, else `o/r`, which is the merged PR's (`<host>/o/r` is the same one). Each call's repository is appended to the file gh.asked. Another
  // repository answers from the files gh.merged.other and gh.base.other.<branch>.
  // `gh pr list --state merged` answers from
  // the file gh.merged: head commit, head branch, PR number and `old` or `fresh` (merged within the
  // hour) per line. `gh pr list --base <branch>` prints a PR number when the file gh.base.<branch>
  // exists, and fails when gh.basefail does; before answering it runs the script onbase, when
  // there is one: what another session does while the host is being asked. Everything fails when
  // gh.fail exists. Any other gh call fails. `layout` picks where the repository lives: 'plain', 'separate' (git init
  // --separate-git-dir) or 'bare' (a bare repository with linked worktrees only).
  function cleanupFixture(layout = 'plain') {
    const git = gitIn(gitEnv);
    const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'cleanup-')));
    scratch.push(d);
    let root = path.join(d, 'root');
    fs.mkdirSync(path.join(d, 'store'));
    if (layout === 'separate') git(d, 'init', '-q', '-b', 'main', `--separate-git-dir=${path.join(d, 'store', 'repo.git')}`, root);
    else git(d, 'init', '-q', '-b', 'main', root);
    fs.writeFileSync(path.join(root, 'a'), 'a\n');
    git(root, 'add', '-A'); git(root, 'commit', '-qm', 'A');
    if (layout === 'bare') {
      const bare = path.join(d, 'store', 'repo.git');
      git(d, 'clone', '-q', '--bare', root, bare);
      fs.rmSync(root, { recursive: true, force: true });
      root = bare;
    }
    fs.mkdirSync(path.join(d, 'bin'));
    fs.writeFileSync(path.join(d, 'bin/gh'), `#!/bin/sh
  [ -f "${d}/gh.fail" ] && exit 1
  repo=\${GH_REPO:-o/r}
  if [ "$1 $2 $3" = "pr list -R" ]; then repo=$4; shift 4; set -- pr list "$@"; fi
printf '%s\\n' "$repo" >> "${d}/gh.asked"
  case $repo in o/r|*.*/o/r) sfx="" ;; *) sfx=".other" ;; esac
  case "$*" in
    "pr list --state merged "*) cat "${d}/gh.merged$sfx" 2> /dev/null; exit 0 ;;
    "pr list --base "*) [ -f "${d}/onbase" ] && sh "${d}/onbase" > /dev/null 2>&1
      [ -f "${d}/gh.basefail" ] && exit 1
      k=$(printf '%s' "$4" | tr -c 'A-Za-z0-9' '_'); [ -f "${d}/gh.base$sfx.$k" ] && echo 9; exit 0 ;;
  esac
  exit 1
  `, { mode: 0o755 });
    // A git that, right after a `worktree remove`, moves the branch named in the file `race` to
    // main: a commit landing on the branch between the block's check and its delete. It refuses
    // every `worktree remove` while the file `refuse` exists, and fails a `status` of the worktree
    // whose path the file `nostatus` holds.
    fs.writeFileSync(path.join(d, 'bin/git'), `#!/bin/sh
  case " $* " in
    *" worktree remove "*) [ -f "${d}/refuse" ] && exit 1 ;;
    *" status --porcelain "*) [ -f "${d}/nostatus" ] && [ "$2" = "$(cat "${d}/nostatus")" ] && exit 1 ;;
  esac
  "${REAL_GIT}" "$@"; rc=$?
  case " $* " in *" worktree remove "*) [ -f "${d}/race" ] && "${REAL_GIT}" -C "${root}" branch -f "$(cat "${d}/race")" main ;; esac
  exit $rc
  `, { mode: 0o755 });
    fs.writeFileSync(path.join(d, 'gh.merged'), '');
    const f = { d, root, git, merged: [], prs: 100 };
    // A worktree on a new branch with one commit of its own. `merged` records a merged PR whose
    // head is that commit; `age` says whether it merged within the hour.
    f.worktree = (name, branch, { merged = true, age = 'old' } = {}) => {
      const wt = path.join(d, name);
      git(root, 'worktree', 'add', '-q', '-b', branch, wt, 'main');
      fs.writeFileSync(path.join(wt, 'work'), `${name}\n`);
      git(wt, 'add', '-A'); git(wt, 'commit', '-qm', name);
      if (merged) f.mergedPr(git(wt, 'rev-parse', 'HEAD'), branch, age);
      return wt;
    };
    f.mergedPr = (oid, branch, age = 'old') => {
      f.prs += 1;
      f.merged.push(`${oid}\t${branch}\t${f.prs}\t${age}`);
      fs.writeFileSync(path.join(d, 'gh.merged'), `${f.merged.join('\n')}\n`);
      return f.prs;
    };
    f.takesPrs = (branch) => fs.writeFileSync(path.join(d, `gh.base.${branch.replace(/[^A-Za-z0-9]/g, '_')}`), '');
    // Runs the block as merge-pr hands it over: `<N>` filled with the PR this merge just merged,
    // and `<repo>` with that PR's repository. `repo: null` leaves the placeholder as it is.
    f.run = (sh, cwd = root, pr = '', opts = [], extra = {}, repo = 'o/r') => {
      const file = path.join(d, 'cleanup.sh');
      const block = cleanup().replace('<N>', String(pr));
      fs.writeFileSync(file, repo === null ? block : block.replace('<repo>', repo));
      const r = spawnSync(sh, [...opts, file], { cwd, env: { ...gitEnv, ...extra, PATH: `${d}/bin:${gitEnv.PATH}` }, encoding: 'utf8' });
      return { out: `${r.stdout}${r.stderr}`, status: r.status };
    };
    f.branches = () => git(root, 'for-each-ref', '--format=%(refname)', 'refs/heads').split('\n');
    f.registered = (wt) => git(root, 'worktree', 'list', '--porcelain').split('\n').includes(`worktree ${wt}`);
    f.meanwhile = (script) => fs.writeFileSync(path.join(d, 'onbase'), script);
    f.pwned = () => [d, root].some((p) => fs.existsSync(path.join(p, 'PWNED')));
    return f;
  }
  const dispose = () => { for (const d of scratch) fs.rmSync(d, { recursive: true, force: true }); isolated.cleanup(); };
  return { gitEnv, REAL_GIT, PATHSPEC_SETTINGS, cleanup, cleanupFixture, dispose };
}
