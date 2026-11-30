// install.js and the instruction files: the devkit workflow section is added to each
// environment's user-level file, never replacing it. Every run uses a temp HOME.
// Run: node --test test/*.test.mjs
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { modes, packages, getFilesForPackages } from '../src/packages.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const URL = 'https://example.invalid/fork/devkit';
const TARGETS = ['.claude/CLAUDE.md', '.codex/AGENTS.md', '.cursor/AGENTS.md', '.gemini/AGENTS.md'];
const homes = [];
afterEach(() => { while (homes.length) fs.rmSync(homes.pop(), { recursive: true, force: true }); });

function freshHome() {
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'devkit-sections-')));
  homes.push(home);
  return home;
}

function write(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

const read = (home, rel) => fs.readFileSync(path.join(home, rel), 'utf8');

function install(home, { args = ['--yes'], env = {} } = {}) {
  const r = spawnSync(process.execPath, [path.join(ROOT, 'install.js'), ...args], {
    cwd: ROOT,
    env: { PATH: process.env.PATH, HOME: home, DEVKIT_ENV_FILE: path.join(home, 'devkit.env'), DEVKIT_REPO_URL: URL, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
    encoding: 'utf8',
    timeout: 30000,
  });
  return { ...r, out: r.stdout + r.stderr };
}

const WORKFLOW = fs.readFileSync(path.join(ROOT, 'claude', 'devkit-workflow.md'), 'utf8');

test('a fresh install creates each instruction file with the workflow section and nothing else', () => {
  const home = freshHome();
  const r = install(home);
  assert.equal(r.status, 0, r.out);
  for (const rel of TARGETS) {
    const text = read(home, rel);
    assert.ok(fs.lstatSync(path.join(home, rel)).isFile(), `${rel} is not a regular file`);
    assert.ok(text.startsWith(`<!-- devkit:begin workflow ${URL} -->\n## devkit workflow\n\nSource and updates: ${URL}\n\n`), `${rel}:\n${text}`);
    assert.ok(text.endsWith('<!-- devkit:end workflow -->\n'), rel);
    assert.ok(text.includes(WORKFLOW.split('\n').slice(2).join('\n').trimEnd()), `${rel} does not carry the workflow text`);
    assert.doesNotMatch(text, /devkit:begin personal/, `${rel} got the personal section by default`);
  }
  for (const gone of ['CLAUDE.md', '.cursor/CLAUDE.md']) {
    assert.equal(fs.existsSync(path.join(home, gone)), false, `${gone} is no longer a target`);
  }
});

test('an existing file keeps every byte and gains the section at the end; a re-run changes nothing', () => {
  const home = freshHome();
  const mine = '# My Codex rules\n\nbe brief';
  write(path.join(home, '.codex', 'AGENTS.md'), mine);
  assert.equal(install(home).status, 0);
  const once = read(home, '.codex/AGENTS.md');
  assert.ok(once.startsWith(`${mine}\n<!-- devkit:begin workflow ${URL} -->\n`), once);
  const r = install(home);
  assert.equal(r.status, 0, r.out);
  assert.equal(read(home, '.codex/AGENTS.md'), once);
  for (const rel of TARGETS) assert.equal(read(home, rel).match(/devkit:begin workflow/g).length, 1, rel);
});

test('a section installed from another URL is replaced in place', () => {
  const home = freshHome();
  const old = `top\n\n<!-- devkit:begin workflow https://old.invalid/a/devkit -->\nstale\n<!-- devkit:end workflow -->\nbottom\n`;
  write(path.join(home, '.gemini', 'AGENTS.md'), old);
  assert.equal(install(home).status, 0);
  const text = read(home, '.gemini/AGENTS.md');
  assert.equal(text.match(/devkit:begin workflow/g).length, 1);
  assert.ok(text.startsWith(`top\n\n<!-- devkit:begin workflow ${URL} -->\n`), text);
  assert.ok(text.endsWith('<!-- devkit:end workflow -->\nbottom\n'), text);
  assert.doesNotMatch(text, /stale|old\.invalid/);
});

test('no URL found: the marker has none and the source line is left out', () => {
  const home = freshHome();
  assert.equal(install(home, { env: { DEVKIT_REPO_URL: '' } }).status, 0);
  const text = read(home, '.claude/CLAUDE.md');
  assert.ok(text.startsWith('<!-- devkit:begin workflow -->\n## devkit workflow\n\n'), text);
  assert.doesNotMatch(text, /Source and updates/);
});

test('uninstall removes only the section: an existing file is byte-identical again', () => {
  const home = freshHome();
  const mine = '# Mine\r\n\r\nkeep this\r\n';
  write(path.join(home, '.claude', 'CLAUDE.md'), mine);
  assert.equal(install(home).status, 0);
  const r = install(home, { args: ['--uninstall-sections', '--yes'] });
  assert.equal(r.status, 0, r.out);
  assert.equal(read(home, '.claude/CLAUDE.md'), mine);
  // A file the installer created is left in place, empty, and said so.
  assert.equal(read(home, '.codex/AGENTS.md'), '');
  assert.match(r.out, /\.codex\/AGENTS\.md.*empty/, r.out);
});

test('uninstall without a terminal or --yes only lists what it would remove', () => {
  const home = freshHome();
  assert.equal(install(home).status, 0);
  const before = read(home, '.codex/AGENTS.md');
  const r = install(home, { args: ['--uninstall-sections'] });
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /would remove/i, r.out);
  assert.equal(read(home, '.codex/AGENTS.md'), before);
});

test('malformed markers fail the install and leave that file untouched', () => {
  const home = freshHome();
  const bad = 'x\n<!-- devkit:begin workflow -->\nno end here\n';
  write(path.join(home, '.cursor', 'AGENTS.md'), bad);
  const r = install(home);
  assert.notEqual(r.status, 0, r.out);
  assert.match(r.out, /devkit:begin workflow.*has no.*devkit:end workflow/, r.out);
  assert.equal(read(home, '.cursor/AGENTS.md'), bad);
  assert.match(read(home, '.codex/AGENTS.md'), /devkit:begin workflow/, 'one bad file stopped the others');
});

test('a symlinked target with no terminal is skipped: path, section and how to add it are printed', () => {
  const home = freshHome();
  const real = path.join(home, 'dotfiles', 'AGENTS.md');
  write(real, 'shared rules\n');
  fs.mkdirSync(path.join(home, '.codex'));
  fs.symlinkSync(real, path.join(home, '.codex', 'AGENTS.md'));
  const r = install(home);
  assert.equal(r.status, 0, r.out);
  assert.equal(fs.readFileSync(real, 'utf8'), 'shared rules\n');
  assert.ok(fs.lstatSync(path.join(home, '.codex', 'AGENTS.md')).isSymbolicLink());
  assert.ok(r.out.includes(real), 'the file the link resolves to is not named');
  assert.match(r.out, /git repo/i, r.out);
  assert.ok(r.out.includes(`<!-- devkit:begin workflow ${URL} -->`), 'the section is not printed');
  assert.ok(r.out.includes('<!-- devkit:end workflow -->'), 'the section is not printed whole');
  assert.match(r.out, /re-run .* in a terminal|paste/i, 'no way to add it is given');
});

test('an old devkit symlink is left in place and reported, at current and retired paths', () => {
  const home = freshHome();
  const personal = path.join(ROOT, 'claude', 'CLAUDE.md');
  const personalBefore = fs.readFileSync(personal, 'utf8');
  for (const rel of ['.codex/AGENTS.md', 'CLAUDE.md', '.cursor/CLAUDE.md']) {
    fs.mkdirSync(path.dirname(path.join(home, rel)), { recursive: true });
    fs.symlinkSync(personal, path.join(home, rel));
  }
  const r = install(home);
  assert.equal(r.status, 0, r.out);
  for (const rel of ['.codex/AGENTS.md', 'CLAUDE.md', '.cursor/CLAUDE.md']) {
    assert.equal(fs.readlinkSync(path.join(home, rel)), personal, `${rel} was changed`);
    assert.ok(r.out.includes(path.join(home, rel)), `${rel} is not reported:\n${r.out}`);
  }
  assert.match(r.out, /README/, 'the report does not point at the migration steps');
  assert.equal(fs.readFileSync(personal, 'utf8'), personalBefore, "devkit's claude/CLAUDE.md was written");
});

test('the personal package is off by default and opt-in through DEVKIT_PERSONAL=1', () => {
  assert.ok(packages.personal, 'no personal package');
  for (const mode of Object.values(modes)) assert.ok(!mode.packages.includes('personal'), `${mode.name} includes personal`);
  const full = getFilesForPackages(modes.full.packages);
  assert.ok(!full.some(f => f.src === 'claude/CLAUDE.md'), 'full mode installs claude/CLAUDE.md');
  assert.ok(packages.personal.files.every(f => f.mode === 'section' && f.section === 'personal'));

  const home = freshHome();
  assert.equal(install(home, { env: { DEVKIT_PERSONAL: '1' } }).status, 0);
  const text = read(home, '.claude/CLAUDE.md');
  assert.match(text, /^<!-- devkit:begin workflow /m);
  assert.match(text, /^<!-- devkit:begin personal /m);
  assert.ok(!fs.lstatSync(path.join(home, '.claude', 'CLAUDE.md')).isSymbolicLink());
});
