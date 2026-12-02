// Tests for the sync-skills replicate list (syncReplicatedSkills / syncAllSkills).
// Run: node --test scripts/test-skill-sync-replicate.mjs
//
// Every test builds its own throwaway rootDir + homeDir under the OS temp dir and passes
// both explicitly, so nothing here touches the real ~/.claude, ~/.codex, ~/.cursor or
// ~/.gemini trees.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  isBareSkillName,
  readReplicateList,
  syncReplicatedSkills,
  syncAllSkills,
} from '../src/skill-sync.js';

const TARGET_DIRS = {
  codex: ['.codex', 'skills'],
  cursor: ['.cursor', 'skills'],
  antigravity: ['.gemini', 'config', 'skills'],
};

// Registers removal with the test context the moment the tree exists, so it also runs when an
// assertion fails part-way through the test.
function sandbox(t) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'devkit-replicate-'));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const rootDir = path.join(base, 'root');
  const homeDir = path.join(base, 'home');
  fs.mkdirSync(path.join(rootDir, 'skills'), { recursive: true });
  fs.mkdirSync(homeDir, { recursive: true });
  return { base, rootDir, homeDir };
}

function writeSkill(dir, name) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    path.join(dir, 'SKILL.md'),
    `---\nname: ${name}\ndescription: Test skill ${name}.\n---\n\n# ${name}\n`,
  );
}

function ownerDir(homeDir, name) {
  return path.join(homeDir, '.claude', 'skills', name);
}

function targetPath(homeDir, environment, name) {
  return path.join(homeDir, ...TARGET_DIRS[environment], name);
}

function lexists(p) {
  try {
    fs.lstatSync(p);
    return true;
  } catch {
    return false;
  }
}

test('isBareSkillName accepts a single path component and rejects everything else', () => {
  for (const ok of ['cbc', 'cbc-orchestrator', 'skill_2', 'a.b']) {
    assert.equal(isBareSkillName(ok), true, `expected ${JSON.stringify(ok)} to be accepted`);
  }
  for (const bad of ['', '.', '..', '.hidden', 'a/b', '../escape', 'x/..', 'a\\b', '..\\x', 'nul\0byte', undefined, null, 42]) {
    assert.equal(isBareSkillName(bad), false, `expected ${JSON.stringify(bad)} to be rejected`);
  }
});

test('invalid replicate entries are reported as errors and never reach the filesystem', (t) => {
  const { homeDir, rootDir } = sandbox(t);
  // A real skill one level ABOVE ~/.claude/skills: an unvalidated '../escape' entry would
  // pass the owner check and plant a symlink at ~/.codex/escape, outside the skills dir.
  writeSkill(path.join(homeDir, '.claude', 'escape'), 'escape');
  const bad = ['../escape', 'a/b', 'a\\b', '', '.', '..', '.hidden'];

  const result = syncReplicatedSkills({ rootDir, homeDir, apply: true, replicateSkills: bad });

  assert.deepEqual(result.errors.map(e => e.skill).sort(), [...bad].sort());
  assert.equal(result.fixed.length, 0);
  assert.equal(result.bigGaps.length, 0);
  assert.equal(lexists(path.join(homeDir, '.codex', 'escape')), false);
  assert.equal(lexists(path.join(homeDir, '.codex')), false, 'no target dir should be created');
});

test('an owner that is itself a symlink is reported and the target link is left alone (no cycle)', (t) => {
  const { base, homeDir, rootDir } = sandbox(t);
  const realInstall = path.join(base, 'real-install', 'loopy');
  writeSkill(realInstall, 'loopy');
  const codexLink = targetPath(homeDir, 'codex', 'loopy');
  fs.mkdirSync(path.dirname(codexLink), { recursive: true });
  fs.symlinkSync(realInstall, codexLink);
  fs.mkdirSync(path.join(homeDir, '.claude', 'skills'), { recursive: true });
  fs.symlinkSync(codexLink, ownerDir(homeDir, 'loopy'));

  const result = syncReplicatedSkills({
    rootDir, homeDir, apply: true,
    environments: ['claude', 'codex'],
    replicateSkills: ['loopy'],
  });

  assert.equal(fs.readlinkSync(codexLink), realInstall, 'codex link must not be repointed at the owner');
  assert.equal(result.fixed.length, 0);
  assert.ok(result.bigGaps.some(g => g.skill === 'loopy' && /symlink/.test(g.reason)));
  // Both ends still resolve to the real install.
  assert.ok(fs.existsSync(path.join(ownerDir(homeDir, 'loopy'), 'SKILL.md')));
});

