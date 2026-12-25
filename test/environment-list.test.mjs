// A list of environments (DEVKIT_AI_ENVS, --envs) that names one devkit does not know stops every
// command the same way: the name is said, nothing changes, exit 2. A typo must not widen a run to
// all four tools, drop one silently, or turn a sync into a no-op that reports all is well.
// Run: node --test test/environment-list.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { syncAllSkills } from '../src/skill-sync.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function run(t, script, { args = [], env = {} } = {}) {
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'devkit-envs-')));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const r = spawnSync(process.execPath, [path.join(ROOT, script), ...args], {
    cwd: ROOT,
    env: { PATH: process.env.PATH, HOME: home, DEVKIT_ENV_FILE: path.join(home, 'devkit.env'), DEVKIT_REPO_URL: '', ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
    encoding: 'utf8',
    timeout: 60000,
  });
  return { status: r.status, out: r.stdout + r.stderr, written: fs.readdirSync(home) };
}

const COMMANDS = {
  'an install': value => ['install.js', { args: ['--yes'], env: { DEVKIT_AI_ENVS: value } }],
  "an install's dry run": value => ['install.js', { env: { DEVKIT_AI_ENVS: value } }],
  'an uninstall': value => ['install.js', { args: ['--uninstall-sections', '--yes'], env: { DEVKIT_AI_ENVS: value } }],
  'a sync': value => ['scripts/sync-skills.js', { args: ['--apply'], env: { DEVKIT_AI_ENVS: value } }],
  'a sync with --envs': value => ['scripts/sync-skills.js', { args: ['--apply', `--envs=${value}`] }],
};

for (const [what, command] of Object.entries(COMMANDS)) {
  test(`${what} refuses a list with an unknown name, alone or beside a known one`, (t) => {
    for (const value of ['claud', 'codex,claud', 'Claude']) {
      const r = run(t, ...command(value));
      const unknown = value.split(',').at(-1);
      assert.equal(r.status, 2, `${value}: ${r.out}`);
      assert.match(r.out, new RegExp(`names ${unknown}, which devkit does not know`), r.out);
      assert.match(r.out, /claude, codex, cursor, antigravity/, 'the known names are not listed');
      assert.match(r.out, /Nothing was changed/, r.out);
      assert.match(r.out, what === 'a sync with --envs' ? /--envs=/ : /DEVKIT_AI_ENVS=/, 'where the list came from is not said');
      assert.deepEqual(r.written, [], `${value}: something was written`);
    }
  });
}

test('an unset or empty list still means every environment for an install and a sync', (t) => {
  for (const env of [{}, { DEVKIT_AI_ENVS: '' }]) {
    const install = run(t, 'install.js', { env });
    assert.equal(install.status, 0, install.out);
    assert.match(install.out, /Environments: Claude Code, Codex, Cursor, Antigravity/, install.out);
    const sync = run(t, 'scripts/sync-skills.js', { env });
    for (const name of ['claude', 'codex', 'cursor', 'antigravity']) assert.match(sync.out, new RegExp(`- ${name}/`), sync.out);
  }
});

test('a list of known names still limits the run, spaces and a trailing comma allowed', (t) => {
  const install = run(t, 'install.js', { env: { DEVKIT_AI_ENVS: ' codex, cursor,' } });
  assert.match(install.out, /Environments: Codex, Cursor\n/, install.out);
  const sync = run(t, 'scripts/sync-skills.js', { args: ['--envs= codex, cursor,'] });
  assert.match(sync.out, /- codex\//, sync.out);
  assert.match(sync.out, /- cursor\//, sync.out);
  assert.doesNotMatch(sync.out, /- (claude|antigravity)\//, sync.out);
});

test('syncAllSkills itself refuses an unknown name before it writes anything', (t) => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'devkit-envs-'));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const skill = path.join(base, 'skills', 'alpha');
  fs.mkdirSync(skill, { recursive: true });
  fs.writeFileSync(path.join(skill, 'SKILL.md'), '---\nname: alpha\ndescription: Test skill alpha.\n---\n');
  assert.throws(() => syncAllSkills({ rootDir: base, homeDir: path.join(base, 'home'), apply: true, environments: ['codex', 'claud'] }), /claud/);
  assert.deepEqual(fs.readdirSync(skill), ['SKILL.md']);
  assert.equal(fs.existsSync(path.join(base, 'home')), false);
});

// The whole-machine setup reads the list first, and hands install.js a cleaned one. Only its
// selection runs here, never `main`: that would install things on this machine.
test('bootstrap.sh stops at an unknown name, before it installs anything', () => {
  const script = fs.readFileSync(path.join(ROOT, 'bootstrap.sh'), 'utf8');
  const main = script.slice(script.indexOf('\nmain() {'));
  assert.ok(main.indexOf('select_ai_environments') < main.search(/^ *install_/m), 'the list is read after something was installed');
  const functions = script.replace(/^main "\$@"$/m, '');
  assert.notEqual(functions, script);
  const select = value => spawnSync('bash', ['-c', `${functions}\nselect_ai_environments\necho "chosen: $(selected_ai_envs_csv)"`], {
    env: { PATH: process.env.PATH, HOME: os.tmpdir(), DEVKIT_AI_ENVS: value }, input: '', encoding: 'utf8', timeout: 30000,
  });
  for (const value of ['claud', 'codex,claud', 'claud?', 'clau*']) {
    const r = select(value);
    assert.equal(r.status, 2, r.stdout + r.stderr);
    assert.match(r.stdout + r.stderr, /names clau\S*, which devkit does not know.*claude, codex, cursor, antigravity.*Nothing was changed/);
  }
  assert.match(select('codex, agy').stdout, /chosen: codex,antigravity/);
});
