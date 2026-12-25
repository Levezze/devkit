// The guards that keep skill-sync away from files devkit did not make. Each was once switched off
// with every check still passing, so each test here looks at the user's own bytes, not only at the
// report. Every test uses a throwaway root and home.
// Run: node --test test/skill-sync-guards.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { importExternalSkills, syncAllSkills, syncInstalledSkillLinks, syncSkillMetadata } from '../src/skill-sync.js';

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

test('a link to a skill devkit no longer has is removed, and only that', (t) => {
  const { rootDir, homeDir } = sandbox(t);
  write(path.join(rootDir, 'skills', 'alpha', 'SKILL.md'), skillText('alpha'));
  const other = path.join(path.dirname(rootDir), 'other', 'skills');
  fs.mkdirSync(other, { recursive: true });
  const skills = path.join(homeDir, '.claude', 'skills');
  write(path.join(skills, 'mine', 'SKILL.md'), skillText('mine'));
  const link = (name, target) => fs.symlinkSync(target, path.join(skills, name));
  link('gone', path.join(rootDir, 'skills', 'gone'));
  link('elsewhere', path.join(other, 'elsewhere'));
  link('unmounted', path.join(path.dirname(rootDir), 'not-there', 'skills', 'unmounted'));
  link('deeper', path.join(rootDir, 'skills', 'alpha', 'deeper'));
  link('detour', `${rootDir}/skills/alpha/../detour`);
  link('alias', path.join(rootDir, 'skills', 'gone'));
  for (const name of ['listed', 'listed-here', 'listed-elsewhere']) link(name, path.join(rootDir, 'skills', name));
  const ignoredSkills = ['listed', 'claude/listed-here', 'codex/listed-elsewhere'];
  const there = () => fs.readdirSync(skills).sort();
  const before = there();

  const dry = syncInstalledSkillLinks({ rootDir, homeDir, environments: ['claude'], ignoredSkills });
  assert.ok(dry.fixed.some(f => f.skill === 'gone' && /removed/.test(f.reason)), JSON.stringify(dry.fixed));
  assert.deepEqual(there(), before, 'a dry run changed something');

  const { fixed, bigGaps } = syncInstalledSkillLinks({ rootDir, homeDir, apply: true, environments: ['claude'], ignoredSkills });
  assert.deepEqual(fixed.filter(f => /removed/.test(f.reason)).map(f => f.skill).sort(), ['gone', 'listed-elsewhere']);
  assert.deepEqual(there(), ['alias', 'alpha', 'deeper', 'detour', 'elsewhere', 'listed', 'listed-here', 'mine', 'unmounted']);
  assert.deepEqual(bigGaps.map(g => g.skill).sort(), ['alias', 'deeper', 'detour', 'elsewhere', 'mine', 'unmounted']);
});

test('a dead link of a replicated skill is replaced where an owner copy is, and removed where none is', (t) => {
  const { rootDir, homeDir } = sandbox(t);
  const options = { rootDir, homeDir, environments: ['claude', 'codex'], replicateSkills: ['owned', 'dropped'] };
  const owner = path.join(homeDir, '.claude', 'skills', 'owned');
  write(path.join(owner, 'SKILL.md'), skillText('owned'));
  fs.mkdirSync(path.join(homeDir, '.codex', 'skills'), { recursive: true });
  const dead = [['.codex', 'owned'], ['.codex', 'dropped'], ['.claude', 'dropped']].map(([env, name]) => {
    const link = path.join(homeDir, env, 'skills', name);
    fs.symlinkSync(path.join(rootDir, 'skills', name), link);
    return link;
  });
  const plan = ({ replicate, links }) => [replicate.fixed, links.fixed].map(l => l.map(f => `${f.environment}/${f.skill}`).sort());
  const planned = plan(syncAllSkills(options));
  assert.deepEqual(planned, [['codex/owned'], ['claude/dropped', 'codex/dropped']]);
  const applied = syncAllSkills({ ...options, apply: true });
  assert.deepEqual(plan(applied), planned, 'the dry run promised something else');
  assert.deepEqual([...applied.replicate.bigGaps, ...applied.links.bigGaps], [], 'it settled the link and still asks the user');
  assert.equal(fs.readlinkSync(dead[0]), owner);
  for (const link of dead.slice(1)) assert.ok(!fs.lstatSync(link, { throwIfNoEntry: false }), link);
  const again = syncAllSkills(options);
  assert.deepEqual([...plan(again), again.replicate.bigGaps, again.links.bigGaps], [[], [], [], []]);
});

