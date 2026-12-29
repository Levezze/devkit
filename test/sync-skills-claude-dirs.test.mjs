// Extra Claude config folders (sync-skills.claude-dirs): a second Claude account's skills folder gets
// a link to every skill in ~/.claude/skills, and nothing else in it is touched.
// Every test builds its own checkout and home under the temp dir.
// Run: node --test test/sync-skills-claude-dirs.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readClaudeDirsList, syncAllSkills } from '../src/skill-sync.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WORK = '~/.claude_work';

function writeSkill(dir, name = path.basename(dir)) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'SKILL.md'), `---\nname: ${name}\ndescription: Test skill ${name}.\n---\n`);
}

// A checkout with the skill `alpha`, and a home with `other`, a skill another tool installed.
function sandbox(t) {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'devkit-claude-dirs-')));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const rootDir = path.join(base, 'root');
  const homeDir = path.join(base, 'home');
  const claude = path.join(homeDir, '.claude', 'skills');
  const work = path.join(homeDir, '.claude_work', 'skills');
  writeSkill(path.join(rootDir, 'skills', 'alpha'));
  writeSkill(path.join(claude, 'other'));
  fs.mkdirSync(path.dirname(work), { recursive: true });
  const sync = (options = {}) => syncAllSkills({
    rootDir, homeDir, apply: true, ignoredSkills: ['other'], claudeDirs: [WORK], ...options,
  });
  return { base, rootDir, homeDir, claude, work, sync };
}

const names = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir).sort() : []);
// Everything under a folder: each entry's path, and its link target or content.
function snapshot(dir) {
  return fs.readdirSync(dir, { recursive: true }).sort().map((rel) => {
    const file = path.join(dir, rel);
    const stat = fs.lstatSync(file);
    if (stat.isSymbolicLink()) return `${rel} -> ${fs.readlinkSync(file)}`;
    return stat.isFile() ? `${rel}: ${fs.readFileSync(file, 'utf8')}` : rel;
  });
}

test('every skill in ~/.claude/skills is linked into a listed folder, and a second run changes nothing', (t) => {
  const { claude, work, homeDir, sync } = sandbox(t);
  const first = sync();
  assert.deepEqual(names(work), ['alpha', 'other']);
  for (const name of ['alpha', 'other']) {
    assert.equal(fs.readlinkSync(path.join(work, name)), path.join(claude, name));
    assert.ok(fs.existsSync(path.join(work, name, 'SKILL.md')));
  }
  assert.deepEqual(first.claudeDirs.fixed.map(i => `${i.environment}/${i.skill}`), [`${WORK}/alpha`, `${WORK}/other`]);
  assert.deepEqual([first.claudeDirs.bigGaps, first.claudeDirs.errors], [[], []]);

  const before = snapshot(homeDir);
  assert.deepEqual(sync().claudeDirs.fixed, []);
  assert.deepEqual(snapshot(homeDir), before);
});

test('the claude.ai skills, dot folders and folders that are no skill are left out', (t) => {
  const { claude, work, sync } = sandbox(t);
  writeSkill(path.join(claude, 'synced'));
  writeSkill(path.join(claude, '.trash'));
  fs.mkdirSync(path.join(claude, 'notes'));
  fs.writeFileSync(path.join(claude, 'README.md'), 'x');
  sync({ ignoredSkills: ['other', 'synced', 'notes'] });
  assert.deepEqual(names(work), ['alpha', 'other']);

  // The name is kept back whoever has a skill of it.
  const own = sandbox(t);
  writeSkill(path.join(own.rootDir, 'skills', 'synced'));
  own.sync();
  assert.deepEqual(names(own.work), ['alpha', 'other']);
});