test('owner copy must be a real directory containing SKILL.md; absent owner stays inert', (t) => {
  const { homeDir, rootDir } = sandbox(t);
  fs.mkdirSync(ownerDir(homeDir, 'no-skill-md'), { recursive: true });
  fs.writeFileSync(ownerDir(homeDir, 'a-file'), 'not a directory');

  const result = syncReplicatedSkills({
    rootDir, homeDir, apply: true,
    replicateSkills: ['no-skill-md', 'a-file', 'absent'],
  });

  assert.equal(result.fixed.length, 0);
  const gapSkills = result.bigGaps.map(g => g.skill).sort();
  assert.deepEqual(gapSkills, ['a-file', 'no-skill-md']);
  assert.ok(result.current.some(c => c.skill === 'absent'), 'absent owner should be reported current (inert)');
  assert.equal(result.bigGaps.some(g => g.skill === 'absent'), false);
  for (const environment of Object.keys(TARGET_DIRS)) {
    for (const name of ['no-skill-md', 'a-file', 'absent']) {
      assert.equal(lexists(targetPath(homeDir, environment, name)), false, `${environment}/${name} was linked`);
    }
  }
});

test('duplicate replicate entries produce the same plan in dry run and apply', (t) => {
  const { homeDir, rootDir } = sandbox(t);
  writeSkill(ownerDir(homeDir, 'twice'), 'twice');
  const opts = { rootDir, homeDir, environments: ['claude', 'codex', 'cursor'], replicateSkills: ['twice', 'twice'] };

  const dry = syncReplicatedSkills({ ...opts, apply: false });
  const applied = syncReplicatedSkills({ ...opts, apply: true });

  assert.equal(dry.fixed.length, 2, 'one link per target env, not per duplicate entry');
  assert.deepEqual(dry.fixed, applied.fixed);
});

test('default invocation (no --envs) replicates to every non-owner environment, including Antigravity', (t) => {
  const { homeDir, rootDir } = sandbox(t);
  writeSkill(ownerDir(homeDir, 'fanout'), 'fanout');

  // scripts/sync-skills.js passes `environments: undefined` when --envs/DEVKIT_AI_ENVS are unset.
  const result = syncAllSkills({
    rootDir, homeDir, apply: true,
    environments: undefined,
    forceImports: [],
    ignoredSkills: [],
    replicateSkills: ['fanout'],
  });

  const owner = ownerDir(homeDir, 'fanout');
  for (const environment of Object.keys(TARGET_DIRS)) {
    const link = targetPath(homeDir, environment, 'fanout');
    assert.ok(fs.lstatSync(link).isSymbolicLink(), `${environment} link missing`);
    assert.equal(path.resolve(path.dirname(link), fs.readlinkSync(link)), owner);
  }
  assert.equal(fs.lstatSync(owner).isSymbolicLink(), false, 'owner env must not get a self-link');
  assert.deepEqual(
    result.replicate.fixed.map(f => f.environment).sort(),
    ['antigravity', 'codex', 'cursor'],
  );
  assert.equal(result.links.bigGaps.some(g => g.skill === 'fanout'), false);
});

test('a replicate name that also lives in devkit/skills is an ownership conflict: no links either way', (t) => {
  const { homeDir, rootDir } = sandbox(t);
  writeSkill(path.join(rootDir, 'skills', 'dual'), 'dual');
  writeSkill(ownerDir(homeDir, 'dual'), 'dual');
  const opts = {
    rootDir, homeDir, apply: true,
    environments: undefined,
    forceImports: [],
    ignoredSkills: [],
    replicateSkills: ['dual'],
  };

  const first = syncAllSkills(opts);
  const second = syncAllSkills(opts);

  for (const result of [first, second]) {
    assert.ok(result.replicate.conflicts.includes('dual'));
    assert.ok(result.replicate.bigGaps.some(g => g.skill === 'dual' && /conflict/i.test(g.reason)));
    assert.equal(result.replicate.fixed.some(f => f.skill === 'dual'), false);
    assert.equal(result.links.fixed.some(f => f.skill === 'dual'), false);
    assert.equal(result.links.bigGaps.some(g => g.skill === 'dual'), false, 'conflict reported once, not again by links');
  }
  assert.deepEqual(second.replicate, first.replicate);
  assert.deepEqual(second.links.fixed, first.links.fixed);
  for (const environment of Object.keys(TARGET_DIRS)) {
    assert.equal(lexists(targetPath(homeDir, environment, 'dual')), false, `${environment}/dual was linked`);
  }
  assert.equal(fs.lstatSync(ownerDir(homeDir, 'dual')).isSymbolicLink(), false, 'owner copy must not be relinked to devkit');
});

