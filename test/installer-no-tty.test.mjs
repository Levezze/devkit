// install.js with no terminal on stdin (CI, a piped run, an agent shell).
// - Without an opt-in (--yes or DEVKIT_YES=1) it only says what it would install.
// - With one, every prompt takes its default or skip value and says so, and nothing that
//   already exists at a destination is changed: not a copied file, not a linked one, not
//   ~/.claude/settings.json through the auto-compact preference. An instruction file is the one
//   exception: it gains the devkit workflow section at its end, and keeps every other byte.
// Run: node --test test/*.test.mjs
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const homes = [];
afterEach(() => { while (homes.length) fs.rmSync(homes.pop(), { recursive: true, force: true }); });

function freshHome() {
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'devkit-no-tty-')));
  homes.push(home);
  return home;
}

function write(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

// Only PATH, HOME and an empty env file: an inherited DEVKIT_* answer would skip the prompt
// under test, and the repo's real .env could copy a real key into the temp HOME.
function install(home, { args = [], env = {}, input } = {}) {
  const r = spawnSync(process.execPath, [path.join(ROOT, 'install.js'), ...args], {
    cwd: ROOT,
    env: { PATH: process.env.PATH, HOME: home, DEVKIT_ENV_FILE: path.join(home, 'devkit.env'), DEVKIT_REPO_URL: '', ...env },
    input,
    stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'],
    encoding: 'utf8',
    timeout: 30000,
  });
  return { ...r, out: r.stdout + r.stderr };
}

// Every path under home, with what it is: a file's bytes, a link's target, or "dir".
function snapshot(home) {
  const seen = {};
  const walk = dir => {
    for (const name of fs.readdirSync(dir)) {
      const p = path.join(dir, name);
      const st = fs.lstatSync(p);
      const rel = path.relative(home, p);
      if (st.isSymbolicLink()) seen[rel] = `link -> ${fs.readlinkSync(p)}`;
      else if (st.isDirectory()) { seen[rel] = 'dir'; walk(p); }
      else seen[rel] = fs.readFileSync(p, 'utf8');
    }
  };
  walk(home);
  return seen;
}

const SETTINGS = '{"autoCompactWindow": 233000, "env": {"CLAUDE_CODE_DISABLE_1M_CONTEXT": "1"}}\n';

const CODEX_MINE = 'my own codex rules\n';

// Something already at every kind of destination the minimal install touches.
function seedExisting(home) {
  write(path.join(home, '.claude', 'settings.json'), SETTINGS);            // copy mode
  write(path.join(home, '.mcp.json'), '{"mine": "mcp"}\n');                // second copy-mode file
  write(path.join(home, 'CLAUDE.md'), 'my own instructions\n');           // the old Claude target, no longer written
  write(path.join(home, '.codex', 'AGENTS.md'), CODEX_MINE);              // section dest: regular file
  write(path.join(home, 'elsewhere.md'), 'other\n');
  fs.mkdirSync(path.join(home, '.cursor'), { recursive: true });
  fs.symlinkSync(path.join(home, 'elsewhere.md'), path.join(home, '.cursor', 'AGENTS.md')); // section dest: symlink
  fs.symlinkSync(path.join(home, 'missing.md'), path.join(home, '.cursor', 'CLAUDE.md'));   // dangling symlink
}

// After an unattended install: every seeded path is as it was, except the regular instruction
// file, which is its old bytes followed by the appended section.
function assertKept(before, after) {
  for (const [rel, what] of Object.entries(before)) {
    if (rel === '.codex/AGENTS.md') {
      assert.ok(after[rel].startsWith(`${CODEX_MINE}\n<!-- devkit:begin workflow -->\n`), `${rel}: ${after[rel]}`);
      assert.ok(after[rel].endsWith('<!-- devkit:end workflow -->\n'), rel);
    } else {
      assert.equal(after[rel], what, `${rel} changed`);
    }
  }
}

test('no terminal and no opt-in: lists what it would install, writes nothing, exits 0', () => {
  const home = freshHome();
  seedExisting(home);
  const before = snapshot(home);
  const r = install(home);
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /would install/i, r.out);
  assert.match(r.out, /--yes/, r.out);
  assert.match(r.out, /~\/\.claude\/CLAUDE\.md/, 'the destinations are not listed');
  assert.deepEqual(snapshot(home), before);
});