test('a dry run names the links it would make, those for skills new to ~/.claude included, and writes nothing', (t) => {
  const { homeDir, claude, work, rootDir, sync } = sandbox(t);
  // A dead link of ours: its skill was removed from the checkout.
  fs.symlinkSync(path.join(rootDir, 'skills', 'gone'), path.join(claude, 'gone'));
  fs.mkdirSync(work);
  fs.symlinkSync(path.join(claude, 'gone'), path.join(work, 'gone'));
  const before = snapshot(homeDir);
  const plan = sync({ apply: false }).claudeDirs;
  assert.deepEqual(snapshot(homeDir), before);
  assert.deepEqual(plan.fixed.map(i => i.skill), ['alpha', 'other', 'gone']);
  assert.deepEqual(sync().claudeDirs, plan, 'the run did something else than the dry run said');
  assert.deepEqual(names(work), ['alpha', 'other']);
});

test('a dry run reports a link to the older place that this run moves ~/.claude away from', (t) => {
  const { base, claude, work, sync } = sandbox(t);
  const older = path.join(base, 'older', 'alpha');
  writeSkill(older);
  fs.mkdirSync(work);
  for (const dir of [claude, work]) fs.symlinkSync(older, path.join(dir, 'alpha'));
  const plan = sync({ apply: false }).claudeDirs;
  assert.deepEqual(plan.bigGaps.map(i => i.skill), ['alpha']);
  assert.deepEqual(sync().claudeDirs, plan, 'the run did something else than the dry run said');
  assert.equal(fs.readlinkSync(path.join(work, 'alpha')), older);
});

test('a dry run sees where a link leads once this run has moved or made what it leads through', (t) => {
  // By way of ~/.codex, whose alpha is still the older checkout's, or is not there yet.
  for (const there of [true, false]) {
    const { base, homeDir, claude, work, sync } = sandbox(t);
    const older = path.join(base, 'older', 'alpha');
    const codex = path.join(homeDir, '.codex', 'skills');
    writeSkill(older);
    for (const dir of [work, codex]) fs.mkdirSync(dir, { recursive: true });
    for (const dir of there ? [claude, codex] : [claude]) fs.symlinkSync(older, path.join(dir, 'alpha'));
    fs.symlinkSync(path.join(codex, 'alpha'), path.join(work, 'alpha'));
    const plan = sync({ apply: false }).claudeDirs;
    assert.deepEqual(plan.current.map(i => i.skill), ['alpha']);
    assert.deepEqual(sync().claudeDirs, plan, 'the run did something else than the dry run said');
  }
});

test('a dry run says the same as the import of a skill that a folder has a link to', (t) => {
  // Imported from ~/.claude, where it is a link to the folder itself or the folder.
  for (const linked of [true, false]) {
    const { base, claude, work, sync } = sandbox(t);
    const clone = path.join(base, 'clone');
    writeSkill(linked ? clone : path.join(claude, 'tool'), 'tool');
    if (linked) fs.symlinkSync(clone, path.join(claude, 'tool'));
    fs.mkdirSync(work);
    fs.symlinkSync(linked ? clone : path.join(claude, 'tool'), path.join(work, 'tool'));
    const forceImports = ['claude/tool'];
    const plan = sync({ apply: false, forceImports }).claudeDirs;
    assert.deepEqual(plan.bigGaps.map(i => i.skill), linked ? ['tool'] : []);
    assert.deepEqual(sync({ forceImports }).claudeDirs, plan, 'the run did something else than the dry run said');
  }
});

test('with no folder listed nothing outside the four known folders changes', (t) => {
  const { homeDir, sync } = sandbox(t);
  const extra = path.join(homeDir, '.claude_work');
  const r = sync({ claudeDirs: undefined });
  assert.deepEqual(names(extra), []);
  assert.deepEqual(r.claudeDirs, { fixed: [], current: [], bigGaps: [], errors: [] });
});

