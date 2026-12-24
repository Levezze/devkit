import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../skills/afk-merge');

// Everything afk-merge says: the text an ordinary run reads, and the files it reads when a run is
// resumed or its loop stops. A check that something is said nowhere needs all of it.
export const afkMergeText = ['SKILL.md', 'RESUME.md', 'STOPS.md'].map((f) => fs.readFileSync(path.join(DIR, f), 'utf8')).join('\n');
export const newRunScript = fs.readFileSync(path.join(DIR, 'scripts/new-run.sh'), 'utf8');

// The skill runs its scripts as `sh <path>`, and sh is dash on Debian and Ubuntu.
export const scriptShells = ['dash', 'sh', 'bash', 'zsh'].filter((sh) => spawnSync(sh, ['-c', 'true']).status === 0).filter((sh, _, all) => sh !== 'sh' || !all.includes('dash'));

// The scripts and the shared functions they load, copied into `to` in the checkout's layout, with
// their run-state files under `state` instead of /tmp. Returns the scripts' folder.
export function copyScripts(to, state) {
  const scripts = path.join(to, 'skills/afk-merge/scripts');
  fs.mkdirSync(scripts, { recursive: true });
  for (const f of fs.readdirSync(path.join(DIR, 'scripts'))) {
    fs.writeFileSync(path.join(scripts, f), fs.readFileSync(path.join(DIR, 'scripts', f), 'utf8').replaceAll('/tmp/afk-merge-', `${state}/afk-merge-`));
  }
  fs.mkdirSync(path.join(to, 'share/shell'), { recursive: true });
  fs.copyFileSync(path.join(DIR, '../../share/shell/git.sh'), path.join(to, 'share/shell/git.sh'));
  return scripts;
}