test('a dead link under another spelling of the listed name is removed without asking the user', (t) => {
  // On a volume that minds case, the listed name is a skill that isn't there, and the link just as dead.
  const { rootDir, homeDir } = sandbox(t);
  const link = path.join(homeDir, '.claude', 'skills', 'dropped');
  fs.mkdirSync(path.dirname(link), { recursive: true });
  fs.symlinkSync(path.join(rootDir, 'skills', 'dropped'), link);
  const { replicate, links } = syncAllSkills({ rootDir, homeDir, apply: true, environments: ['claude', 'codex'], replicateSkills: ['Dropped'] });
  assert.deepEqual([...replicate.bigGaps, ...links.bigGaps], []);
  assert.deepEqual(links.fixed.map(f => `${f.environment}/${f.skill}`), ['claude/dropped']);
  assert.ok(!fs.lstatSync(link, { throwIfNoEntry: false }));
});

test("a listed skill's dead link is reported by a run that leaves claude out, and stays", (t) => {
  const { rootDir, homeDir } = sandbox(t);
  const link = path.join(homeDir, '.claude', 'skills', 'dropped');
  fs.mkdirSync(path.dirname(link), { recursive: true });
  fs.symlinkSync(path.join(rootDir, 'skills', 'dropped'), link);
  const { replicate, links } = syncAllSkills({ rootDir, homeDir, apply: true, environments: ['codex'], replicateSkills: ['dropped'] });
  assert.match(replicate.bigGaps.find(g => g.skill === 'dropped')?.reason ?? '', /owner copy .*dropped is a symlink/);
  assert.deepEqual(links.fixed, []);
  assert.ok(fs.lstatSync(link).isSymbolicLink());
});