test('only a dead link that led to one of our skills is removed', (t) => {
  const { base, rootDir, claude, work, sync } = sandbox(t);
  fs.mkdirSync(work);
  const elsewhere = path.join(base, 'elsewhere');
  writeSkill(path.join(elsewhere, 'theirs'));
  const links = {
    'dead-claude': path.join(claude, 'dead-claude'),
    'dead-devkit': path.join(rootDir, 'skills', 'dead-devkit'),
    'dead-elsewhere': path.join(elsewhere, 'dead-elsewhere'),
    'dead-renamed': path.join(claude, 'another-name'),
    theirs: path.join(elsewhere, 'theirs'),
  };
  for (const [name, target] of Object.entries(links)) fs.symlinkSync(target, path.join(work, name));
  writeSkill(path.join(work, 'own'));
  writeSkill(path.join(work, 'synced'));
  const r = sync().claudeDirs;
  assert.deepEqual(names(work), ['alpha', 'dead-elsewhere', 'dead-renamed', 'other', 'own', 'synced', 'theirs']);
  assert.deepEqual(r.fixed.filter(i => /removed/.test(i.reason)).map(i => i.skill), ['dead-claude', 'dead-devkit']);
  assert.deepEqual(r.bigGaps, [], 'the other account may have skills of its own');
});

test('a real folder or a link to elsewhere under a skill\'s name stays, and is reported', (t) => {
  const { base, work, sync } = sandbox(t);
  writeSkill(path.join(work, 'alpha'), 'mine');
  const elsewhere = path.join(base, 'elsewhere', 'other');
  writeSkill(elsewhere);
  fs.symlinkSync(elsewhere, path.join(work, 'other'));
  const before = snapshot(work);
  const r = sync().claudeDirs;
  assert.deepEqual(snapshot(work), before);
  assert.deepEqual(r.bigGaps.map(i => `${i.environment}/${i.skill}`), [`${WORK}/alpha`, `${WORK}/other`]);
  // A bare name in the ignore list means "not devkit's", which says nothing about this folder.
  const quiet = sync({ ignoredSkills: ['other', `${WORK}/alpha`] }).claudeDirs;
  assert.deepEqual(quiet.bigGaps.map(i => i.skill), ['other']);
});

test('a link straight into the checkout is right while it works, and is repointed once it is dead', (t) => {
  const { rootDir, claude, work, sync } = sandbox(t);
  fs.mkdirSync(work);
  const straight = path.join(rootDir, 'skills', 'alpha');
  fs.symlinkSync(straight, path.join(work, 'alpha'));
  fs.symlinkSync(path.join(rootDir, 'skills', 'other'), path.join(work, 'other'));
  const r = sync().claudeDirs;
  assert.equal(fs.readlinkSync(path.join(work, 'alpha')), straight);
  assert.equal(fs.readlinkSync(path.join(work, 'other')), path.join(claude, 'other'));
  assert.deepEqual(r.fixed.map(i => i.skill), ['other']);
});

test('`<folder>/<name>` in the ignore list keeps that name out of the folder, and keeps what is there', (t) => {
  const { rootDir, claude, work, sync } = sandbox(t);
  const ignoredSkills = ['other', `${WORK}/other`, `${WORK}/gone`, `${WORK}/stale`];
  writeSkill(path.join(claude, 'stale'));
  const first = sync({ ignoredSkills, claudeDirs: [`${WORK}/`] }).claudeDirs;
  assert.deepEqual(first.fixed.map(i => i.environment), [WORK]);
  assert.deepEqual(names(work), ['alpha'], 'a slash at the end of the listed folder changed what the entry means');
  // Dead links of ours: one to a skill that is gone, one that a run without the entry would repoint.
  for (const name of ['gone', 'stale']) fs.symlinkSync(path.join(rootDir, 'skills', name), path.join(work, name));
  const before = snapshot(work);
  const r = sync({ ignoredSkills }).claudeDirs;
  assert.deepEqual(snapshot(work), before);
  assert.deepEqual([r.fixed, r.bigGaps, r.errors], [[], [], []]);
});

test('a folder listed by its full path is linked, and named that way in the report and the ignore list', (t) => {
  const { homeDir, work, sync } = sandbox(t);
  const full = path.join(homeDir, '.claude_work');
  const r = sync({ claudeDirs: [full], ignoredSkills: ['other', `${full}/other`] }).claudeDirs;
  assert.deepEqual(r.fixed.map(i => `${i.environment}/${i.skill}`), [`${full}/alpha`]);
  assert.deepEqual(names(work), ['alpha']);
});