test('a replicate name being force-imported in this run is a conflict and is not imported', (t) => {
  const { homeDir, rootDir } = sandbox(t);
  writeSkill(ownerDir(homeDir, 'grab'), 'grab');
  writeSkill(targetPath(homeDir, 'codex', 'grab'), 'grab');

  const result = syncAllSkills({
    rootDir, homeDir, apply: true,
    environments: undefined,
    forceImports: ['codex/grab'],
    ignoredSkills: [],
    replicateSkills: ['grab'],
  });

  assert.ok(result.replicate.conflicts.includes('grab'));
  assert.equal(result.imports.imported.some(i => i.skill === 'grab'), false);
  assert.equal(lexists(path.join(rootDir, 'skills', 'grab')), false, 'conflicted skill must not be copied into devkit');
  assert.equal(fs.lstatSync(targetPath(homeDir, 'codex', 'grab')).isSymbolicLink(), false, 'codex real dir untouched');
  assert.equal(fs.lstatSync(ownerDir(homeDir, 'grab')).isSymbolicLink(), false, 'owner real dir untouched');
  assert.equal(result.links.fixed.some(f => f.skill === 'grab'), false);
});

test('an invalid replicate entry is not folded into the ignore list', (t) => {
  const { homeDir, rootDir } = sandbox(t);
  // An external skill in Codex that devkit should flag. 'codex/foreign' is not a bare name,
  // so it must not act as a scoped ignore entry that silences the gap.
  writeSkill(targetPath(homeDir, 'codex', 'foreign'), 'foreign');

  const result = syncAllSkills({
    rootDir, homeDir, apply: false,
    environments: ['codex'],
    forceImports: [],
    ignoredSkills: [],
    replicateSkills: ['codex/foreign'],
  });

  assert.ok(result.replicate.errors.some(e => e.skill === 'codex/foreign'));
  assert.ok(result.links.bigGaps.some(g => g.environment === 'codex' && g.skill === 'foreign'));
});

test('a force-import that differs from a replicate name only by case is still a conflict', (t) => {
  const { homeDir, rootDir } = sandbox(t);
  // On a case-insensitive volume (the macOS default) claude/FOO IS the owner's foo directory.
  // Matching is case-folded on every filesystem, so this test means the same thing on Linux.
  writeSkill(ownerDir(homeDir, 'foo'), 'foo');

  const result = syncAllSkills({
    rootDir, homeDir, apply: true,
    environments: undefined,
    forceImports: ['claude/FOO'],
    ignoredSkills: [],
    replicateSkills: ['foo'],
  });

  assert.ok(result.replicate.conflicts.some(name => name.toLowerCase() === 'foo'), 'case alias not detected');
  assert.equal(result.imports.imported.length, 0, 'case-aliased force-import must be held back');
  assert.deepEqual(fs.readdirSync(path.join(rootDir, 'skills')), [], 'nothing copied into devkit/skills');
  assert.equal(fs.lstatSync(ownerDir(homeDir, 'foo')).isSymbolicLink(), false, 'owner real dir must survive');
  assert.equal(result.links.fixed.length, 0);
});