test("a dead link that can't be removed is reported, and the sync goes on", (t) => {
  const { rootDir, homeDir } = sandbox(t);
  write(path.join(rootDir, 'skills', 'alpha', 'SKILL.md'), skillText('alpha'));
  fs.mkdirSync(path.join(homeDir, '.claude', 'skills'), { recursive: true });
  fs.symlinkSync(path.join(rootDir, 'skills', 'gone'), path.join(homeDir, '.claude', 'skills', 'gone'));
  t.mock.method(fs, 'unlinkSync', () => { throw new Error('injected EACCES'); });
  const { fixed, bigGaps } = syncInstalledSkillLinks({ rootDir, homeDir, apply: true, environments: ['claude', 'codex'] });
  assert.match(bigGaps.find(g => g.skill === 'gone')?.reason ?? '', /failed to remove .*injected EACCES/);
  assert.deepEqual(fixed.map(f => `${f.environment}/${f.skill}`), ['claude/alpha', 'codex/alpha']);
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

test("an import stops at a file of the user's under that name in devkit/skills", (t) => {
  const { rootDir, homeDir } = sandbox(t);
  // The external skill is itself a link, which a rename could put over a file.
  const elsewhere = path.join(homeDir, 'elsewhere');
  write(path.join(elsewhere, 'SKILL.md'), skillText('mine'));
  fs.mkdirSync(path.join(homeDir, '.claude', 'skills'), { recursive: true });
  fs.symlinkSync(elsewhere, path.join(homeDir, '.claude', 'skills', 'mine'));
  write(path.join(rootDir, 'skills', 'mine'), 'my notes\n');
  for (const apply of [false, true]) {
    const { imported, errors } = importExternalSkills({ rootDir, homeDir, apply, environments: ['claude'], forceImports: ['mine'] });
    assert.deepEqual(imported, []);
    assert.match(errors[0]?.message ?? '', /already there and is not a skill/);
  }
  assert.equal(fs.readFileSync(path.join(rootDir, 'skills', 'mine'), 'utf8'), 'my notes\n');
});

test('importing a skill that is a link copies the skill, and the link then leads to the copy', (t) => {
  const { rootDir, homeDir } = sandbox(t);
  const elsewhere = path.join(homeDir, 'elsewhere', 'mine');
  write(path.join(elsewhere, 'SKILL.md'), skillText('mine'));
  const link = path.join(homeDir, '.claude', 'skills', 'mine');
  fs.mkdirSync(path.dirname(link), { recursive: true });
  fs.symlinkSync(elsewhere, link);
  const copy = path.join(rootDir, 'skills', 'mine');
  for (const round of [1, 2]) {
    syncAllSkills({ rootDir, homeDir, apply: true, environments: ['claude'], forceImports: ['mine'] });
    assert.ok(fs.lstatSync(copy).isDirectory(), `round ${round}: devkit/skills holds a link, not the skill`);
    assert.equal(fs.readFileSync(path.join(copy, 'SKILL.md'), 'utf8'), skillText('mine'), `round ${round}`);
    assert.equal(fs.readlinkSync(link), copy, `round ${round}`);
  }
  assert.equal(fs.readFileSync(path.join(elsewhere, 'SKILL.md'), 'utf8'), skillText('mine'));
});

test("with a skills folder that links into the checkout, a sync leaves all of it alone, links included", (t) => {
  const { rootDir, homeDir } = sandbox(t);
  const skills = path.join(rootDir, 'skills');
  write(path.join(skills, 'alpha', 'SKILL.md'), skillText('alpha'));
  const elsewhere = path.join(homeDir, 'elsewhere', 'mine');
  write(path.join(elsewhere, 'SKILL.md'), skillText('mine'));
  fs.symlinkSync(elsewhere, path.join(skills, 'mine'));
  fs.symlinkSync(path.join(skills, 'nothing'), path.join(skills, 'draft'));
  fs.mkdirSync(path.join(homeDir, '.claude'));
  fs.symlinkSync(skills, path.join(homeDir, '.claude', 'skills'));
  const { links, imports } = syncAllSkills({ rootDir, homeDir, apply: true, environments: ['claude'], forceImports: ['mine'] });
  assert.deepEqual(links.bigGaps.filter(g => g.skill === 'alpha'), []);
  assert.deepEqual(imports.imported, []);
  assert.equal(fs.readlinkSync(path.join(skills, 'mine')), elsewhere);
  assert.equal(fs.readlinkSync(path.join(skills, 'draft')), path.join(skills, 'nothing'));
  assert.ok(fs.lstatSync(path.join(skills, 'alpha')).isDirectory());
});

test('the generated metadata is never written through a link out of the skill', (t) => {
  for (const linked of ['agents', 'agents/openai.yaml']) {
    const { rootDir, homeDir } = sandbox(t);
    const elsewhere = path.join(homeDir, 'elsewhere');
    write(path.join(elsewhere, 'openai.yaml'), 'mine\n');
    const skill = path.join(rootDir, 'skills', 'mine');
    write(path.join(skill, 'SKILL.md'), skillText('mine'));
    const link = path.join(skill, linked);
    fs.mkdirSync(path.dirname(link), { recursive: true });
    fs.symlinkSync(linked === 'agents' ? elsewhere : path.join(elsewhere, 'openai.yaml'), link);

    for (const apply of [false, true]) {
      const metadata = syncSkillMetadata(rootDir, { apply });
      assert.equal(fs.readFileSync(path.join(elsewhere, 'openai.yaml'), 'utf8'), 'mine\n', linked);
      if (linked === 'agents') assert.match(metadata.errors[0]?.message ?? '', /agents is not a folder of its own/);
      else assert.deepEqual(metadata.updated, ['mine']);
    }
  }
});

test('an import copies the skill, not the clone it links to, and links inside it stay inside', (t) => {
  const { rootDir, homeDir } = sandbox(t);
  const clone = path.join(homeDir, 'src', 'mine');
  write(path.join(clone, 'SKILL.md'), skillText('mine'));
  write(path.join(clone, '.git', 'config'), '[core]\n');
  fs.symlinkSync('SKILL.md', path.join(clone, 'AGENTS.md'));
  fs.mkdirSync(path.join(homeDir, '.claude', 'skills'), { recursive: true });
  // On a volume that ignores case, the link can spell the folder another way than the disk does.
  const respelled = path.join(homeDir, 'SRC', 'mine');
  fs.symlinkSync(fs.existsSync(respelled) ? respelled : clone, path.join(homeDir, '.claude', 'skills', 'mine'));
  importExternalSkills({ rootDir, homeDir, apply: true, environments: ['claude'], forceImports: ['mine'] });
  const copy = path.join(rootDir, 'skills', 'mine');
  assert.deepEqual(fs.readdirSync(copy).sort(), ['AGENTS.md', 'SKILL.md']);
  assert.equal(fs.readlinkSync(path.join(copy, 'AGENTS.md')), 'SKILL.md');
});

test('an import says what a link in devkit/skills leads to, and knows a skill under another spelling', (t) => {
  const { rootDir, homeDir } = sandbox(t);
  const skills = path.join(rootDir, 'skills');
  write(path.join(homeDir, '.claude', 'skills', 'mine', 'SKILL.md'), skillText('mine'));
  fs.symlinkSync(path.join(homeDir, 'elsewhere'), path.join(skills, 'mine'));
  const options = { rootDir, homeDir, apply: true, environments: ['claude'] };
  assert.match(importExternalSkills({ ...options, forceImports: ['mine'] }).errors[0]?.message ?? '', /is a link to .*elsewhere, not a skill of its own/);

  write(path.join(skills, 'tdd', 'SKILL.md'), skillText('tdd'));
  if (!fs.existsSync(path.join(skills, 'TDD'))) return; // a volume that minds case: two skills
  write(path.join(homeDir, '.claude', 'skills', 'tdd', 'SKILL.md'), skillText('tdd'));
  const { current, errors } = importExternalSkills({ ...options, forceImports: ['TDD'] });
  assert.deepEqual([current.map(c => c.skill), errors], [['TDD'], []]);
});

test('a clone that sits in the skills folder itself is not imported: that would delete its history', (t) => {
  const { rootDir, homeDir } = sandbox(t);
  const clone = path.join(homeDir, '.claude', 'skills', 'mine');
  write(path.join(clone, 'SKILL.md'), skillText('mine'));
  write(path.join(clone, '.git', 'config'), '[core]\n');
  const { imports } = syncAllSkills({ rootDir, homeDir, apply: true, environments: ['claude'], forceImports: ['mine'] });
  assert.match(imports.errors[0]?.message ?? '', /is a git clone/);
  assert.equal(fs.readFileSync(path.join(clone, '.git', 'config'), 'utf8'), '[core]\n');
  assert.ok(!fs.existsSync(path.join(rootDir, 'skills', 'mine')));
});

test('a skill with a link that leads out of it is not imported, and stays as it was', (t) => {
  const shapes = {
    'a path out of the skill': (skill, shared, link) => fs.symlinkSync('../../shared.md', link),
    'an absolute path': (skill, shared, link) => fs.symlinkSync(shared, link),
    'a path out through another link': (skill, shared, link) => {
      fs.symlinkSync('..', path.join(skill, 'docs', 'up'));
      fs.symlinkSync('up/../shared.md', link);
    },
  };
  for (const [shape, make] of Object.entries(shapes)) {
    const { rootDir, homeDir } = sandbox(t);
    const skill = path.join(homeDir, '.claude', 'skills', 'mine');
    const shared = path.join(homeDir, '.claude', 'skills', 'shared.md');
    write(path.join(skill, 'SKILL.md'), skillText('mine'));
    write(shared, 'shared\n');
    fs.mkdirSync(path.join(skill, 'docs'));
    const link = path.join(skill, 'docs', 'more.md');
    make(skill, shared, link);
    const { imports } = syncAllSkills({ rootDir, homeDir, apply: true, environments: ['claude'], forceImports: ['mine'] });
    assert.match(imports.errors[0]?.message ?? '', /docs\/more\.md is a link that leads out of the skill/, shape);
    assert.ok(fs.lstatSync(skill).isDirectory(), shape);
    assert.equal(fs.readFileSync(link, 'utf8'), 'shared\n', shape);
    assert.ok(!fs.existsSync(path.join(rootDir, 'skills', 'mine')), shape);
  }
});

for (const [where, target] of [["into a clone's .git", '.git/hooks'], ['to nothing', 'not-there']]) test(`a link ${where} stops the import, since the copy would have none`, (t) => {
  const { rootDir, homeDir } = sandbox(t);
  const clone = path.join(homeDir, 'src', 'mine');
  write(path.join(clone, 'SKILL.md'), skillText('mine'));
  write(path.join(clone, '.git', 'hooks', 'pre-commit'), 'x\n');
  fs.symlinkSync(target, path.join(clone, 'hooks'));
  fs.mkdirSync(path.join(homeDir, '.claude', 'skills'), { recursive: true });
  fs.symlinkSync(clone, path.join(homeDir, '.claude', 'skills', 'mine'));
  const { errors } = importExternalSkills({ rootDir, homeDir, apply: true, environments: ['claude'], forceImports: ['mine'] });
  assert.match(errors[0]?.message ?? '', /hooks is a link that leads out of the skill, or nowhere/);
});

test("an imported skill's own metadata is kept beside the generated one", (t) => {
  const { rootDir, homeDir } = sandbox(t);
  const skill = path.join(homeDir, '.claude', 'skills', 'mine');
  write(path.join(skill, 'SKILL.md'), skillText('mine'));
  write(path.join(skill, 'agents', 'openai.yaml'), 'interface:\n  icon_small: "mine.png"\n');
  syncAllSkills({ rootDir, homeDir, apply: true, environments: ['claude'], forceImports: ['mine'] });
  const agents = path.join(rootDir, 'skills', 'mine', 'agents');
  assert.match(fs.readFileSync(path.join(agents, 'openai.yaml'), 'utf8'), /display_name/);
  assert.match(fs.readFileSync(path.join(agents, 'openai.yaml.original'), 'utf8'), /mine\.png/);
});

test('a name that is free where the skill came from and taken in the copy stops the import', (t) => {
  const { rootDir, homeDir } = sandbox(t);
  const skill = path.join(homeDir, '.claude', 'skills', 'mine');
  write(path.join(skill, 'SKILL.md'), skillText('mine'));
  write(path.join(skill, 'agents', 'openai.yaml'), 'mine\n');
  const { cpSync } = fs;
  // Stands in for a volume that ignores case, where a differently spelled `.ORIGINAL` is the same file.
  t.mock.method(fs, 'cpSync', (from, to, options) => {
    cpSync(from, to, options);
    write(path.join(to, 'agents', 'openai.yaml.original'), 'older\n');
  });
  const { imports } = syncAllSkills({ rootDir, homeDir, apply: true, environments: ['claude'], forceImports: ['mine'] });
  assert.match(imports.errors[0]?.message ?? '', /original is already there/);
  assert.equal(fs.readFileSync(path.join(skill, 'agents', 'openai.yaml'), 'utf8'), 'mine\n');
  assert.deepEqual(fs.readdirSync(path.join(rootDir, 'skills')), []);
});

test('an import copies the folder the disk leads to, not the one the link spells', (t) => {
  const { rootDir, homeDir } = sandbox(t);
  const [near, far] = ['near', 'far'].map(name => path.join(homeDir, name));
  write(path.join(near, 'mine', 'SKILL.md'), skillText('mine', 'the wrong one\n'));
  write(path.join(far, 'mine', 'SKILL.md'), skillText('mine', 'the right one\n'));
  fs.mkdirSync(path.join(far, 'sub'));
  fs.symlinkSync(path.join(far, 'sub'), path.join(near, 'hop'));
  fs.mkdirSync(path.join(homeDir, '.claude', 'skills'), { recursive: true });
  fs.symlinkSync(`${near}/hop/../mine`, path.join(homeDir, '.claude', 'skills', 'mine'));
  const { imports } = syncAllSkills({ rootDir, homeDir, apply: true, environments: ['claude'], forceImports: ['mine'] });
  assert.deepEqual(imports.errors, []);
  assert.match(fs.readFileSync(path.join(rootDir, 'skills', 'mine', 'SKILL.md'), 'utf8'), /the right one/);
});

test('an import that has no place to keep the metadata stops, and the skill stays as it was', (t) => {
  for (const [why, make] of Object.entries({
    'openai\.yaml\.original is where': (skill) => {
      write(path.join(skill, 'agents', 'openai.yaml'), 'mine\n');
      write(path.join(skill, 'agents', 'openai.yaml.original'), 'older\n');
    },
    'agents is not a folder of its own': (skill) => {
      write(path.join(skill, 'metadata', 'openai.yaml'), 'mine\n');
      fs.symlinkSync('metadata', path.join(skill, 'agents'));
    },
  })) {
    const { rootDir, homeDir } = sandbox(t);
    const skill = path.join(homeDir, '.claude', 'skills', 'mine');
    write(path.join(skill, 'SKILL.md'), skillText('mine'));
    make(skill);
    const before = fs.readdirSync(skill, { recursive: true }).sort();
    for (const apply of [false, true]) {
      const { imports } = syncAllSkills({ rootDir, homeDir, apply, environments: ['claude'], forceImports: ['mine'] });
      assert.match(imports.errors[0]?.message ?? '', new RegExp(why));
    }
    assert.ok(fs.lstatSync(skill).isDirectory(), why);
    assert.deepEqual(fs.readdirSync(skill, { recursive: true }).sort(), before);
    assert.deepEqual(fs.readdirSync(path.join(rootDir, 'skills')), []);
  }
});

test("a link that spells devkit's path and leads elsewhere through a `..` is not current", (t) => {
  const { rootDir, homeDir } = sandbox(t);
  const skills = path.join(rootDir, 'skills');
  const outside = path.join(homeDir, 'outside');
  write(path.join(outside, 'mine', 'SKILL.md'), skillText('mine'));
  fs.mkdirSync(path.join(outside, 'sub'));
  fs.symlinkSync(path.join(outside, 'sub'), path.join(skills, 'hop'));
  const link = path.join(homeDir, '.claude', 'skills', 'mine');
  fs.mkdirSync(path.dirname(link), { recursive: true });
  fs.symlinkSync(`${skills}/hop/../mine`, link);
  const { imports, links } = syncAllSkills({ rootDir, homeDir, apply: true, environments: ['claude'], forceImports: ['mine'] });
  assert.deepEqual([imports.errors, links.bigGaps], [[], []]);
  assert.equal(fs.realpathSync.native(link), path.join(skills, 'mine'));
});

test('two files of a skill that are one in the copy stop the import, and both stay', (t) => {
  const { rootDir, homeDir } = sandbox(t);
  const skill = path.join(homeDir, '.claude', 'skills', 'mine');
  write(path.join(skill, 'SKILL.md'), skillText('mine'));
  write(path.join(skill, 'notes.md'), 'mine\n');
  const { cpSync } = fs;
  // Stands in for a checkout that ignores case: `NOTES.md` was copied just before `notes.md`.
  t.mock.method(fs, 'cpSync', (from, to, options) => cpSync(from, to, {
    ...options,
    filter: (src, dest) => {
      if (path.basename(src) === 'notes.md') fs.writeFileSync(dest, 'the other one\n');
      return options.filter(src, dest);
    },
  }));
  const { imports } = syncAllSkills({ rootDir, homeDir, apply: true, environments: ['claude'], forceImports: ['mine'] });
  assert.match(imports.errors[0]?.message ?? '', /notes\.md has the name of another file/);
  assert.equal(fs.readFileSync(path.join(skill, 'notes.md'), 'utf8'), 'mine\n');
  assert.ok(fs.lstatSync(skill).isDirectory());
  assert.deepEqual(fs.readdirSync(path.join(rootDir, 'skills')), []);
});
