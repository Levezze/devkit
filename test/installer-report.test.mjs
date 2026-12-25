// The installer's last line, the one a user in a hurry reads.
// Run: node --test test/installer-report.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function install(t, seed = () => {}) {
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'devkit-report-')));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  seed(home);
  const r = spawnSync(process.execPath, [path.join(ROOT, 'install.js'), '--yes'], {
    cwd: ROOT,
    env: { PATH: process.env.PATH, HOME: home, DEVKIT_ENV_FILE: path.join(home, 'devkit.env'), DEVKIT_REPO_URL: '' },
    stdio: ['ignore', 'pipe', 'pipe'],
    encoding: 'utf8',
    timeout: 30000,
  });
  return { status: r.status, out: r.stdout + r.stderr };
}

test('an install with a failed file does not end in "Done!"', (t) => {
  // A file where the ~/.claude folder should be: settings.json fails, ~/.mcp.json goes in.
  const r = install(t, home => fs.writeFileSync(path.join(home, '.claude'), 'a file\n'));
  assert.equal(r.status, 1, r.out);
  assert.match(r.out, /1 file\(s\) installed/, r.out);
  assert.match(r.out, /1 file\(s\) failed/, r.out);
  assert.doesNotMatch(r.out, /Done!/, r.out);
  assert.match(r.out, /Not finished: 1 file\(s\) failed.*re-run/, r.out);
});

test('an install where every file went in ends in "Done!"', (t) => {
  const r = install(t);
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /Done! Restart/, r.out);
  assert.doesNotMatch(r.out, /Not finished/, r.out);
});
