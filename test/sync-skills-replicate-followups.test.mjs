// Follow-ups to the sync-skills replicate list (issue #30).
//
// Every test builds its own rootDir + homeDir under the OS temp dir and passes both explicitly,
// and the shell test runs with an isolated HOME, so nothing here touches the real ~/.claude,
// ~/.codex, ~/.cursor or ~/.gemini trees.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { syncAllSkills, syncInstalledSkillLinks } from '../src/skill-sync.js';
import { isolatedGitEnv } from './helpers/git-env.mjs';
import { gitIn, shells, HOSTILE_DIR } from './helpers/pr-fixture.mjs';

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

// ---- Item 3: the cbc migration block recognises links into any registered worktree ---------

const syncDoc = fs.readFileSync(new URL('../skills/sync-skills/SKILL.md', import.meta.url), 'utf8');

function cbcBlock(action) {
  const section = syncDoc.slice(
    syncDoc.indexOf('### Upgrading from the formerly bundled `cbc` skill'),
    syncDoc.indexOf('## Policy'),
  );
  const m = section.match(/```bash\n([\s\S]*?)```/);
  assert.ok(m, 'the migration is a runnable bash block');
  assert.match(m[1], /^action=list\b/m, 'the block starts from action=list');
  return m[1].replace(/^action=list\b/m, `action=${action}`);
}

const LINKS = {
  claude: ['.claude', 'skills', 'cbc'],
  codex: ['.codex', 'skills', 'cbc'],
  cursor: ['.cursor', 'skills', 'cbc'],
  antigravity: ['.gemini', 'config', 'skills', 'cbc'],
};

// A devkit checkout with two linked worktrees, and one cbc link per environment:
//   claude      -> <linked worktree>/skills/cbc   dangling, devkit's (installed from a worktree)
//   codex       -> <main checkout>/skills/cbc     dangling, devkit's
//   cursor      -> <unrelated dir>/skills/cbc     dangling, not devkit's
//   antigravity -> <second worktree>/skills/cbc   live, so not a leftover
function cbcWorld(t, overrideTargets = () => ({})) {
  const isolated = isolatedGitEnv('cbc-migration-home-');
  t.after(() => isolated.cleanup());
  const { env, home } = isolated;
  assert.equal(env.HOME, home);
  assert.notEqual(env.HOME, os.homedir(), 'the block must never run against the real HOME');
  const git = gitIn(env);
  const d = fs.realpathSync(fs.mkdtempSync(path.join(home, 'cbc-')));
  const main = path.join(d, 'devkit');
  git(d, 'init', '-q', '-b', 'main', main);
  fs.writeFileSync(path.join(main, 'a'), 'a\n');
  git(main, 'add', '-A');
  git(main, 'commit', '-qm', 'A');
  const wt = path.join(d, HOSTILE_DIR);
  git(main, 'worktree', 'add', '-q', '-b', 'wt-one', wt);
  const wt2 = path.join(d, 'second');
  git(main, 'worktree', 'add', '-q', '-b', 'wt-two', wt2);
  fs.mkdirSync(path.join(wt2, 'skills', 'cbc'), { recursive: true });

  const targets = {
    claude: path.join(wt, 'skills', 'cbc'),
    codex: path.join(main, 'skills', 'cbc'),
    cursor: path.join(d, 'elsewhere', 'skills', 'cbc'),
    antigravity: path.join(wt2, 'skills', 'cbc'),
    ...overrideTargets({ d, main, wt, wt2 }),
  };
  const links = {};
  for (const [environment, parts] of Object.entries(LINKS)) {
    links[environment] = path.join(home, ...parts);
    fs.mkdirSync(path.dirname(links[environment]), { recursive: true });
    fs.symlinkSync(targets[environment], links[environment]);
  }
  const run = (sh, action, cwd, { full = false } = {}) => {
    const r = spawnSync(sh, ['-c', cbcBlock(action)], { cwd, env, encoding: 'utf8' });
    assert.equal(r.status, 0, `${sh} ${action}: exit ${r.status}: ${r.stderr}`);
    return full ? r : r.stdout;
  };
  const present = environment => {
    try {
      fs.lstatSync(links[environment]);
      return true;
    } catch {
      return false;
    }
  };
  const pwned = () => [d, main, wt, wt2].some(p => fs.existsSync(path.join(p, 'PWNED')));
  return { d, main, wt, wt2, git, links, run, present, pwned };
}

