import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// An environment for tests that run git. Repository overrides from the caller (GIT_DIR,
// GIT_WORK_TREE, GIT_INDEX_FILE, ...) would redirect fixture commits into a real repo, so no
// GIT_* variable is inherited; HOME and the global config point at a fresh temp dir, so the
// developer's excludes, hooks, signing or insteadOf rules can't change what a test observes.
export function isolatedGitEnv(prefix = 'devkit-git-home-') {
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
  const inherited = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
  const env = {
    ...inherited,
    HOME: home,
    XDG_CONFIG_HOME: path.join(home, '.config'),
    GIT_CONFIG_GLOBAL: path.join(home, 'gitconfig'),
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_TERMINAL_PROMPT: '0',
    GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.com',
    GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.com',
  };
  fs.writeFileSync(env.GIT_CONFIG_GLOBAL, '[commit]\n\tgpgsign = false\n[tag]\n\tgpgsign = false\n[core]\n\thooksPath = /dev/null\n[init]\n\tdefaultBranch = main\n');
  return { env, home, cleanup: () => fs.rmSync(home, { recursive: true, force: true }) };
}