test('a devkit skill whose name differs from a replicate name only by case is a conflict linked nowhere', (t) => {
  const { homeDir, rootDir } = sandbox(t);
  writeSkill(path.join(rootDir, 'skills', 'Mixed'), 'Mixed');
  writeSkill(ownerDir(homeDir, 'mixed'), 'mixed');

  const result = syncAllSkills({
    rootDir, homeDir, apply: true,
    environments: undefined,
    forceImports: [],
    ignoredSkills: [],
    replicateSkills: ['mixed'],
  });

  assert.ok(result.replicate.conflicts.length > 0, 'case alias of a devkit skill not detected');
  assert.ok(result.replicate.bigGaps.some(g => /conflict/i.test(g.reason)));
  // The managed link pass must skip the REPO spelling, not just the replicate spelling.
  assert.equal(result.links.fixed.some(f => f.skill.toLowerCase() === 'mixed'), false);
  assert.equal(result.links.bigGaps.some(g => g.skill.toLowerCase() === 'mixed'), false);
  assert.equal(result.replicate.fixed.length, 0);
  for (const environment of Object.keys(TARGET_DIRS)) {
    for (const spelling of ['mixed', 'Mixed']) {
      assert.equal(lexists(targetPath(homeDir, environment, spelling)), false, `${environment}/${spelling} was linked`);
    }
  }
  assert.equal(fs.lstatSync(ownerDir(homeDir, 'mixed')).isSymbolicLink(), false);
});

test('replicate entries that differ only by case collapse to the first spelling and the alias is reported', (t) => {
  const { homeDir, rootDir } = sandbox(t);
  writeSkill(ownerDir(homeDir, 'dup'), 'dup');
  const opts = { rootDir, homeDir, environments: ['claude', 'codex'], replicateSkills: ['dup', 'DUP'] };

  const applied = syncReplicatedSkills({ ...opts, apply: true });
  const again = syncReplicatedSkills({ ...opts, apply: true });

  assert.deepEqual(applied.fixed.map(f => f.skill), ['dup']);
  assert.ok(applied.errors.some(e => e.skill === 'DUP'));
  assert.equal(again.fixed.length, 0, 'second apply must be a no-op');
});

test('an owner whose SKILL.md is a symlink is reported and the target link is left alone', (t) => {
  const { base, homeDir, rootDir } = sandbox(t);
  // claude/foo is a real dir, but its manifest points through codex/foo, which links to the
  // real install. Repointing codex/foo at claude/foo would make the manifest resolve to itself.
  const realInstall = path.join(base, 'real-install', 'foo');
  writeSkill(realInstall, 'foo');
  const codexLink = targetPath(homeDir, 'codex', 'foo');
  fs.mkdirSync(path.dirname(codexLink), { recursive: true });
  fs.symlinkSync(realInstall, codexLink);
  fs.mkdirSync(ownerDir(homeDir, 'foo'), { recursive: true });
  fs.symlinkSync(path.join(codexLink, 'SKILL.md'), path.join(ownerDir(homeDir, 'foo'), 'SKILL.md'));

  const result = syncReplicatedSkills({
    rootDir, homeDir, apply: true,
    environments: ['claude', 'codex'],
    replicateSkills: ['foo'],
  });

  assert.equal(fs.readlinkSync(codexLink), realInstall, 'codex link must not be repointed');
  assert.equal(result.fixed.length, 0);
  assert.ok(result.bigGaps.some(g => g.skill === 'foo' && /SKILL\.md/.test(g.reason)));
  assert.ok(fs.readFileSync(path.join(ownerDir(homeDir, 'foo'), 'SKILL.md'), 'utf-8').includes('name: foo'));
});

test('a failed relink leaves the existing target link in place', (t) => {
  const { base, homeDir, rootDir } = sandbox(t);
  writeSkill(ownerDir(homeDir, 'keep'), 'keep');
  const elsewhere = path.join(base, 'elsewhere', 'keep');
  writeSkill(elsewhere, 'keep');
  const codexLink = targetPath(homeDir, 'codex', 'keep');
  fs.mkdirSync(path.dirname(codexLink), { recursive: true });
  fs.symlinkSync(elsewhere, codexLink);

  // Simulate the new link failing to be created (e.g. a full volume).
  t.mock.method(fs, 'symlinkSync', () => {
    throw Object.assign(new Error('ENOSPC: no space left on device'), { code: 'ENOSPC' });
  });
  const result = syncReplicatedSkills({
    rootDir, homeDir, apply: true,
    environments: ['claude', 'codex'],
    replicateSkills: ['keep'],
  });
  t.mock.restoreAll();

  assert.ok(result.bigGaps.some(g => g.skill === 'keep' && /ENOSPC/.test(g.reason)));
  assert.equal(fs.readlinkSync(codexLink), elsewhere, 'old working link must survive a failed relink');
  assert.deepEqual(
    fs.readdirSync(path.dirname(codexLink)),
    ['keep'],
    'no temporary sibling left behind',
  );
});

