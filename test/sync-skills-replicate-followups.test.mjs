// Follow-ups to the sync-skills replicate list (issue #30).
//
// Every test builds its own rootDir + homeDir under the OS temp dir and passes both explicitly, so
// nothing here touches the real ~/.claude, ~/.codex, ~/.cursor or ~/.gemini trees.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { syncAllSkills, syncInstalledSkillLinks } from '../src/skill-sync.js';

function tempBase(t, prefix = 'devkit-followups-') {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  return base;
}

function sandboxIn(base) {
  const rootDir = path.join(base, 'root');
  const homeDir = path.join(base, 'home');
  fs.mkdirSync(path.join(rootDir, 'skills'), { recursive: true });
  fs.mkdirSync(homeDir, { recursive: true });
  return { rootDir, homeDir };
}

function writeSkill(dir, name) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    path.join(dir, 'SKILL.md'),
    `---\nname: ${name}\ndescription: Test skill ${name}.\n---\n\n# ${name}\n`,
  );
}

function isCaseSensitive(dir) {
  const probe = path.join(dir, 'case-probe');
  fs.writeFileSync(probe, '');
  try {
    return !fs.existsSync(path.join(dir, 'CASE-PROBE'));
  } finally {
    fs.rmSync(probe, { force: true });
  }
}

// A directory on a case-sensitive volume: the temp dir itself where it already is one (Linux),
// otherwise a small case-sensitive APFS image mounted inside the sandbox (macOS). Null when
// neither is available.
function caseSensitiveDir(t) {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'devkit-followups-')));
  const mount = path.join(base, 'mnt');
  let mounted = false;
  // One hook, so the volume is always detached before the tree holding it is removed.
  t.after(() => {
    if (mounted) spawnSync('hdiutil', ['detach', '-quiet', '-force', mount]);
    fs.rmSync(base, { recursive: true, force: true });
  });
  if (isCaseSensitive(base)) return base;
  if (process.platform !== 'darwin') return null;
  const image = path.join(base, 'cs.dmg');
  const created = spawnSync('hdiutil', ['create', '-quiet', '-size', '16m', '-fs', 'Case-sensitive APFS', '-volname', 'devkit-cs', image]);
  if (created.status !== 0) return null;
  const attached = spawnSync('hdiutil', ['attach', '-quiet', '-nobrowse', '-noverify', '-mountpoint', mount, image]);
  if (attached.status !== 0) return null;
  mounted = true;
  return isCaseSensitive(mount) ? mount : null;
}

// ---- Item 4: the main link pass relinks a stale symlink atomically -------------------------

test('a failed relink of a stale devkit link leaves the old link in place', (t) => {
  const base = tempBase(t);
  const { rootDir, homeDir } = sandboxIn(base);
  writeSkill(path.join(rootDir, 'skills', 'alpha'), 'alpha');
  const envDir = path.join(homeDir, '.codex', 'skills');
  fs.mkdirSync(envDir, { recursive: true });
  const oldTarget = path.join(base, 'old-checkout', 'skills', 'alpha');
  writeSkill(oldTarget, 'alpha');
  const destPath = path.join(envDir, 'alpha');
  fs.symlinkSync(oldTarget, destPath);

  t.mock.method(fs, 'symlinkSync', () => {
    throw new Error('injected symlink failure');
  });
  const result = syncInstalledSkillLinks({ rootDir, homeDir, apply: true, environments: ['codex'] });
  t.mock.restoreAll();

  assert.ok(
    result.bigGaps.some(gap => gap.skill === 'alpha' && /failed to relink stale symlink/.test(gap.reason)),
    `expected a relink failure gap, got ${JSON.stringify(result.bigGaps)}`,
  );
  assert.equal(fs.lstatSync(destPath).isSymbolicLink(), true, 'the skill link was removed');
  assert.equal(fs.readlinkSync(destPath), oldTarget, 'the old link target changed');
  assert.deepEqual(
    fs.readdirSync(envDir).filter(name => name.startsWith('.devkit-relink-')),
    [],
    'a staging directory was left behind',
  );
});

// ---- Item 2: an env skills dir that is a symlink to the owner's skills dir -----------------

