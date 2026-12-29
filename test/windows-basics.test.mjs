// What a Windows checkout needs before anything else can work: LF files, a home folder without HOME,
// file names Windows allows, and no claim of privacy that was not checked. Every test here runs on
// every system.
// Run: node --test test/windows-basics.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { readSkillMetadata } from '../src/skill-sync.js';
import { isolatedGitEnv } from './helpers/git-env.mjs';
import { installFilesInTerminal, ROOT } from './helpers/installer-terminal.mjs';

function tempDir(t, name) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), `devkit-${name}-`)));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const tracked = () => spawnSync('git', ['ls-files', '-z'], { cwd: ROOT, encoding: 'utf8' }).stdout.split('\0').filter(Boolean);

test('a checkout has LF line ends even where git is told to write CRLF', (t) => {
  const { env, cleanup } = isolatedGitEnv();
  t.after(cleanup);
  const dir = tempDir(t, 'eol');
  const git = (...args) => { const r = spawnSync('git', ['-c', 'core.autocrlf=true', ...args], { cwd: dir, env, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); };
  const files = { 'SKILL.md': '---\nname: a\n---\n', 'run.sh': '#!/bin/sh\necho hi\n', 'tool.mjs': 'export {};\n' };
  git('init', '-q');
  fs.copyFileSync(path.join(ROOT, '.gitattributes'), path.join(dir, '.gitattributes'));
  for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), text);
  git('add', '.');
  git('commit', '-qm', 'a');
  for (const name of Object.keys(files)) fs.rmSync(path.join(dir, name));
  git('checkout', '--', '.');
  for (const [name, text] of Object.entries(files)) assert.equal(fs.readFileSync(path.join(dir, name), 'utf8'), text, name);
});

test('a skill with CRLF line ends is read like one with LF', (t) => {
  const dir = tempDir(t, 'crlf');
  const text = '---\nname: alpha\ndescription: >\n  Does one thing.\n  Then another.\nmodel: opus\n---\n\nBody.\n';
  const metadata = (content) => {
    fs.mkdirSync(path.join(dir, 'skills', 'alpha'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'skills', 'alpha', 'SKILL.md'), content);
    return readSkillMetadata(dir, 'alpha');
  };
  const lf = metadata(text);
  assert.equal(lf.name, 'alpha');
  assert.deepEqual(metadata(text.replaceAll('\n', '\r\n')), lf);
});

// Only reads and dry runs: without HOME the home folder is the real one.
test('with no HOME the home folder is the one the system names', (t) => {
  const rootDir = tempDir(t, 'home');
  fs.mkdirSync(path.join(rootDir, 'skills', 'alpha'), { recursive: true });
  fs.writeFileSync(path.join(rootDir, 'skills', 'alpha', 'SKILL.md'), '---\nname: alpha\ndescription: Test skill.\n---\n');
  const url = (file) => JSON.stringify(pathToFileURL(path.join(ROOT, file)).href);
  const run = (home) => {
    const { HOME, ...env } = process.env;
    const r = spawnSync(process.execPath, ['--input-type=module', '-e', `
      import os from 'node:os';
      const { homeDir } = await import(${url('src/managed-section.js')});
      const { isLinkedFromDevkit } = await import(${url('src/installer.js')});
      const { syncAllSkills } = await import(${url('src/skill-sync.js')});
      isLinkedFromDevkit({ src: 'README.md', dest: '~/devkit-no-such-file' });
      syncAllSkills({ rootDir: ${JSON.stringify(rootDir)}, apply: false });
      console.log(JSON.stringify([homeDir(), os.homedir()]));
    `], { env: home ? { ...env, HOME: home } : env, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout.trim().split('\n').at(-1));
  };
  const [without, system] = run(null);
  assert.equal(without, system);
  assert.equal(run(rootDir)[0], rootDir, 'HOME no longer wins where it is set');
});

const RESERVED = /(^|\/)(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.[^/]*)?$/i;

test('no tracked file, and no scratch file a script writes, has a name Windows reserves', () => {
  const files = tracked();
  assert.ok(files.length > 100, 'git listed no files');
  assert.deepEqual(files.filter(f => RESERVED.test(f) || /[<>:"|?*\\]|[. ]$/.test(f)), []);
  for (const file of files.filter(f => f.endsWith('.sh') && !f.startsWith('test/'))) {
    const paths = read(file).match(/\/[\w.-]+/g) ?? [];
    assert.deepEqual(paths.filter(p => RESERVED.test(p)), [], file);
  }
});

// Git Bash makes the folder and then fails on its mode, so `mkdir -m` reads as "already there".
test('a delegated run gets its own folder, for its owner only, without mkdir -m', (t) => {
  for (const file of tracked().filter(f => /^(skills|share)\/.*\.(sh|md)$/.test(f))) assert.doesNotMatch(read(file), /mkdir\s+(-p\s+)?-m\b/, file);

  const { env, cleanup } = isolatedGitEnv();
  t.after(cleanup);
  const dir = tempDir(t, 'reserve');
  for (const args of [['init', '-q'], ['commit', '-q', '--allow-empty', '-m', 'a'], ['checkout', '-q', '-b', 'feat/x']]) spawnSync('git', args, { cwd: dir, env });
  const slug = `t${crypto.randomBytes(5).toString('hex')}`;
  const reserve = () => spawnSync('sh', [path.join(ROOT, 'skills/implement/scripts/delegate/reserve.sh'), slug], { cwd: dir, env, encoding: 'utf8' }).stdout;
  t.after(() => spawnSync('sh', ['-c', 'rm -rf "/tmp/delegate-$1"', 'sh', slug]));
  assert.equal(reserve(), `RUN=/tmp/delegate-${slug}\n`);
  assert.match(reserve(), /^STOP: .* exists/, 'one slug was reserved twice');
  if (process.platform !== 'win32') assert.equal(fs.statSync(`/tmp/delegate-${slug}`).mode & 0o777, 0o700);
});

test('where a file cannot be made private, the installer never says it is', (t) => {
  const home = tempDir(t, 'claim');
  const env = path.join(home, 'devkit.env');
  fs.writeFileSync(env, 'CONTEXT7_API_KEY=saved-key\n');
  fs.chmodSync(env, 0o644);
  const mcp = { src: 'claude/mcp.json', dest: '~/.mcp.json', name: 'Claude mcp.json', mode: 'copy' };
  // As on Windows and on some mounted disks: the call succeeds and changes nothing.
  const r = installFilesInTerminal(home, [mcp], { before: 'fs.chmodSync = () => {};' });
  assert.equal(r.results?.failed, 0, r.out);
  assert.doesNotMatch(r.out, /only you can read it now/, r.out);
  assert.match(r.out, /devkit\.env can hold an API key, and devkit could not limit who can open it/, r.out);
});
