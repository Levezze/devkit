// Runs the installer as it behaves with a terminal, in a child process with a temp HOME: with no
// terminal every prompt takes its skip value, so "Overwrite" and a typed API key are never reached.
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

// Installs `files` (package entries). `overwrite` answers every "already exists" prompt and `key`
// every API key prompt. `before` is code run first in the child, with `fs` in scope: a fault to
// inject. `umask` is the child's own, so a test of file modes does not depend on the machine's.
export function installFilesInTerminal(home, files, { overwrite = 'overwrite', key = '', before = '', umask = 0o022, env = {} } = {}) {
  const url = file => JSON.stringify(new URL(`file://${path.join(ROOT, file)}`).href);
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', `
    import fs from 'fs';
    import inquirer from 'inquirer';
    process.umask(${umask});
    process.stdin.isTTY = true;
    inquirer.prompt = async ([q]) => {
      console.log('PROMPT ' + q.message);
      if (/already exists/.test(q.message)) return { value: ${JSON.stringify(overwrite)} };
      if (/^Enter your /.test(q.message)) return { value: ${JSON.stringify(key)} };
      throw new Error('unexpected prompt: ' + q.message);
    };
    const { installFiles } = await import(${url('src/installer.js')});
    ${before}
    const results = await installFiles(${JSON.stringify(files)});
    console.log('RESULTS ' + JSON.stringify(results));
  `], {
    cwd: ROOT,
    env: { PATH: process.env.PATH, HOME: home, DEVKIT_ENV_FILE: path.join(home, 'devkit.env'), DEVKIT_REPO_URL: '', ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
    encoding: 'utf8',
    timeout: 30000,
  });
  const out = r.stdout + r.stderr;
  const line = out.match(/^RESULTS (.*)$/m);
  return { status: r.status, out, results: line ? JSON.parse(line[1]) : null };
}