test('an environment skills dir shared with ~/.claude/skills through a symlink is not a gap', (t) => {
  const base = tempBase(t);
  const { rootDir, homeDir } = sandboxIn(base);
  const ownerSkills = path.join(homeDir, '.claude', 'skills');
  writeSkill(path.join(ownerSkills, 'cbc'), 'cbc');
  fs.mkdirSync(path.join(homeDir, '.codex'), { recursive: true });
  fs.symlinkSync(ownerSkills, path.join(homeDir, '.codex', 'skills'));

  for (const apply of [false, true]) {
    const result = syncAllSkills({
      rootDir,
      homeDir,
      apply,
      environments: ['claude', 'codex'],
      replicateSkills: ['cbc'],
    });
    // Every term of the CLI's gap count, which decides its exit status 2.
    assert.deepEqual(result.replicate.bigGaps, [], `apply=${apply}: replicate reported a gap`);
    assert.deepEqual(result.replicate.errors, [], `apply=${apply}: replicate reported an error`);
    assert.deepEqual(result.links.bigGaps, [], `apply=${apply}: link pass reported a gap`);
    assert.deepEqual(result.metadata.errors, [], `apply=${apply}: metadata reported an error`);
    assert.deepEqual(result.imports.errors, [], `apply=${apply}: import reported an error`);
    assert.ok(
      result.replicate.current.some(item => item.environment === 'codex' && item.skill === 'cbc'),
      `apply=${apply}: the shared directory should count as current`,
    );
  }
  const owner = fs.lstatSync(path.join(ownerSkills, 'cbc'));
  assert.equal(owner.isDirectory() && !owner.isSymbolicLink(), true, 'owner copy was replaced');
  assert.equal(fs.existsSync(path.join(ownerSkills, 'cbc', 'SKILL.md')), true, 'owner copy lost its manifest');
});

// ---- Item 1: a replicate name suppresses a gap only for its own directory entry ------------

test('on a case-sensitive volume a replicate name does not hide an unrelated case variant', (t) => {
  const dir = caseSensitiveDir(t);
  if (dir === null) {
    t.skip('no case-sensitive volume available');
    return;
  }
  const { rootDir, homeDir } = sandboxIn(dir);
  writeSkill(path.join(homeDir, '.claude', 'skills', 'foo'), 'foo');
  writeSkill(path.join(homeDir, '.codex', 'skills', 'FOO'), 'FOO');

  const result = syncAllSkills({
    rootDir,
    homeDir,
    apply: false,
    environments: ['claude', 'codex'],
    replicateSkills: ['foo'],
  });

  assert.ok(
    result.links.bigGaps.some(gap => gap.environment === 'codex' && gap.skill === 'FOO'),
    `expected codex/FOO to be reported, got ${JSON.stringify(result.links.bigGaps)}`,
  );
  assert.equal(
    result.links.bigGaps.some(gap => gap.skill === 'foo'),
    false,
    'the configured spelling must stay suppressed',
  );
});

test('a replicate name still suppresses the gap for its own spelling and for the same entry', (t) => {
  const base = tempBase(t);
  const { rootDir, homeDir } = sandboxIn(base);
  writeSkill(path.join(homeDir, '.claude', 'skills', 'foo'), 'foo');
  // On a case-insensitive volume codex/FOO is the entry codex/foo names; on a case-sensitive
  // one it is unrelated, so it is only created where it is the same directory entry.
  const caseInsensitive = !isCaseSensitive(base);
  if (caseInsensitive) writeSkill(path.join(homeDir, '.codex', 'skills', 'FOO'), 'FOO');

  const result = syncAllSkills({
    rootDir,
    homeDir,
    apply: false,
    environments: ['claude', 'codex'],
    replicateSkills: ['foo'],
  });

  assert.deepEqual(result.links.bigGaps, [], 'a replicate-listed skill was flagged');
});

test('on a case-sensitive volume foo and FOO are distinct entries: only the listed one is hidden', (t) => {
  const dir = caseSensitiveDir(t);
  if (dir === null) {
    t.skip('no case-sensitive volume available');
    return;
  }
  const { rootDir, homeDir } = sandboxIn(dir);
  writeSkill(path.join(homeDir, '.claude', 'skills', 'foo'), 'foo');
  writeSkill(path.join(homeDir, '.codex', 'skills', 'foo'), 'foo');
  writeSkill(path.join(homeDir, '.codex', 'skills', 'FOO'), 'FOO');
  const codexDir = path.join(homeDir, '.codex', 'skills');
  const lower = fs.lstatSync(path.join(codexDir, 'foo'), { bigint: true });
  const upper = fs.lstatSync(path.join(codexDir, 'FOO'), { bigint: true });
  assert.notEqual(`${lower.dev}:${lower.ino}`, `${upper.dev}:${upper.ino}`, 'the volume aliases foo and FOO');

  const result = syncAllSkills({
    rootDir,
    homeDir,
    apply: false,
    environments: ['claude', 'codex'],
    replicateSkills: ['foo'],
  });

  const gaps = result.links.bigGaps.filter(gap => gap.environment === 'codex').map(gap => gap.skill);
  assert.deepEqual(gaps, ['FOO'], `expected only codex/FOO, got ${JSON.stringify(result.links.bigGaps)}`);
});
