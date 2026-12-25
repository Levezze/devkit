// The guards that keep skill-sync away from files devkit did not make. Each was once switched off
// with every check still passing, so each test here looks at the user's own bytes, not only at the
// report. Every test uses a throwaway root and home.
// Run: node --test test/skill-sync-guards.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { importExternalSkills, syncAllSkills, syncInstalledSkillLinks } from '../src/skill-sync.js';

function sandbox(t) {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'devkit-guards-')));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const rootDir = path.join(base, 'root');
  const homeDir = path.join(base, 'home');
  fs.mkdirSync(path.join(rootDir, 'skills'), { recursive: true });
  fs.mkdirSync(homeDir, { recursive: true });
  return { rootDir, homeDir };
}

function write(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

const skillText = (name, body = '') => `---\nname: ${name}\ndescription: Test skill ${name}.\n---\n${body}`;

test("a user's own folder at a devkit skill's name is reported and keeps its files", (t) => {
  const { rootDir, homeDir } = sandbox(t);
  write(path.join(rootDir, 'skills', 'alpha', 'SKILL.md'), skillText('alpha'));
  const mine = path.join(homeDir, '.claude', 'skills', 'alpha');
  write(path.join(mine, 'SKILL.md'), skillText('alpha', 'my own version\n'));
  write(path.join(mine, 'notes.md'), 'my notes\n');

  for (const sync of [syncInstalledSkillLinks, options => syncAllSkills(options).links]) {
    const links = sync({ rootDir, homeDir, apply: true, environments: ['claude'] });
    assert.ok(fs.lstatSync(mine).isDirectory(), 'the folder was replaced');
    assert.equal(fs.readFileSync(path.join(mine, 'notes.md'), 'utf8'), 'my notes\n');
    assert.equal(fs.readFileSync(path.join(mine, 'SKILL.md'), 'utf8'), skillText('alpha', 'my own version\n'));
    assert.ok(links.bigGaps.some(g => g.skill === 'alpha' && /exists but is not a symlink/.test(g.reason)), JSON.stringify(links));
    assert.deepEqual(links.fixed, []);
  }
});

test("a user's own file at a devkit skill's name is reported and kept", (t) => {
  const { rootDir, homeDir } = sandbox(t);
  write(path.join(rootDir, 'skills', 'alpha', 'SKILL.md'), skillText('alpha'));
  const mine = path.join(homeDir, '.codex', 'skills', 'alpha');
  write(mine, 'a plain file\n');

  const { bigGaps } = syncInstalledSkillLinks({ rootDir, homeDir, apply: true, environments: ['codex'] });

  assert.equal(fs.readFileSync(mine, 'utf8'), 'a plain file\n');
  assert.ok(bigGaps.some(g => g.skill === 'alpha' && /exists but is not a symlink/.test(g.reason)), JSON.stringify(bigGaps));
});

test('a force-import with two different sources takes neither, and both stay', (t) => {
  const { rootDir, homeDir } = sandbox(t);
  const sources = {
    claude: path.join(homeDir, '.claude', 'skills', 'mine', 'SKILL.md'),
    codex: path.join(homeDir, '.codex', 'skills', 'mine', 'SKILL.md'),
  };
  for (const [env, file] of Object.entries(sources)) write(file, skillText('mine', `${env} copy\n`));

  const { imports } = syncAllSkills({ rootDir, homeDir, apply: true, environments: ['claude', 'codex'], forceImports: ['mine'] });

  assert.ok(imports.errors.some(e => e.skill === 'mine' && /multiple sources.*claude\/mine.*codex\/mine/.test(e.message)), JSON.stringify(imports));
  assert.deepEqual(imports.imported, []);
  assert.equal(fs.existsSync(path.join(rootDir, 'skills', 'mine')), false, 'one copy was imported');
  for (const [env, file] of Object.entries(sources)) assert.equal(fs.readFileSync(file, 'utf8'), skillText('mine', `${env} copy\n`));
});

test('a force-import of a folder with no SKILL.md is refused, and the folder stays', (t) => {
  const { rootDir, homeDir } = sandbox(t);
  const notes = path.join(homeDir, '.claude', 'skills', 'folder', 'notes.md');
  write(notes, 'not a skill\n');

  const options = { rootDir, homeDir, apply: true, environments: ['claude'], forceImports: ['claude/folder'] };
  for (const imports of [importExternalSkills(options), syncAllSkills(options).imports]) {
    assert.ok(imports.errors.some(e => e.skill === 'folder' && /missing SKILL\.md/.test(e.message)), JSON.stringify(imports));
    assert.deepEqual(imports.imported, []);
  }
  assert.equal(fs.existsSync(path.join(rootDir, 'skills', 'folder')), false, 'the folder was imported');
  assert.equal(fs.readFileSync(notes, 'utf8'), 'not a skill\n');
});

test('an import that fails half-way leaves no partial skill, and the next run finishes it', (t) => {
  const { rootDir, homeDir } = sandbox(t);
  write(path.join(homeDir, '.claude', 'skills', 'mine', 'SKILL.md'), skillText('mine'));
  write(path.join(homeDir, '.claude', 'skills', 'mine', 'notes.md'), 'notes\n');
  const options = { rootDir, homeDir, apply: true, environments: ['claude'], forceImports: ['mine'] };
  const real = fs.cpSync;
  t.mock.method(fs, 'cpSync', (from, to, ...rest) => {
    real(from, to, ...rest);
    fs.rmSync(path.join(to, 'notes.md'));
    throw new Error('injected full disk');
  });
  const failed = importExternalSkills(options);
  assert.match(failed.errors[0]?.message ?? '', /injected full disk/);
  assert.deepEqual(fs.readdirSync(path.join(rootDir, 'skills')), []);
  t.mock.restoreAll();
  assert.deepEqual(importExternalSkills(options).imported.map(i => i.skill), ['mine']);
  assert.equal(fs.readFileSync(path.join(rootDir, 'skills', 'mine', 'notes.md'), 'utf8'), 'notes\n');
});