test('the root folder is named in the report and the ignore list as it is listed', (t) => {
  const { sync } = sandbox(t);
  // A dry run: it only looks at the machine's own /skills, which is hardly ever there.
  const { fixed, current, bigGaps } = sync({ apply: false, claudeDirs: ['/'], ignoredSkills: ['other', '//other'] }).claudeDirs;
  assert.deepEqual([...fixed, ...current, ...bigGaps].map(i => `${i.environment}/${i.skill}`), ['//alpha']);
});

test('a listed folder whose skills cannot be read is an error, and the rest goes on', (t) => {
  const { homeDir, work, sync } = sandbox(t);
  const locked = path.join(homeDir, '.claude_locked', 'skills');
  fs.mkdirSync(locked, { recursive: true });
  const { readdirSync } = fs;
  t.after(() => { fs.readdirSync = readdirSync; });
  fs.readdirSync = (dir, ...rest) => {
    if (dir === locked) throw Object.assign(new Error('EACCES: permission denied'), { code: 'EACCES' });
    return readdirSync(dir, ...rest);
  };
  const r = sync({ claudeDirs: ['~/.claude_locked', WORK] }).claudeDirs;
  fs.readdirSync = readdirSync;
  assert.deepEqual(r.errors.map(e => e.entry), ['~/.claude_locked']);
  assert.match(r.errors[0].message, /permission denied/);
  assert.deepEqual(names(locked), []);
  assert.deepEqual(names(work), ['alpha', 'other']);
});

// Modes a folder can have in which its entries cannot be looked up, though the folder itself is seen.
for (const [what, locked, mode] of [
  ['a config folder that cannot be entered', '.claude_locked', 0o000],
  ['a skills folder that can be listed but not entered', '.claude_locked/skills', 0o444],
]) {
  test(`${what} is an error in the dry run and with --apply`, { skip: process.platform === 'win32' || process.getuid?.() === 0 }, (t) => {
    const { homeDir, work, sync } = sandbox(t);
    const dir = path.join(homeDir, locked);
    fs.mkdirSync(path.join(homeDir, '.claude_locked', 'skills'), { recursive: true });
    const claudeDirs = ['~/.claude_locked', WORK];
    fs.chmodSync(dir, mode);
    let plan, run;
    try {
      plan = sync({ apply: false, claudeDirs }).claudeDirs;
      run = sync({ claudeDirs }).claudeDirs;
    } finally {
      fs.chmodSync(dir, 0o755); // before any assertion, so the cleanup can run
    }
    assert.deepEqual(plan.errors.map(e => e.entry), ['~/.claude_locked']);
    assert.match(plan.errors[0].message, /permission denied/);
    assert.deepEqual(plan.fixed.map(i => i.environment), [WORK, WORK]);
    assert.deepEqual(run, plan, 'the run did something else than the dry run said');
    assert.deepEqual(names(work), ['alpha', 'other']);
  });
}

test('the checkout itself, listed by mistake, gets no links', (t) => {
  const { rootDir, sync } = sandbox(t);
  const r = sync({ claudeDirs: [rootDir] }).claudeDirs;
  assert.deepEqual(r.errors.map(e => e.entry), [rootDir]);
  assert.deepEqual(names(path.join(rootDir, 'skills')), ['alpha']);
});

test('a skills folder, listed instead of the config folder it is in, gets no links', (t) => {
  const { homeDir, rootDir, claude, work, sync } = sandbox(t);
  sync({ claudeDirs: [] });
  fs.mkdirSync(work);
  const claudeDirs = [`${WORK}/skills`, '~/.claude/skills/', `${path.join(rootDir, 'skills')}/.`];
  const before = [snapshot(homeDir), snapshot(rootDir)];
  const r = sync({ claudeDirs }).claudeDirs;
  assert.deepEqual([snapshot(homeDir), snapshot(rootDir)], before);
  assert.deepEqual(r.errors.map(e => e.entry), claudeDirs);
  assert.deepEqual([names(work), names(claude)], [[], ['alpha', 'other']]);
});

