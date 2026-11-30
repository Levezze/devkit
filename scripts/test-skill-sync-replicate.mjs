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
  syncReplicatedSkills,
  syncAllSkills,
} from '../src/skill-sync.js';

const TARGET_DIRS = {
  codex: ['.codex', 'skills'],
  cursor: ['.cursor', 'skills'],
  antigravity: ['.gemini', 'config', 'skills'],
};

function sandbox() {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'devkit-replicate-'));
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

test('invalid replicate entries are reported as errors and never reach the filesystem', () => {
  const { homeDir, rootDir } = sandbox();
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

test('an owner that is itself a symlink is reported and the target link is left alone (no cycle)', () => {
  const { base, homeDir, rootDir } = sandbox();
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

test('owner copy must be a real directory containing SKILL.md; absent owner stays inert', () => {
  const { homeDir, rootDir } = sandbox();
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

test('duplicate replicate entries produce the same plan in dry run and apply', () => {
  const { homeDir, rootDir } = sandbox();
  writeSkill(ownerDir(homeDir, 'twice'), 'twice');
  const opts = { rootDir, homeDir, environments: ['claude', 'codex', 'cursor'], replicateSkills: ['twice', 'twice'] };

  const dry = syncReplicatedSkills({ ...opts, apply: false });
  const applied = syncReplicatedSkills({ ...opts, apply: true });

  assert.equal(dry.fixed.length, 2, 'one link per target env, not per duplicate entry');
  assert.deepEqual(dry.fixed, applied.fixed);
});

test('default invocation (no --envs) replicates to every non-owner environment, including Antigravity', () => {
  const { homeDir, rootDir } = sandbox();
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

test('a replicate name that also lives in devkit/skills is an ownership conflict: no links either way', () => {
  const { homeDir, rootDir } = sandbox();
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

test('a replicate name being force-imported in this run is a conflict and is not imported', () => {
  const { homeDir, rootDir } = sandbox();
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

test('an invalid replicate entry is not folded into the ignore list', () => {
  const { homeDir, rootDir } = sandbox();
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
