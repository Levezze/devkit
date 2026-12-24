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
import { upsertSection } from '../src/managed-section.js';
import { modes, packages, getFilesForPackages, getAllItems, withSetupPrerequisites, missingRoutingSkills } from '../src/packages.js';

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

// Full mode: the workflow section comes with the skills it routes to. An env value of
// undefined leaves that variable unset.
function install(home, { args = ['--yes'], env = {} } = {}) {
  const merged = { PATH: process.env.PATH, HOME: home, DEVKIT_ENV_FILE: path.join(home, 'devkit.env'), DEVKIT_REPO_URL: URL, DEVKIT_MODE: 'full', ...env };
  for (const k of Object.keys(merged)) if (merged[k] === undefined) delete merged[k];
  const r = spawnSync(process.execPath, [path.join(ROOT, 'install.js'), ...args], {
    cwd: ROOT,
    env: merged,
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
  for (const [name, mode] of Object.entries(modes)) assert.ok(!mode.packages.includes('personal'), `${name} includes personal`);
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

// ── review round 1 ───────────────────────────────────────────────────────────

const workflowFiles = files => files.filter(f => f.mode === 'section' && f.section === 'workflow');

test('the workflow section is installed only with the skills it routes to', () => {
  const ENVS = ['claude', 'codex', 'cursor', 'antigravity'];
  const pick = (packageNames) => getFilesForPackages(packageNames, ENVS);
  assert.equal(workflowFiles(pick(modes.minimal.packages)).length, 0, 'Minimal writes a section that routes to skills it does not install');
  assert.equal(workflowFiles(pick(['settings'])).length, 0, 'the settings package carries the section');
  for (const files of [pick(modes.full.packages), pick(['skills'])]) {
    assert.equal(workflowFiles(files).length, ENVS.length);
    for (const f of workflowFiles(files)) assert.deepEqual(missingRoutingSkills(files, f), [], f.dest);
  }
  // A manual pick of the section alone lacks them, and says which.
  const alone = withSetupPrerequisites(getAllItems(['codex']).filter(i => i.mode === 'section' && i.section === 'workflow'));
  assert.equal(alone.length, 1);
  assert.deepEqual(missingRoutingSkills(alone, alone[0]).sort(),
    ['bin/devkit-config.mjs', 'skills/build-chore', 'skills/build-fix', 'skills/build-prototype', 'skills/build-refactor', 'skills/implement', 'skills/plan-feature', 'skills/plan-implementation', 'skills/plan-project']);
});

test('Minimal, the unattended default, leaves instruction files alone and says which package adds the section', () => {
  const home = freshHome();
  write(path.join(home, '.codex', 'AGENTS.md'), 'mine\n');
  const r = install(home, { env: { DEVKIT_MODE: undefined } });
  assert.equal(r.status, 0, r.out);
  assert.equal(read(home, '.codex/AGENTS.md'), 'mine\n');
  for (const rel of ['.claude/CLAUDE.md', '.cursor/AGENTS.md', '.gemini/AGENTS.md']) {
    assert.equal(fs.existsSync(path.join(home, rel)), false, `${rel} was created`);
  }
  assert.match(r.out, /workflow section.*Skills/, r.out);
});

test('a manual pick of the section without its skills is skipped with one line naming the package', () => {
  const home = freshHome();
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', `
    const { getAllItems, withSetupPrerequisites } = await import(${JSON.stringify(path.join(ROOT, 'src/packages.js'))});
    const { installFiles } = await import(${JSON.stringify(path.join(ROOT, 'src/installer.js'))});
    const items = withSetupPrerequisites(getAllItems(['codex']).filter(i => i.mode === 'section' && i.section === 'workflow'));
    const results = await installFiles(items);
    process.exit(results.failed ? 1 : 0);
  `], { cwd: ROOT, env: { PATH: process.env.PATH, HOME: home, DEVKIT_ENV_FILE: path.join(home, 'devkit.env'), DEVKIT_REPO_URL: URL }, stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8', timeout: 30000 });
  const out = r.stdout + r.stderr;
  assert.equal(r.status, 0, out);
  assert.equal(fs.existsSync(path.join(home, '.codex', 'AGENTS.md')), false);
  assert.match(out, /\/implement/, out);
  assert.match(out, /Skills/, out);
});

test('uninstall with malformed markers names the file and exits non-zero, and still removes the rest', () => {
  const home = freshHome();
  assert.equal(install(home).status, 0);
  const bad = 'x\n<!-- devkit:begin workflow -->\nno end\n';
  write(path.join(home, '.cursor', 'AGENTS.md'), bad);
  const r = install(home, { args: ['--uninstall-sections', '--yes'] });
  assert.notEqual(r.status, 0, r.out);
  assert.ok(r.out.includes(path.join(home, '.cursor', 'AGENTS.md')), r.out);
  assert.match(r.out, /has no "devkit:end workflow"/, r.out);
  assert.equal(read(home, '.cursor/AGENTS.md'), bad);
  assert.equal(read(home, '.codex/AGENTS.md'), '', 'the other files were not processed');
  const dry = install(home, { args: ['--uninstall-sections'] });
  assert.notEqual(dry.status, 0, dry.out);
  assert.ok(dry.out.includes(path.join(home, '.cursor', 'AGENTS.md')), dry.out);
});

test('uninstall through a symlink without a terminal skips it, says how, and does not claim there was nothing', () => {
  const home = freshHome();
  const real = path.join(home, 'dotfiles', 'AGENTS.md');
  write(real, 'shared\n');
  fs.mkdirSync(path.join(home, '.codex'));
  fs.symlinkSync(real, path.join(home, '.codex', 'AGENTS.md'));
  // A terminal session said yes earlier: the section sits in the real file.
  fs.writeFileSync(real, upsertSection('shared\n', 'workflow', WORKFLOW, URL));
  const before = fs.readFileSync(real, 'utf8');
  const r = install(home, { args: ['--uninstall-sections', '--yes'], env: { DEVKIT_AI_ENVS: 'codex' } });
  assert.equal(r.status, 0, r.out);
  assert.equal(fs.readFileSync(real, 'utf8'), before);
  assert.ok(r.out.includes(real), r.out);
  assert.doesNotMatch(r.out, /No devkit sections to remove/, r.out);
  assert.match(r.out, /skipped/i, r.out);
});

test('uninstall removes the workflow and personal sections together, leaving the file as it was', () => {
  const home = freshHome();
  const mine = '# Mine\n\nkeep\n';
  write(path.join(home, '.claude', 'CLAUDE.md'), mine);
  assert.equal(install(home, { env: { DEVKIT_PERSONAL: '1' } }).status, 0);
  const both = read(home, '.claude/CLAUDE.md');
  assert.match(both, /^<!-- devkit:begin workflow /m);
  assert.match(both, /^<!-- devkit:begin personal /m);
  const r = install(home, { args: ['--uninstall-sections', '--yes'] });
  assert.equal(r.status, 0, r.out);
  assert.equal(read(home, '.claude/CLAUDE.md'), mine);
});

test('uninstall never opens a FIFO at an instruction path', { skip: process.platform === 'win32' }, () => {
  const home = freshHome();
  fs.mkdirSync(path.join(home, '.codex'));
  const fifo = path.join(home, '.codex', 'AGENTS.md');
  assert.equal(spawnSync('mkfifo', [fifo]).status, 0);
  const r = install(home, { args: ['--uninstall-sections'], env: { DEVKIT_AI_ENVS: 'codex' } });
  assert.equal(r.error, undefined, 'the run hung on the FIFO');
  assert.notEqual(r.status, 0, r.out);
  assert.ok(r.out.includes(fifo), r.out);
  assert.match(r.out, /not a regular file/, r.out);
});

test('the dry run names each section once, by id', () => {
  const home = freshHome();
  const r = install(home, { args: [], env: { DEVKIT_PERSONAL: '1' } });
  assert.equal(r.status, 0, r.out);
  const lines = r.out.split('\n').filter(l => l.includes('~/.claude/CLAUDE.md'));
  assert.ok(lines.some(l => /section: workflow/.test(l)), r.out);
  assert.ok(lines.some(l => /section: personal/.test(l)), r.out);
  assert.equal(new Set(lines).size, lines.length, `duplicate lines:\n${lines.join('\n')}`);
});

test('a skipped symlink with an older section says to replace it; one without says to append', () => {
  const home = freshHome();
  const withOld = path.join(home, 'dotfiles', 'codex.md');
  write(withOld, upsertSection('shared\n', 'workflow', '## devkit workflow\n\nold text\n', URL));
  const without = path.join(home, 'dotfiles', 'gemini.md');
  write(without, 'shared\n');
  fs.mkdirSync(path.join(home, '.codex'));
  fs.mkdirSync(path.join(home, '.gemini'));
  fs.symlinkSync(withOld, path.join(home, '.codex', 'AGENTS.md'));
  fs.symlinkSync(without, path.join(home, '.gemini', 'AGENTS.md'));
  const r = install(home, { env: { DEVKIT_AI_ENVS: 'codex,antigravity' } });
  assert.equal(r.status, 0, r.out);
  const codexPart = r.out.slice(r.out.indexOf(`Skipped ${path.join(home, '.codex', 'AGENTS.md')}`));
  const geminiPart = r.out.slice(r.out.indexOf(`Skipped ${path.join(home, '.gemini', 'AGENTS.md')}`));
  assert.match(codexPart.split('<!-- devkit:end workflow -->')[0], /replace/i, r.out);
  assert.doesNotMatch(codexPart.split('<!-- devkit:end workflow -->')[0], /at the end of/, r.out);
  assert.match(geminiPart.split('<!-- devkit:end workflow -->')[0], /at the end of/, r.out);
});

test('Minimal for an environment with no Minimal files still says where the section comes from', () => {
  const home = freshHome();
  const r = install(home, { env: { DEVKIT_MODE: undefined, DEVKIT_AI_ENVS: 'codex' } });
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /workflow section.*Skills/, r.out);
});

test('old devkit links are reported once each, whether or not the install writes a section', () => {
  const personal = path.join(ROOT, 'claude', 'CLAUDE.md');
  for (const env of [{ DEVKIT_MODE: undefined }, { DEVKIT_MODE: 'full', DEVKIT_PERSONAL: '1' }]) {
    const home = freshHome();
    for (const rel of ['.codex/AGENTS.md', 'CLAUDE.md']) {
      fs.mkdirSync(path.dirname(path.join(home, rel)), { recursive: true });
      fs.symlinkSync(personal, path.join(home, rel));
    }
    const r = install(home, { env });
    assert.equal(r.status, 0, r.out);
    for (const rel of ['.codex/AGENTS.md', 'CLAUDE.md']) {
      const dest = path.join(home, rel);
      assert.equal(fs.readlinkSync(dest), personal);
      const reports = r.out.split('\n').filter(l => l.includes(`${dest} is a symlink to devkit's claude/CLAUDE.md`));
      assert.equal(reports.length, 1, `${JSON.stringify(env)}: ${rel} reported ${reports.length} times:\n${r.out}`);
    }
  }
});

// ── review round 2 ───────────────────────────────────────────────────────────

test('a skill kept in place of devkit\'s link means no workflow section for that environment', () => {
  const home = freshHome();
  write(path.join(home, '.codex', 'skills', 'implement'), 'not devkit\'s\n');
  const r = install(home);
  assert.equal(r.status, 0, r.out);
  assert.equal(fs.readFileSync(path.join(home, '.codex', 'skills', 'implement'), 'utf8'), 'not devkit\'s\n');
  assert.equal(fs.existsSync(path.join(home, '.codex', 'AGENTS.md')), false, 'the section routes Codex to an /implement it cannot run');
  assert.match(r.out, /Skipped the devkit workflow section in .*\.codex\/AGENTS\.md.*\/implement/, r.out);
  assert.match(read(home, '.claude/CLAUDE.md'), /^<!-- devkit:begin workflow /m);
});

test('uninstall with an invalid environment filter exits 2 and changes nothing', () => {
  const home = freshHome();
  assert.equal(install(home).status, 0);
  const before = TARGETS.map(rel => read(home, rel));
  for (const value of ['codxe', 'codex,codxe', '']) {
    const r = install(home, { args: ['--uninstall-sections', '--yes'], env: { DEVKIT_AI_ENVS: value } });
    assert.equal(r.status, 2, `${JSON.stringify(value)}: ${r.out}`);
    assert.match(r.out, /DEVKIT_AI_ENVS/, r.out);
    assert.deepEqual(TARGETS.map(rel => read(home, rel)), before, `${JSON.stringify(value)} changed a file`);
  }
});

test('uninstall reports an instruction file it cannot look up, once, and exits 1', { skip: process.getuid?.() === 0 }, () => {
  const home = freshHome();
  assert.equal(install(home).status, 0);
  const dir = path.join(home, '.codex');
  fs.chmodSync(dir, 0o000);
  let r;
  try {
    r = install(home, { args: ['--uninstall-sections', '--yes'] });
  } finally {
    fs.chmodSync(dir, 0o755);
  }
  assert.equal(r.status, 1, r.out);
  const lines = r.out.split('\n').filter(l => l.includes('✗') && l.includes(path.join('.codex', 'AGENTS.md')));
  assert.equal(lines.length, 1, r.out);
  assert.match(read(home, '.codex/AGENTS.md'), /devkit:begin workflow/);
  assert.equal(read(home, '.claude/CLAUDE.md'), '', 'the other files were not processed');
});

test('a malformed file is reported once, not once per section', () => {
  const home = freshHome();
  write(path.join(home, '.cursor', 'AGENTS.md'), 'x\n<!-- devkit:begin workflow -->\nno end\n');
  const r = install(home, { args: ['--uninstall-sections', '--yes'], env: { DEVKIT_AI_ENVS: 'cursor' } });
  assert.equal(r.status, 1, r.out);
  assert.equal(r.out.split('\n').filter(l => l.includes('✗')).length, 1, r.out);
});

test('uninstall restores a file without a final newline, whichever section came first', () => {
  const home = freshHome();
  write(path.join(home, '.codex', 'AGENTS.md'), 'mine');
  const envs = { DEVKIT_AI_ENVS: 'codex' };
  assert.equal(install(home, { env: { ...envs, DEVKIT_MODE: 'minimal', DEVKIT_PERSONAL: '1' } }).status, 0);
  assert.equal(install(home, { env: envs }).status, 0);
  const text = read(home, '.codex/AGENTS.md');
  assert.ok(text.indexOf('devkit:begin personal') < text.indexOf('devkit:begin workflow'), text);
  const r = install(home, { args: ['--uninstall-sections', '--yes'], env: envs });
  assert.equal(r.status, 0, r.out);
  assert.equal(read(home, '.codex/AGENTS.md'), 'mine');
});

test('a file that fails during removal is reported once, however many sections it carries', () => {
  const home = freshHome();
  const file = path.join(home, '.codex', 'AGENTS.md');
  const both = upsertSection(upsertSection('mine\n', 'personal', 'p\n', URL), 'workflow', WORKFLOW, URL);
  write(file, both);
  fs.chmodSync(file, 0o444);
  const r = install(home, { args: ['--uninstall-sections', '--yes'], env: { DEVKIT_AI_ENVS: 'codex' } });
  assert.equal(r.status, 1, r.out);
  assert.equal(r.out.split('\n').filter(l => l.includes('✗')).length, 1, r.out);
  assert.equal(fs.readFileSync(file, 'utf8'), both);
});

// ── review round 3 ───────────────────────────────────────────────────────────

test('a config directory linked into a dotfiles checkout is not written through without a terminal', () => {
  const home = freshHome();
  const real = path.join(home, 'dotfiles', 'codex');
  write(path.join(real, 'AGENTS.md'), 'shared\n');
  fs.symlinkSync(real, path.join(home, '.codex'));
  const r = install(home, { env: { DEVKIT_AI_ENVS: 'codex' } });
  assert.equal(r.status, 0, r.out);
  assert.equal(fs.readFileSync(path.join(real, 'AGENTS.md'), 'utf8'), 'shared\n');
  assert.ok(r.out.includes(path.join(real, 'AGENTS.md')), r.out);
  assert.match(r.out, /paste this block/, r.out);
  fs.writeFileSync(path.join(real, 'AGENTS.md'), upsertSection('shared\n', 'workflow', WORKFLOW, URL));
  const before = fs.readFileSync(path.join(real, 'AGENTS.md'), 'utf8');
  const u = install(home, { args: ['--uninstall-sections', '--yes'], env: { DEVKIT_AI_ENVS: 'codex' } });
  assert.equal(u.status, 0, u.out);
  assert.equal(fs.readFileSync(path.join(real, 'AGENTS.md'), 'utf8'), before);
});

test('no instruction file is created inside a linked config directory without a terminal', () => {
  const home = freshHome();
  const real = path.join(home, 'dotfiles', 'codex');
  fs.mkdirSync(real, { recursive: true });
  fs.symlinkSync(real, path.join(home, '.codex'));
  const r = install(home, { env: { DEVKIT_AI_ENVS: 'codex' } });
  assert.equal(r.status, 0, r.out);
  assert.equal(fs.existsSync(path.join(real, 'AGENTS.md')), false, r.out);
});

test('a file with an ACL is reported with the block to paste', { skip: process.platform !== 'darwin' && 'macOS chmod +a' }, () => {
  const home = freshHome();
  const file = path.join(home, '.codex', 'AGENTS.md');
  write(file, 'mine\n');
  assert.equal(spawnSync('chmod', ['+a', `user:${os.userInfo().username} allow read`, file]).status, 0);
  const r = install(home, { env: { DEVKIT_AI_ENVS: 'codex' } });
  assert.notEqual(r.status, 0, r.out);
  assert.equal(fs.readFileSync(file, 'utf8'), 'mine\n');
  assert.match(r.out, /ACL/, r.out);
  assert.match(r.out, /^<!-- devkit:begin workflow /m, r.out);
});

test('a regular file at ~/.codex fails each destination under it and the install carries on', () => {
  const home = freshHome();
  fs.writeFileSync(path.join(home, '.codex'), 'not a directory\n');
  const r = install(home);
  assert.equal(r.status, 1, r.out);
  assert.doesNotMatch(r.out, /^Error: ENOTDIR/m, r.out);
  assert.match(r.out, /✗ Failed to link Codex .*ENOTDIR/, r.out);
  assert.match(r.out, /file\(s\) failed/, r.out);
  assert.equal(fs.readFileSync(path.join(home, '.codex'), 'utf8'), 'not a directory\n');
  for (const rel of ['.claude/CLAUDE.md', '.cursor/AGENTS.md', '.gemini/AGENTS.md']) {
    assert.match(read(home, rel), /devkit:begin workflow/, `${rel} was not reached`);
  }
});

test('a regular file at ~/.claude fails its copied and linked files, and the install carries on', () => {
  const home = freshHome();
  fs.writeFileSync(path.join(home, '.claude'), 'not a directory\n');
  const r = install(home);
  assert.equal(r.status, 1, r.out);
  assert.doesNotMatch(r.out, /^Error: ENOTDIR/m, r.out);
  assert.match(r.out, /✗ Failed to copy .*ENOTDIR/, r.out);
  assert.match(r.out, /file\(s\) failed/, r.out);
  assert.equal(fs.readFileSync(path.join(home, '.claude'), 'utf8'), 'not a directory\n');
  for (const rel of ['.codex/AGENTS.md', '.cursor/AGENTS.md', '.gemini/AGENTS.md']) {
    assert.match(read(home, rel), /devkit:begin workflow/, `${rel} was not reached`);
  }
});

// ── PR review round 2 ────────────────────────────────────────────────────────

function printed(fn) {
  const out = [];
  const log = console.log;
  console.log = (...a) => out.push(a.join(' '));
  try { fn(); } finally { console.log = log; }
  return out.join('\n').replace(/\x1b\[[0-9;]*m/g, '');
}

test('a link that changed during the prompt is reported as changed, with no paste or delete instructions', async () => {
  const { printSkippedSymlink } = await import('../src/installer.js');
  const file = { section: 'workflow' };
  const moved = { status: 'skipped-symlink', path: '/h/.codex/AGENTS.md', resolved: '/b/AGENTS.md', existing: false, retargeted: true };
  const replaced = { ...moved, resolved: moved.path, existing: true };
  for (const [name, result] of [['moved', moved], ['replaced', replaced]]) {
    for (const [block, removing] of [['BLOCK-TEXT', false], [null, true]]) {
      const out = printed(() => printSkippedSymlink(result, file, block, { removing }));
      assert.match(out, /changed while you were asked/, `${name} ${out}`);
      assert.match(out, /[Rr]e-run/, out);
      assert.doesNotMatch(out, /BLOCK-TEXT|paste|replace the lines|delete the devkit/, `${name} ${out}`);
      assert.doesNotMatch(out, /resolves through a symlink/, out);
    }
  }
  assert.match(printed(() => printSkippedSymlink(moved, file, null)), /now resolves to \/b\/AGENTS\.md/);
  assert.match(printed(() => printSkippedSymlink(replaced, file, null)), /no longer a symlink/);
});

test('a link skipped on uninstall still says how to remove the section', async () => {
  const { printSkippedSymlink } = await import('../src/installer.js');
  const result = { status: 'skipped-symlink', path: '/h/.codex/AGENTS.md', resolved: '/b/AGENTS.md', existing: true };
  const out = printed(() => printSkippedSymlink(result, { section: 'workflow' }, null, { removing: true }));
  assert.match(out, /resolves through a symlink to \/b\/AGENTS\.md/);
  assert.match(out, /delete the devkit:begin workflow … devkit:end workflow lines by hand/);
});

// ── PR #59 review round 1: a file in doubt is left whole ────────────────────

const FENCED_EXAMPLE = 'notes\n\n```md\n<!-- devkit:begin workflow -->\nexample\n<!-- devkit:end workflow -->\n```\n';

test('install leaves a file in doubt byte-identical, prints what to do by hand, and installs the rest', () => {
  const home = freshHome();
  write(path.join(home, '.cursor', 'AGENTS.md'), FENCED_EXAMPLE);
  const r = install(home);
  assert.notEqual(r.status, 0, r.out);
  assert.equal(read(home, '.cursor/AGENTS.md'), FENCED_EXAMPLE);
  assert.ok(r.out.includes(path.join(home, '.cursor', 'AGENTS.md')), r.out);
  assert.match(r.out, /code fence.*line 3/, r.out);
  assert.match(r.out, /leave any example/, r.out);
  assert.match(r.out, /<!-- devkit:begin workflow https:/, 'the block to paste was not printed');
  assert.match(read(home, '.codex/AGENTS.md'), /^<!-- devkit:begin workflow /m, 'one file in doubt stopped the others');
});

test('one section in doubt keeps every section out of that file, on install and on uninstall', () => {
  const home = freshHome();
  // An indented copy of the workflow markers: doubt for workflow, none for personal.
  const mine = '# Mine\n\n    <!-- devkit:begin workflow -->\n';
  write(path.join(home, '.codex', 'AGENTS.md'), mine);
  const r = install(home, { env: { DEVKIT_PERSONAL: '1' } });
  assert.notEqual(r.status, 0, r.out);
  assert.equal(read(home, '.codex/AGENTS.md'), mine, 'the personal section was written into a file in doubt');
  assert.match(read(home, '.cursor/AGENTS.md'), /^<!-- devkit:begin personal /m);

  // A file with both sections that turns doubtful for one of them keeps both.
  const both = read(home, '.cursor/AGENTS.md');
  const doubtful = `    <!-- devkit:end workflow -->\n\n${both}`;
  write(path.join(home, '.cursor', 'AGENTS.md'), doubtful);
  const u = install(home, { args: ['--uninstall-sections', '--yes'] });
  assert.notEqual(u.status, 0, u.out);
  assert.equal(read(home, '.cursor/AGENTS.md'), doubtful, 'uninstall removed a section from a file in doubt');
  assert.equal(read(home, '.gemini/AGENTS.md'), '', 'the other files were not processed');
});

test('a section source that mentions its own markers is reported, and the other files still install', () => {
  const copy = freshHome();
  const tracked = spawnSync('git', ['ls-files', '-z'], { cwd: ROOT, encoding: 'utf8' }).stdout.split('\0').filter(Boolean);
  for (const rel of tracked) {
    const from = path.join(ROOT, rel);
    if (!fs.existsSync(from) || fs.lstatSync(from).isDirectory()) continue;
    fs.mkdirSync(path.dirname(path.join(copy, rel)), { recursive: true });
    fs.cpSync(from, path.join(copy, rel), { verbatimSymlinks: true });
  }
  fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(copy, 'node_modules'));
  fs.appendFileSync(path.join(copy, 'claude', 'devkit-workflow.md'), '\nNever edit below devkit:end workflow.\n');
  const home = freshHome();
  const r = spawnSync(process.execPath, [path.join(copy, 'install.js'), '--yes'], {
    cwd: copy,
    env: { PATH: process.env.PATH, HOME: home, DEVKIT_ENV_FILE: path.join(home, 'devkit.env'), DEVKIT_REPO_URL: URL, DEVKIT_MODE: 'full', DEVKIT_PERSONAL: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
    encoding: 'utf8',
    timeout: 60000,
  });
  const out = r.stdout + r.stderr;
  assert.notEqual(r.status, 0, out);
  assert.match(out, /devkit workflow section's own text/, out);
  assert.doesNotMatch(out, /^\s+at /m, 'a stack trace was printed');
  for (const rel of TARGETS) assert.match(read(home, rel), /^<!-- devkit:begin personal /m, `${rel} did not get the personal section`);
});

// A link with nothing behind it is skipped with or without a terminal; the line says which file
// is missing, not only that one is.
test('a dangling instruction link is skipped by name, with the file it is missing', () => {
  const home = freshHome();
  fs.mkdirSync(path.join(home, '.codex'));
  const missing = path.join(home, 'dotfiles', 'AGENTS.md');
  fs.symlinkSync(missing, path.join(home, '.codex', 'AGENTS.md'));
  const r = install(home, { env: { DEVKIT_AI_ENVS: 'codex' } });
  assert.equal(r.status, 0, r.out);
  const line = r.out.split('\n').find(l => l.includes(`Skipped ${path.join(home, '.codex', 'AGENTS.md')}`));
  assert.ok(line, r.out);
  assert.ok(line.includes(missing), `the missing file is not named: ${line}`);
  assert.match(line, /Fix or remove the link, then re-run/);
  assert.ok(!fs.existsSync(missing));
});

// Both sections go into a file in one pass, so a symlinked file is asked about once, naming both;
// written one at a time, an edit between the two prompts could leave one section in without the
// other. Each section still gets its own lines.
test('a symlinked file is asked about once for all its sections, and each skipped section is still printed', () => {
  const home = freshHome();
  const real = path.join(home, 'dotfiles', 'AGENTS.md');
  write(real, 'shared rules\n');
  fs.mkdirSync(path.join(home, '.codex'));
  const link = path.join(home, '.codex', 'AGENTS.md');
  fs.symlinkSync(real, link);
  const r = install(home, { env: { DEVKIT_PERSONAL: '1', DEVKIT_AI_ENVS: 'codex' } });
  assert.equal(r.status, 0, r.out);
  const asked = r.out.split('\n').filter(l => l.includes('No terminal:') && l.includes(link));
  assert.equal(asked.length, 1, `asked ${asked.length} times:\n${r.out}`);
  assert.match(asked[0], /Change the devkit workflow and personal sections in /, asked[0]);
  assert.equal(r.out.split(`Skipped ${link}`).length - 1, 2, r.out);
  assert.ok(r.out.includes(`<!-- devkit:begin workflow ${URL} -->`), 'the workflow block is not printed');
  assert.ok(r.out.includes(`<!-- devkit:begin personal ${URL} -->`), 'the personal block is not printed');
  assert.equal(fs.readFileSync(real, 'utf8'), 'shared rules\n');
});

test('one section into a symlinked file is asked about in the same words as before', () => {
  const home = freshHome();
  const real = path.join(home, 'dotfiles', 'AGENTS.md');
  write(real, 'shared rules\n');
  fs.mkdirSync(path.join(home, '.codex'));
  const link = path.join(home, '.codex', 'AGENTS.md');
  fs.symlinkSync(real, link);
  const r = install(home, { env: { DEVKIT_AI_ENVS: 'codex' } });
  assert.ok(r.out.includes(`No terminal: "${link} resolves through a symlink to ${real}, which may sit inside a git repo. Change the devkit workflow section in ${real}?" → skip ${link}`), r.out);
});

test('two sections into a regular file are still reported one by one, and a re-run changes nothing', () => {
  const home = freshHome();
  const file = path.join(home, '.codex', 'AGENTS.md');
  let r = install(home, { env: { DEVKIT_PERSONAL: '1', DEVKIT_AI_ENVS: 'codex' } });
  assert.equal(r.status, 0, r.out);
  assert.ok(r.out.includes(`Created ${file} with the devkit workflow section`), r.out);
  assert.ok(r.out.includes(`Wrote the devkit personal section in ${file}`), r.out);
  const text = fs.readFileSync(file, 'utf8');
  assert.ok(text.indexOf('<!-- devkit:begin workflow ') < text.indexOf('<!-- devkit:begin personal '), 'workflow comes first');
  r = install(home, { env: { DEVKIT_PERSONAL: '1', DEVKIT_AI_ENVS: 'codex' } });
  assert.equal(r.status, 0, r.out);
  assert.doesNotMatch(r.out, /Created .*AGENTS\.md|Wrote the devkit/, r.out);
  assert.equal(fs.readFileSync(file, 'utf8'), text);
});

// A copy of devkit whose workflow source names its own end marker, so the section can't be built.
function copyWithBrokenWorkflow() {
  const copy = freshHome();
  const tracked = spawnSync('git', ['ls-files', '-z'], { cwd: ROOT, encoding: 'utf8' }).stdout.split('\0').filter(Boolean);
  for (const rel of tracked) {
    const from = path.join(ROOT, rel);
    if (!fs.existsSync(from) || fs.lstatSync(from).isDirectory()) continue;
    fs.mkdirSync(path.dirname(path.join(copy, rel)), { recursive: true });
    fs.cpSync(from, path.join(copy, rel), { verbatimSymlinks: true });
  }
  fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(copy, 'node_modules'));
  fs.appendFileSync(path.join(copy, 'claude', 'devkit-workflow.md'), '\nNever edit below devkit:end workflow.\n');
  return copy;
}

// With no terminal a symlinked file is skipped before any write is tried, so the skip is the only
// place left to name a fault in devkit's own source. It is a failure there too, as it is for a
// regular file, and no instructions are given for a block that can't be built.
test('a broken section source behind a symlinked file, with no terminal, is named and fails the run', () => {
  const copy = copyWithBrokenWorkflow();
  const home = freshHome();
  const real = path.join(home, 'dotfiles', 'AGENTS.md');
  write(real, 'shared rules\n');
  fs.mkdirSync(path.join(home, '.codex'));
  fs.symlinkSync(real, path.join(home, '.codex', 'AGENTS.md'));
  const r = spawnSync(process.execPath, [path.join(copy, 'install.js'), '--yes'], {
    cwd: copy,
    env: { PATH: process.env.PATH, HOME: home, DEVKIT_ENV_FILE: path.join(home, 'devkit.env'), DEVKIT_REPO_URL: URL, DEVKIT_MODE: 'full', DEVKIT_AI_ENVS: 'codex' },
    stdio: ['ignore', 'pipe', 'pipe'],
    encoding: 'utf8',
    timeout: 60000,
  });
  const out = r.stdout + r.stderr;
  assert.ok(out.includes(path.join(home, '.codex', 'AGENTS.md')), `the symlinked file was not reached:\n${out}`);
  assert.match(out, /devkit workflow section's own text cannot be installed/, out);
  assert.notEqual(r.status, 0, out);
  assert.doesNotMatch(out, /answer yes|paste this block/, 'it says how to add a section that cannot be built');
  assert.doesNotMatch(out, /^\s+at /m, 'a stack trace was printed');
  assert.equal(fs.readFileSync(real, 'utf8'), 'shared rules\n');
  assert.ok(fs.lstatSync(path.join(home, '.codex', 'AGENTS.md')).isSymbolicLink());
});

test('a section skipped for its missing skills puts no doubt on the file, so the other section installs', () => {
  const home = freshHome();
  // A conflicting file where devkit links /implement for Codex: no workflow section there.
  write(path.join(home, '.codex', 'skills', 'implement'), 'not devkit\'s\n');
  // An indented copy of the workflow markers would be doubt, but only for workflow.
  const mine = '# Mine\n\n    <!-- devkit:begin workflow -->\n';
  write(path.join(home, '.codex', 'AGENTS.md'), mine);
  const r = install(home, { env: { DEVKIT_PERSONAL: '1' } });
  assert.match(r.out, /Skipped the devkit workflow section in .*\.codex\/AGENTS\.md.*\/implement/, r.out);
  assert.doesNotMatch(r.out, /\.codex\/AGENTS\.md.*code fence|\.codex\/AGENTS\.md: .*mentions/, r.out);
  const text = read(home, '.codex/AGENTS.md');
  assert.ok(text.startsWith(mine), text);
  assert.match(text, /^<!-- devkit:begin personal /m, 'the personal section was kept out by a section that was never going in');
});

test('two names linked to one file share its doubt: a section in doubt through one keeps the other out too', () => {
  const home = freshHome();
  // Cursor lacks /implement, so only Codex's path would carry the workflow section.
  write(path.join(home, '.cursor', 'skills', 'implement'), 'not devkit\'s\n');
  const mine = '    <!-- devkit:begin workflow -->\n';
  write(path.join(home, '.cursor', 'AGENTS.md'), mine);
  fs.mkdirSync(path.join(home, '.codex'), { recursive: true });
  fs.symlinkSync(path.join(home, '.cursor', 'AGENTS.md'), path.join(home, '.codex', 'AGENTS.md'));
  const r = install(home, { env: { DEVKIT_PERSONAL: '1' } });
  assert.notEqual(r.status, 0, r.out);
  assert.equal(read(home, '.cursor/AGENTS.md'), mine, 'personal went into a file its other name left whole');
  assert.doesNotMatch(r.out, /Wrote the devkit personal section in .*\.cursor\/AGENTS\.md/, r.out);
  assert.match(r.out, /line 1 mentions "devkit:begin workflow"/, r.out);
  assert.match(read(home, '.gemini/AGENTS.md'), /^<!-- devkit:begin personal /m);
});

// HOME reached through a link: every name is grouped by the file its bytes live at.
function linkedHome() {
  const real = freshHome();
  const home = path.join(freshHome(), 'home');
  fs.symlinkSync(real, home);
  return home;
}

test('two names linked to one file share its doubt under a linked HOME too', () => {
  const home = linkedHome();
  write(path.join(home, '.cursor', 'skills', 'implement'), 'not devkit\'s\n');
  const mine = '    <!-- devkit:begin workflow -->\n';
  write(path.join(home, '.cursor', 'AGENTS.md'), mine);
  fs.mkdirSync(path.join(home, '.codex'), { recursive: true });
  fs.symlinkSync(path.join(home, '.cursor', 'AGENTS.md'), path.join(home, '.codex', 'AGENTS.md'));
  const r = install(home, { env: { DEVKIT_PERSONAL: '1' } });
  assert.notEqual(r.status, 0, r.out);
  assert.equal(read(home, '.cursor/AGENTS.md'), mine, 'personal went into a file its other name left whole');
  assert.match(read(home, '.gemini/AGENTS.md'), /^<!-- devkit:begin personal /m);
});

test('uninstall through two names linked to one file: a section in doubt keeps both in, reported once', () => {
  for (const home of [freshHome(), linkedHome()]) {
    const both = upsertSection(upsertSection('# Mine\n', 'workflow', 'w\n', URL), 'personal', 'p\n', URL);
    const doubtful = `    <!-- devkit:end workflow -->\n\n${both}`;
    write(path.join(home, '.cursor', 'AGENTS.md'), doubtful);
    fs.mkdirSync(path.join(home, '.codex'), { recursive: true });
    fs.symlinkSync(path.join(home, '.cursor', 'AGENTS.md'), path.join(home, '.codex', 'AGENTS.md'));
    const r = install(home, { args: ['--uninstall-sections', '--yes'] });
    assert.notEqual(r.status, 0, r.out);
    assert.equal(read(home, '.cursor/AGENTS.md'), doubtful, 'a section came out of a file in doubt');
    assert.equal(r.out.match(/✗ .*AGENTS\.md: .*line 1 mentions/g)?.length, 1, r.out);
  }
});

test('uninstall rechecks every section it looked for, present or not, before removing any', async () => {
  const { uninstallSections } = await import('../src/installer.js');
  const home = freshHome();
  const file = path.join(home, 'AGENTS.md');
  // Only personal was present when uninstall looked; a workflow marker in doubt appeared since.
  const doubtful = `    <!-- devkit:begin workflow -->\n${upsertSection('# Mine\n', 'personal', 'p\n', URL)}`;
  write(file, doubtful);
  const entry = section => ({ mode: 'section', section, dest: file, src: 'claude/CLAUDE.md' });
  const r = await uninstallSections([entry('personal')], [entry('workflow'), entry('personal')]);
  assert.equal(r.failed, 1);
  assert.equal(fs.readFileSync(file, 'utf8'), doubtful);
});

test('uninstall through two names linked to one file removes both sections once, leaving the file as it was', () => {
  for (const home of [freshHome(), linkedHome()]) {
    const mine = '# Mine\n\nkeep\n';
    const both = upsertSection(upsertSection(mine, 'workflow', 'w\n', URL), 'personal', 'p\n', URL);
    write(path.join(home, '.cursor', 'AGENTS.md'), both);
    fs.mkdirSync(path.join(home, '.codex'), { recursive: true });
    fs.symlinkSync(path.join(home, '.cursor', 'AGENTS.md'), path.join(home, '.codex', 'AGENTS.md'));
    const r = install(home, { args: ['--uninstall-sections', '--yes'] });
    assert.equal(r.status, 0, r.out);
    assert.equal(read(home, '.cursor/AGENTS.md'), mine, r.out);
  }
});
