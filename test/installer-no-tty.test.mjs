// A non-interactive install (CI, a piped run, an agent shell) must complete: with no
// terminal on stdin, every installer prompt takes its default or skip value and says so,
// instead of throwing from inquirer and leaving a half-done install behind.
// Run: node --test test/*.test.mjs
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HOME = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'devkit-no-tty-')));
after(() => fs.rmSync(HOME, { recursive: true, force: true }));

// Only PATH and HOME: an inherited DEVKIT_* answer would skip the prompt under test.
function installWithoutTerminal() {
  return spawnSync(process.execPath, [path.join(ROOT, 'install.js')], {
    cwd: ROOT,
    env: { PATH: process.env.PATH, HOME },
    stdio: ['ignore', 'pipe', 'pipe'],
    encoding: 'utf8',
    timeout: 30000,
  });
}

test('install.js with no terminal completes, keeps existing files and notes each skipped prompt', () => {
  const existing = path.join(HOME, '.claude', 'settings.json');
  fs.mkdirSync(path.dirname(existing), { recursive: true });
  fs.writeFileSync(existing, '{"mine": true}\n');

  const r = installWithoutTerminal();
  const out = r.stdout + r.stderr;
  assert.equal(r.status, 0, out);
  assert.doesNotMatch(out, /Error|cancelled/i, out);
  assert.match(out, /No terminal/, 'skipped prompts are not noted');
  assert.match(out, /Done!/, out);

  // The pre-existing file is kept: skipping is the safe answer to "overwrite?".
  assert.equal(fs.readFileSync(existing, 'utf8'), '{"mine": true}\n');
  // The rest of the default (minimal) install landed.
  assert.ok(fs.lstatSync(path.join(HOME, 'CLAUDE.md')).isSymbolicLink(), 'CLAUDE.md not linked');
  assert.ok(fs.existsSync(path.join(HOME, '.mcp.json')), '.mcp.json not installed');
});