test('only skills/ is touched in a listed folder', (t) => {
  const { homeDir, work, sync } = sandbox(t);
  const config = path.dirname(work);
  fs.writeFileSync(path.join(config, '.claude.json'), '{"account":"x"}');
  fs.symlinkSync(path.join(homeDir, '.claude', 'settings.json'), path.join(config, 'settings.json'));
  const before = snapshot(config);
  sync();
  assert.deepEqual(snapshot(config).filter(line => !line.startsWith('skills')), before);
});

test('a folder that shares ~/.claude/skills, or is ~/.claude, needs nothing', (t) => {
  const { homeDir, claude, work, sync } = sandbox(t);
  fs.symlinkSync(claude, work);
  sync({ claudeDirs: [] });
  const before = snapshot(homeDir);
  const r = sync({ claudeDirs: [WORK, '~/.claude'] }).claudeDirs;
  assert.deepEqual(snapshot(homeDir), before);
  assert.deepEqual([r.fixed, r.bigGaps, r.errors], [[], [], []]);
});

test('~/.claude, listed while it has no skills folder yet, needs nothing in a dry run either', (t) => {
  const { homeDir, claude, sync } = sandbox(t);
  fs.rmSync(claude, { recursive: true });
  const plan = sync({ apply: false, claudeDirs: ['~/.claude'] }).claudeDirs;
  assert.deepEqual(plan, { fixed: [], current: [], bigGaps: [], errors: [] });
  assert.deepEqual(names(path.join(homeDir, '.claude')), []);
  assert.deepEqual(sync({ claudeDirs: ['~/.claude'] }).claudeDirs, plan);
});

test('~/.claude, or a folder that shares its skills, needs nothing while ~/.claude is not there yet', (t) => {
  const { homeDir, claude, work, sync } = sandbox(t);
  fs.symlinkSync(claude, work);
  for (const missing of [claude, path.join(homeDir, '.claude')]) {
    fs.rmSync(missing, { recursive: true });
    const plan = sync({ apply: false, claudeDirs: ['~/.claude', WORK] }).claudeDirs;
    assert.deepEqual(plan, { fixed: [], current: [], bigGaps: [], errors: [] });
    assert.deepEqual(sync({ claudeDirs: ['~/.claude', WORK] }).claudeDirs, plan);
  }
});

test('the links of an earlier run are still ours in a dry run after ~/.claude was removed', (t) => {
  const { homeDir, claude, work, sync } = sandbox(t);
  sync();
  fs.rmSync(path.join(homeDir, '.claude'), { recursive: true });
  const plan = sync({ apply: false }).claudeDirs;
  assert.deepEqual([plan.current.map(i => i.skill), plan.fixed.map(i => i.skill), plan.bigGaps], [['alpha'], ['other'], []]);
  assert.deepEqual(sync().claudeDirs, plan, 'the run did something else than the dry run said');
  assert.equal(fs.readlinkSync(path.join(work, 'alpha')), path.join(claude, 'alpha'));
});

test('an entry that names no folder, or whose skills folder leads elsewhere, is an error and the rest goes on', (t) => {
  const { base, rootDir, homeDir, work, sync } = sandbox(t);
  const linked = path.join(homeDir, '.claude_linked');
  fs.mkdirSync(linked);
  fs.symlinkSync(path.join(rootDir, 'skills'), path.join(linked, 'skills'));
  fs.writeFileSync(path.join(base, 'file'), '');
  const before = snapshot(rootDir);
  const bad = ['~/.claude_typo', '.claude_relative', '~someone/.claude', path.join(base, 'file'), '~/.claude_linked'];
  const r = sync({ claudeDirs: [...bad, WORK] }).claudeDirs;
  assert.deepEqual(r.errors.map(e => e.entry), bad);
  assert.equal(fs.existsSync(path.join(homeDir, '.claude_typo')), false);
  assert.deepEqual(snapshot(rootDir).filter(l => !l.includes('openai.yaml')), before.filter(l => !l.includes('openai.yaml')).concat('skills/alpha/agents').sort());
  assert.deepEqual(names(work), ['alpha', 'other']);
});