for (const sh of shells) {
  for (const from of ['main', 'wt']) {
    test(`${sh}: the cbc migration lists links into every registered worktree (run from ${from})`, (t) => {
      const w = cbcWorld(t);
      const out = w.run(sh, 'list', w[from]);
      const listed = out.split('\n').filter(Boolean).sort();
      assert.deepEqual(listed, [`devkit link: ${w.links.claude}`, `devkit link: ${w.links.codex}`].sort());
      for (const environment of Object.keys(LINKS)) {
        assert.equal(w.present(environment), true, `list removed ${environment}`);
      }
      assert.equal(w.pwned(), false, 'a worktree path was executed');
    });

    test(`${sh}: cbc drop removes only verified links (run from ${from})`, (t) => {
      const w = cbcWorld(t);
      w.run(sh, 'drop', w[from]);
      assert.equal(w.present('claude'), false, 'link into the linked worktree survived');
      assert.equal(w.present('codex'), false, 'link into the main checkout survived');
      assert.equal(w.present('cursor'), true, 'an unrelated link was removed');
      assert.equal(w.present('antigravity'), true, 'a live link was removed');
      assert.equal(w.pwned(), false, 'a worktree path was executed');
    });

    test(`${sh}: cbc keep removes only the verified Claude link (run from ${from})`, (t) => {
      const w = cbcWorld(t);
      w.run(sh, 'keep', w[from]);
      assert.equal(w.present('claude'), false, 'the Claude link into the linked worktree survived');
      assert.equal(w.present('codex'), true, 'keep removed a non-Claude link');
      assert.equal(w.present('cursor'), true, 'an unrelated link was removed');
      assert.equal(w.present('antigravity'), true, 'a live link was removed');
      assert.equal(w.pwned(), false, 'a worktree path was executed');
    });
  }
}

// ---- Round 1 review: the migration block fails closed ---------------------------------------

for (const sh of shells) {
  test(`${sh}: a cbc link whose target contains a newline is never removed`, (t) => {
    // Split on its newline, the cursor target reads as `worktree <main checkout>`; the antigravity
    // one is a registered path plus a trailing newline, which command substitution would strip.
    const w = cbcWorld(t, ({ main }) => ({
      cursor: `/nowhere\nworktree ${main}/skills/cbc`,
      antigravity: `${main}/skills/cbc\n`,
    }));
    const listed = w.run(sh, 'list', w.main);
    assert.doesNotMatch(listed, /\.cursor|\.gemini/, 'a newline target was listed as devkit\'s');
    w.run(sh, 'drop', w.main);
    assert.equal(w.present('cursor'), true, 'an embedded-newline target was removed');
    assert.equal(w.present('antigravity'), true, 'a trailing-newline target was removed');
    assert.equal(w.present('codex'), false, 'the verified link was not removed');
  });

  test(`${sh}: outside a git checkout the cbc migration removes nothing`, (t) => {
    const w = cbcWorld(t);
    const outside = fs.mkdtempSync(path.join(w.d, 'outside-'));
    const r = w.run(sh, 'drop', outside, { full: true });
    for (const environment of Object.keys(LINKS)) {
      assert.equal(w.present(environment), true, `${environment} was removed outside a checkout`);
    }
    assert.match(r.stderr, /nothing/, 'no warning that nothing is treated as devkit\'s');
  });

  test(`${sh}: cbc keep exits 0 when every environment holds a dangling devkit link`, (t) => {
    const w = cbcWorld(t, ({ main }) => Object.fromEntries(
      Object.keys(LINKS).map(environment => [environment, path.join(main, 'skills', 'cbc')]),
    ));
    w.run(sh, 'keep', w.main); // run() asserts exit status 0
    assert.equal(w.present('claude'), false, 'the Claude link survived');
    for (const environment of ['codex', 'cursor', 'antigravity']) {
      assert.equal(w.present(environment), true, `keep removed ${environment}`);
    }
  });

  test(`${sh}: a link into a registered worktree whose directory is gone is left alone`, (t) => {
    const w = cbcWorld(t);
    // Still registered (prunable) but its directory is missing, like an unmounted volume.
    fs.rmSync(w.wt, { recursive: true, force: true });
    assert.match(w.git(w.main, 'worktree', 'list', '--porcelain'), /prunable/);
    w.run(sh, 'drop', w.main);
    assert.equal(w.present('claude'), true, 'a link into a missing worktree was removed');
    assert.equal(w.present('codex'), false, 'the verified link was not removed');
  });
}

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