// True when this volume treats `a` and `b` as the same directory entry (the macOS default for
// `straße` / `STRASSE`). Tests that need a real filesystem alias skip when it does not.
function volumeAliases(dir, a, b) {
  fs.mkdirSync(dir, { recursive: true });
  const probe = fs.mkdtempSync(path.join(dir, 'alias-probe-'));
  try {
    fs.mkdirSync(path.join(probe, a));
    return lexists(path.join(probe, b));
  } finally {
    fs.rmSync(probe, { recursive: true, force: true });
  }
}

test('a force-import that is a filesystem alias of a replicate name (not just a case variant) is a conflict', (t) => {
  const { base, homeDir, rootDir } = sandbox(t);
  if (!volumeAliases(base, 'straße', 'STRASSE')) {
    t.skip('volume does not alias straße and STRASSE');
    return;
  }
  writeSkill(ownerDir(homeDir, 'straße'), 'straße');

  const result = syncAllSkills({
    rootDir, homeDir, apply: true,
    environments: undefined,
    forceImports: ['claude/STRASSE'],
    ignoredSkills: [],
    replicateSkills: ['straße'],
  });

  assert.ok(result.replicate.conflicts.length > 0, 'filesystem alias not detected');
  assert.equal(result.imports.imported.length, 0, 'aliased force-import must be held back');
  assert.deepEqual(fs.readdirSync(path.join(rootDir, 'skills')), []);
  assert.equal(fs.lstatSync(ownerDir(homeDir, 'straße')).isSymbolicLink(), false, 'owner real dir must survive');
});

test('a devkit skill that is a filesystem alias of a replicate name is a conflict linked nowhere', (t) => {
  const { base, homeDir, rootDir } = sandbox(t);
  if (!volumeAliases(base, 'straße', 'STRASSE')) {
    t.skip('volume does not alias straße and STRASSE');
    return;
  }
  writeSkill(path.join(rootDir, 'skills', 'STRASSE'), 'STRASSE');
  writeSkill(ownerDir(homeDir, 'straße'), 'straße');

  const result = syncAllSkills({
    rootDir, homeDir, apply: true,
    environments: undefined,
    forceImports: [],
    ignoredSkills: [],
    replicateSkills: ['straße'],
  });

  assert.ok(result.replicate.conflicts.includes('STRASSE'), 'repo spelling must be listed as a conflict');
  assert.equal(result.replicate.fixed.length, 0);
  assert.equal(result.links.fixed.length, 0);
  assert.equal(result.links.bigGaps.length, 0, 'conflict reported once, by the replicate pass only');
  assert.equal(fs.lstatSync(ownerDir(homeDir, 'straße')).isSymbolicLink(), false);
});

test('a replicate entry spelled differently from its owner dir does not produce an installed-skill gap', (t) => {
  const { base, homeDir, rootDir } = sandbox(t);
  // Only on a volume where FOO names the owner's foo directory. On a case-sensitive one foo is a
  // different, unlisted skill and must be reported (see sync-skills-replicate-followups.test.mjs).
  if (!volumeAliases(base, 'foo', 'FOO')) {
    t.skip('volume does not alias foo and FOO');
    return;
  }
  writeSkill(ownerDir(homeDir, 'foo'), 'foo');

  const result = syncAllSkills({
    rootDir, homeDir, apply: true,
    environments: undefined,
    forceImports: [],
    ignoredSkills: [],
    replicateSkills: ['FOO'],
  });

  assert.equal(result.links.bigGaps.length, 0, JSON.stringify(result.links.bigGaps));
});

test('the installed-skill scan matches replicated names by filesystem identity', (t) => {
  const { base, homeDir, rootDir } = sandbox(t);
  if (!volumeAliases(base, 'straße', 'STRASSE')) {
    t.skip('volume does not alias straße and STRASSE');
    return;
  }
  // The owner dir is spelled STRASSE on disk; the list says straße. Lower-casing cannot equate
  // them, but they are one directory entry.
  writeSkill(ownerDir(homeDir, 'STRASSE'), 'STRASSE');

  const result = syncAllSkills({
    rootDir, homeDir, apply: true,
    environments: undefined,
    forceImports: [],
    ignoredSkills: [],
    replicateSkills: ['straße'],
  });

  assert.equal(result.replicate.fixed.length, 3, 'owner should replicate to codex, cursor, antigravity');
  assert.equal(result.links.bigGaps.length, 0, JSON.stringify(result.links.bigGaps));
});