test('one folder listed twice is handled once', (t) => {
  const { homeDir, sync } = sandbox(t);
  const r = sync({ claudeDirs: [WORK, `${path.join(homeDir, '.claude_work')}/`], apply: false }).claudeDirs;
  assert.deepEqual(r.fixed.map(i => i.skill), ['alpha', 'other']);
});

test('a run for other tools only leaves the extra Claude folders alone', (t) => {
  const { work, sync } = sandbox(t);
  sync({ environments: ['codex'] });
  assert.deepEqual(names(work), []);
});

test('the list is read like the others, is never committed, and one that cannot be read stops the run', (t) => {
  const { rootDir } = sandbox(t);
  assert.deepEqual(readClaudeDirsList(rootDir), []);
  const list = path.join(rootDir, 'sync-skills.claude-dirs');
  fs.writeFileSync(list, `# mine\n\n${WORK}   # second account\n`);
  assert.deepEqual(readClaudeDirsList(rootDir), [WORK]);
  fs.rmSync(list);
  fs.mkdirSync(list);
  assert.throws(() => readClaudeDirsList(rootDir), /cannot read/);

  const ignored = spawnSync('git', ['check-ignore', '-q', 'sync-skills.claude-dirs'], { cwd: ROOT });
  assert.equal(ignored.status, 0, 'git does not ignore the list');
  fs.rmSync(list, { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'sync-skills.claude-dirs.example'), list);
  assert.deepEqual(readClaudeDirsList(rootDir), [], 'the example lists a folder');
});

// The command, in a copy of the checkout with its own list and home.
test('the command prints the links, the errors and the gaps, and exits 2 for the last two', (t) => {
  const { base, homeDir, work } = sandbox(t);
  const copy = path.join(base, 'checkout');
  fs.mkdirSync(path.join(copy, 'scripts'), { recursive: true });
  for (const f of ['scripts/sync-skills.js', 'package.json']) fs.copyFileSync(path.join(ROOT, f), path.join(copy, f));
  fs.cpSync(path.join(ROOT, 'src'), path.join(copy, 'src'), { recursive: true });
  writeSkill(path.join(copy, 'skills', 'alpha'));
  fs.writeFileSync(path.join(copy, 'sync-skills.ignore'), 'other\n');
  const list = path.join(copy, 'sync-skills.claude-dirs');
  const { DEVKIT_AI_ENVS, ...env } = process.env;
  const run = (...args) => spawnSync(process.execPath, ['scripts/sync-skills.js', ...args], { cwd: copy, env: { ...env, HOME: homeDir }, encoding: 'utf8' });

  fs.writeFileSync(list, `${WORK}\n`);
  const dry = run();
  assert.equal(dry.status, 0, dry.stdout + dry.stderr);
  assert.match(dry.stdout, /Would fix 2 skill link\(s\) in extra Claude folders:\n- ~\/\.claude_work\/alpha: .*\n- ~\/\.claude_work\/other: /);
  assert.deepEqual(names(work), []);
  assert.match(run('--apply').stdout, /^Fixed 2 skill link\(s\) in extra Claude folders:/m);
  assert.doesNotMatch(run().stdout, /extra Claude folders/);

  fs.rmSync(path.join(work, 'alpha'));
  writeSkill(path.join(work, 'alpha'));
  fs.writeFileSync(list, `${WORK}\n~/.claude_typo\n`);
  const bad = run('--apply');
  assert.equal(bad.status, 2);
  assert.match(bad.stdout, /sync-skills\.claude-dirs\):\n- "~\/\.claude_typo": /);
  assert.match(bad.stdout, /Needs user decision:\n- ~\/\.claude_work\/alpha: /);

  fs.rmSync(list);
  fs.mkdirSync(list);
  const unreadable = run('--apply');
  assert.equal(unreadable.status, 2);
  assert.match(unreadable.stderr, /Nothing was changed/);
});
