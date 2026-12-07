import { after, afterEach } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { isolatedGitEnv } from './git-env.mjs';

export const CLI = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'bin', 'devkit-config.mjs');
export const MARKER = '<!-- devkit:local — never commit -->';

// Fixtures and the CLI run with an isolated git environment (git-env.mjs), so the developer's
// global excludes, hooks, signing or a caller's GIT_DIR can't change what a test observes.
// Call once at a test file's top level: it registers that file's cleanup hooks.
export function devkitConfigFixtures() {
  const isolated = isolatedGitEnv('devkit-config-home-');
  const GIT_ENV = isolated.env;
  after(isolated.cleanup);

  const sandboxes = [];
  afterEach(() => {
    while (sandboxes.length) fs.rmSync(sandboxes.pop(), { recursive: true, force: true });
  });

  function sandbox() {
    const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'devkit-config-')));
    sandboxes.push(root);
    const home = path.join(root, 'home-config');
    fs.mkdirSync(home);
    return { root, home };
  }

  function git(cwd, ...args) {
    return execFileSync('git', args, { cwd, env: GIT_ENV, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  }

  function repo(dir, ...initArgs) {
    fs.mkdirSync(dir, { recursive: true });
    git(dir, 'init', '-q', '-b', 'main', ...initArgs);
    git(dir, 'config', 'user.email', 'test@example.com');
    git(dir, 'config', 'user.name', 'test');
    write(path.join(dir, 'README.md'), 'x\n');
    git(dir, 'add', '.');
    git(dir, 'commit', '-q', '-m', 'init');
    return dir;
  }

  function runCli(cli, cwd, home, ...args) {
    const r = spawnSync(process.execPath, [cli, ...args], {
      cwd,
      encoding: 'utf8',
      env: { ...GIT_ENV, DEVKIT_CONFIG_HOME: home },
    });
    return { code: r.status, out: r.stdout, err: r.stderr };
  }

  const run = (cwd, home, ...args) => runCli(CLI, cwd, home, ...args);

  return { GIT_ENV, sandbox, git, repo, run, runCli };
}

export function write(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

export function body(out) {
  return out.split('\n').filter(l => !l.startsWith('# source:')).join('\n').trim();
}

export function source(out) {
  const line = out.split('\n').find(l => l.startsWith('# source:'));
  return line && line.slice('# source:'.length).trim();
}