test('sync-skills.ignore entries stay exact: a case variant does not silence a gap', (t) => {
  const { homeDir, rootDir } = sandbox(t);
  writeSkill(targetPath(homeDir, 'codex', 'bar'), 'bar');

  const result = syncAllSkills({
    rootDir, homeDir, apply: false,
    environments: ['codex'],
    forceImports: [],
    ignoredSkills: ['BAR'],
    replicateSkills: [],
  });

  assert.ok(result.links.bigGaps.some(g => g.skill === 'bar'));
});

test('readReplicateList: an absent file is optional, an existing unreadable one throws', (t) => {
  const { base } = sandbox(t);
  assert.deepEqual(readReplicateList(path.join(base, 'nowhere')), []);

  const unreadableRoot = path.join(base, 'unreadable');
  fs.mkdirSync(path.join(unreadableRoot, 'sync-skills.replicate'), { recursive: true });
  assert.throws(() => readReplicateList(unreadableRoot), /sync-skills\.replicate/);

  const danglingRoot = path.join(base, 'dangling');
  fs.mkdirSync(danglingRoot);
  fs.symlinkSync(path.join(base, 'missing-target'), path.join(danglingRoot, 'sync-skills.replicate'));
  assert.throws(() => readReplicateList(danglingRoot), /sync-skills\.replicate/);
});

test('force-import relink never deletes a pre-existing entry at a predictable backup path', (t) => {
  const { homeDir, rootDir } = sandbox(t);
  // `foo.relink-bak` is a real, replicate-listed owner that happens to sit where a fixed-name
  // backup of `foo` would go. Force-importing `foo` must not touch it.
  writeSkill(ownerDir(homeDir, 'foo.relink-bak'), 'foo.relink-bak');
  writeSkill(ownerDir(homeDir, 'foo'), 'foo');

  const result = syncAllSkills({
    rootDir, homeDir, apply: true,
    environments: ['claude'],
    forceImports: ['claude/foo'],
    ignoredSkills: [],
    replicateSkills: ['foo.relink-bak'],
  });

  assert.ok(result.imports.imported.some(i => i.skill === 'foo'));
  assert.ok(
    fs.readFileSync(path.join(ownerDir(homeDir, 'foo.relink-bak'), 'SKILL.md'), 'utf-8').includes('name: foo.relink-bak'),
    'replicate owner was deleted by the force-import backup step',
  );
  assert.ok(fs.lstatSync(ownerDir(homeDir, 'foo')).isSymbolicLink(), 'foo should now link into devkit');
  assert.deepEqual(
    fs.readdirSync(path.join(homeDir, '.claude', 'skills')).sort(),
    ['foo', 'foo.relink-bak'],
    'no backup or staging entry left behind',
  );
});

test('atomic relink never removes a pre-existing entry at the staging path', (t) => {
  const { base, homeDir, rootDir } = sandbox(t);
  writeSkill(ownerDir(homeDir, 'keep'), 'keep');
  const elsewhere = path.join(base, 'elsewhere', 'keep');
  writeSkill(elsewhere, 'keep');
  const codexDir = path.join(homeDir, ...TARGET_DIRS.codex);
  fs.mkdirSync(codexDir, { recursive: true });
  fs.symlinkSync(elsewhere, path.join(codexDir, 'keep'));
  // Someone else's entry at the name an earlier version derived from the pid.
  const foreign = path.join(codexDir, `.keep.devkit-relink-${process.pid}`);
  fs.symlinkSync(elsewhere, foreign);

  const result = syncReplicatedSkills({
    rootDir, homeDir, apply: true,
    environments: ['claude', 'codex'],
    replicateSkills: ['keep'],
  });

  assert.ok(result.fixed.some(f => f.environment === 'codex' && f.skill === 'keep'));
  assert.equal(fs.readlinkSync(path.join(codexDir, 'keep')), ownerDir(homeDir, 'keep'));
  assert.equal(fs.readlinkSync(foreign), elsewhere, 'pre-existing staging-path entry was removed');
  assert.deepEqual(fs.readdirSync(codexDir).sort(), [path.basename(foreign), 'keep'].sort(), 'no staging left behind');
});
