// The README's "Migrating from the instruction symlinks" loop deletes files in the user's HOME,
// so it runs here exactly as written, in a temp HOME: it removes only links into the user's
// devkit checkout, and nothing at all when a path cannot be resolved.
// Run: node --test test/*.test.mjs
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dirs = [];
afterEach(() => { while (dirs.length) fs.rmSync(dirs.pop(), { recursive: true, force: true }); });

function snippet() {
  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  const section = readme.slice(readme.indexOf('#### Migrating from the instruction symlinks'));
  const m = /```bash\n([\s\S]*?)```/.exec(section);
  assert.ok(m, 'no bash block in the migration section');
  const code = m[1].replace(/^ {3}/gm, '');
  assert.match(code, /^DEVKIT=~\/devkit$/m, 'the snippet no longer sets DEVKIT on its own line');
  return code;
}

// A HOME with the old devkit links, a link of the user's own, a dangling link and a real file.
function setup() {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'devkit-migrate-')));
  dirs.push(d);
  const home = path.join(d, 'home');
  const devkit = path.join(d, 'checkout');
  fs.mkdirSync(path.join(devkit, 'claude'), { recursive: true });
  fs.writeFileSync(path.join(devkit, 'claude', 'CLAUDE.md'), 'personal\n');
  for (const sub of ['.codex', '.cursor', '.gemini']) fs.mkdirSync(path.join(home, sub), { recursive: true });
  fs.writeFileSync(path.join(home, 'mine.md'), 'mine\n');
  fs.symlinkSync(path.join(devkit, 'claude', 'CLAUDE.md'), path.join(home, '.codex', 'AGENTS.md'));
  fs.symlinkSync(path.join(devkit, 'claude', 'CLAUDE.md'), path.join(home, 'CLAUDE.md'));
  fs.symlinkSync(path.join(home, 'mine.md'), path.join(home, '.cursor', 'AGENTS.md'));
  fs.symlinkSync(path.join(home, 'gone.md'), path.join(home, '.cursor', 'CLAUDE.md'));
  fs.writeFileSync(path.join(home, '.gemini', 'AGENTS.md'), 'a real file\n');
  return { d, home, devkit };
}

function run({ d, home, devkit }, pathPrefix = '') {
  const code = snippet().replace(/^DEVKIT=~\/devkit$/m, `DEVKIT=${JSON.stringify(devkit)}`);
  return spawnSync('bash', ['-c', code], {
    env: { HOME: home, PATH: `${pathPrefix}/usr/bin:/bin` },
    encoding: 'utf8',
  });
}

const exists = p => { try { fs.lstatSync(p); return true; } catch { return false; } };

test('removes only the links into the devkit checkout', () => {
  const s = setup();
  run(s);
  assert.equal(exists(path.join(s.home, '.codex', 'AGENTS.md')), false);
  assert.equal(exists(path.join(s.home, 'CLAUDE.md')), false);
  assert.ok(fs.lstatSync(path.join(s.home, '.cursor', 'AGENTS.md')).isSymbolicLink(), "the user's own link was removed");
  assert.ok(fs.lstatSync(path.join(s.home, '.cursor', 'CLAUDE.md')).isSymbolicLink(), 'the dangling link was removed');
  assert.equal(fs.readFileSync(path.join(s.home, '.gemini', 'AGENTS.md'), 'utf8'), 'a real file\n');
});

test('removes nothing when realpath fails', () => {
  const s = setup();
  const bin = path.join(s.d, 'bin');
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'realpath'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
  const r = run(s, `${bin}:`);
  for (const rel of ['.codex/AGENTS.md', 'CLAUDE.md', '.cursor/AGENTS.md', '.cursor/CLAUDE.md']) {
    assert.ok(exists(path.join(s.home, rel)), `${rel} was removed although nothing could be resolved`);
  }
  assert.match(r.stderr, /nothing/i, 'the snippet does not say it removed nothing');
});