test('no terminal with --yes: every existing destination is left exactly as it was', () => {
  const home = freshHome();
  seedExisting(home);
  const before = snapshot(home);
  const r = install(home, { args: ['--yes'] });
  assert.equal(r.status, 0, r.out);
  assert.doesNotMatch(r.out, /Error|cancelled/i, r.out);
  assert.match(r.out, /No terminal/, 'skipped prompts are not noted');
  assert.match(r.out, /Done!/, r.out);

  const after = snapshot(home);
  assertKept(before, after);
  // Only the instruction files that were free are new, and they hold the section, not a link.
  assert.deepEqual(Object.keys(after).filter(rel => !(rel in before)).sort(), ['.claude/CLAUDE.md', '.gemini', '.gemini/AGENTS.md']);
  for (const rel of ['.claude/CLAUDE.md', '.gemini/AGENTS.md']) assert.match(after[rel], /^<!-- devkit:begin workflow -->\n/, rel);
});

test('piped answers never drive a prompt', () => {
  const home = freshHome();
  seedExisting(home);
  const before = snapshot(home);
  const r = install(home, { env: { DEVKIT_YES: '1' }, input: 'y\ny\ny\ny\ny\ny\n' });
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /No terminal/, r.out);
  assertKept(before, snapshot(home));
});

test('a skipped API key leaves the placeholder, and the repo .env is never read', () => {
  const home = freshHome();
  const r = install(home, { args: ['--yes'] });
  assert.equal(r.status, 0, r.out);
  assert.match(fs.readFileSync(path.join(home, '.mcp.json'), 'utf8'), /__CONTEXT7_API_KEY__/);
  assert.equal(fs.existsSync(path.join(home, 'devkit.env')), false, 'a skipped key must not write the env file');
  assert.match(r.out, /\.mcp\.json/, 'the note does not say which file keeps the placeholder');
});

test('-y is the same opt-in as --yes', () => {
  const home = freshHome();
  const r = install(home, { args: ['-y'] });
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /Done!/, r.out);
  assert.ok(fs.existsSync(path.join(home, '.claude', 'CLAUDE.md')), 'nothing was installed');
});

test('DEVKIT_OPUS_200K without an opt-in still writes nothing', () => {
  const home = freshHome();
  seedExisting(home);
  const before = snapshot(home);
  const r = install(home, { env: { DEVKIT_OPUS_200K: '0' } });
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /would install/i, r.out);
  assert.deepEqual(snapshot(home), before);
});

test('DEVKIT_OPUS_200K=1 with --yes sets the auto-compact window on a fresh install', () => {
  const home = freshHome();
  const r = install(home, { args: ['--yes'], env: { DEVKIT_OPUS_200K: '1' } });
  assert.equal(r.status, 0, r.out);
  const settings = JSON.parse(fs.readFileSync(path.join(home, '.claude', 'settings.json'), 'utf8'));
  assert.equal(settings.autoCompactWindow, 233000);
});

test('a failed install exits non-zero', () => {
  const home = freshHome();
  write(path.join(home, '.codex'), 'a file where a directory must go\n');
  const r = install(home, { args: ['--yes'], env: { DEVKIT_AI_ENVS: 'codex' } });
  assert.match(r.out, /failed/, r.out);
  assert.notEqual(r.status, 0, r.out);
});

test('a kept ~/.mcp.json is not reported as keeping a placeholder', () => {
  const home = freshHome();
  write(path.join(home, '.mcp.json'), '{"mine": "mcp"}\n');
  const r = install(home, { args: ['--yes'] });
  assert.equal(r.status, 0, r.out);
  assert.doesNotMatch(r.out, /keeps the __CONTEXT7_API_KEY__ placeholder/, r.out);
  assert.equal(fs.readFileSync(path.join(home, '.mcp.json'), 'utf8'), '{"mine": "mcp"}\n');
});
