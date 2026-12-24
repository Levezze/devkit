// The skills' shell scripts, run as the skills call them: `sh <path> <arguments>`. dash stands in for
// sh where it is installed, since that is what sh is on Debian and Ubuntu; bash and zsh stay, for a
// harness that runs them another way.
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const has = (sh) => spawnSync(sh, ['-c', 'true']).status === 0;

export const shells = [has('dash') ? 'dash' : 'sh', ...['bash', 'zsh'].filter(has)];
export const script = (rel) => path.join(ROOT, rel);
export const COMMIT = script('skills/git-commit/scripts/commit.sh');

// What the script printed, on both streams.
export function runSkillScript(sh, file, args, { cwd, env }) {
  const r = spawnSync(sh, [file, ...args], { cwd, env, encoding: 'utf8' });
  return `${r.stdout}${r.stderr}`;
}
