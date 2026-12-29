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

// Windows gives its own home folder whatever HOME says. A stand-in for os.homedir() does the same here,
// so each command is seen to read HOME first, and the system's folder only without it, on every system.
function runCommand(name, args, { home, system, cwd, env = {} }) {
  const inherited = { ...process.env };
  for (const key of ['HOME', 'XDG_CONFIG_HOME', 'DEVKIT_CONFIG_HOME', 'CLAUDE_CONFIG_DIR', 'CODEX_HOME', 'CLAUDE_CODE_SESSION_ID', 'CODEX_THREAD_ID', 'PWD']) delete inherited[key];
  const standIn = `data:text/javascript,${encodeURIComponent(`import os from 'node:os'; os.homedir = () => ${JSON.stringify(system)};`)}`;
  const r = spawnSync(process.execPath, ['--import', standIn, path.join(ROOT, 'bin', `${name}.mjs`), ...args], {
    cwd, env: { ...inherited, ...env, ...(home && { HOME: home }) }, encoding: 'utf8',
  });
  return { code: r.status, out: r.stdout + r.stderr };
}
function twoHomes(t) {
  const dir = tempDir(t, 'homes');
  const made = name => { const d = path.join(dir, name); fs.mkdirSync(d); return d; };
  return { home: made('home'), system: made('system'), cwd: made('work') };
}

test('devkit-config reads the user layer under HOME, else under the home folder the system names', (t) => {
  const { home, system, cwd } = twoHomes(t);
  const layer = dir => path.join(dir, '.config', 'devkit', 'workflow.md');
  const set = runCommand('devkit-config', ['--doctor'], { home, system, cwd });
  assert.ok(set.out.includes(layer(home)), set.out);
  const unset = runCommand('devkit-config', ['--doctor'], { system, cwd });
  assert.ok(unset.out.includes(layer(system)), unset.out);
});

test('devkit-requests reads both tools\' records under HOME, else under the home folder the system names', (t) => {
  const { home, system, cwd } = twoHomes(t);
  const { env, cleanup } = isolatedGitEnv();
  t.after(cleanup);
  assert.equal(spawnSync('git', ['init', '-q'], { cwd, env }).status, 0);
  const id = '11111111-1111-4111-8111-111111111111';
  const timestamp = '2026-01-05T20:00:00.000Z';
  for (const [dir, name] of [[home, 'HOME'], [system, 'the system']]) {
    const files = {
      [`.claude/projects/-p/${id}.jsonl`]: [
        { type: 'user', uuid: id, timestamp, isSidechain: false, promptSource: 'sdk', message: { role: 'user', content: `claude under ${name}` } },
      ],
      [`.codex/sessions/2026/01/05/rollout-2026-01-05T15-00-00-${id}.jsonl`]: [
        { type: 'session_meta', timestamp, payload: { id, source: 'vscode' } },
        { type: 'response_item', timestamp, payload: { type: 'message', role: 'user', id: 'msg_1', content: [{ type: 'input_text', text: `codex under ${name}` }], internal_chat_message_metadata_passthrough: { content_item_kinds: ['prompt'] } } },
      ],
    };
    for (const [file, records] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
      fs.writeFileSync(path.join(dir, file), records.map(r => JSON.stringify(r)).join('\n') + '\n');
    }
  }
  for (const [tool, variable] of [['claude', 'CLAUDE_CODE_SESSION_ID'], ['codex', 'CODEX_THREAD_ID']]) {
    const set = runCommand('devkit-requests', [], { home, system, cwd, env: { [variable]: id } });
    assert.ok(set.out.includes(`${tool} under HOME`), set.out);
    const unset = runCommand('devkit-requests', [], { system, cwd, env: { [variable]: id } });
    assert.ok(unset.out.includes(`${tool} under the system`), unset.out);
  }
});

test('devkit-section asks about a linked folder below the home folder, with HOME and without it', (t) => {
  const { home, system, cwd } = twoHomes(t);
  for (const [dir, options] of [[home, { home, system }], [system, { system }]]) {
    fs.mkdirSync(path.join(dir, 'real'));
    fs.symlinkSync(path.join(dir, 'real'), path.join(dir, 'linked'), 'junction');
    const r = runCommand('devkit-section', ['apply', 'workflow', path.join(dir, 'linked', 'CLAUDE.md')], { ...options, cwd });
    assert.equal(r.code, 3, r.out);
    assert.deepEqual(fs.readdirSync(path.join(dir, 'real')), [], 'it wrote through the link unasked');
  }
  // A link above the home folder is the machine's own, and not asked about.
  const above = `${path.dirname(system)}-above`;
  fs.symlinkSync(path.dirname(system), above, 'junction');
  t.after(() => fs.rmSync(above, { force: true }));
  const at = name => path.join(above, name);
  // With HOME set, the system's folder is another one: only HOME can put the link above the home folder.
  for (const [name, options] of [['home', { home: at('home'), system }], ['system', { system: at('system') }]]) {
    const r = runCommand('devkit-section', ['apply', 'workflow', path.join(at(name), 'CLAUDE.md')], { ...options, cwd });
    assert.equal(r.code, 0, r.out);
  }
});

const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;
// Windows refuses such a name for a folder as well as for a file.
const refused = file => file.split('/').some(part => RESERVED.test(part) || /[<>:"|?*\\]|[. ]$/.test(part));

test('no tracked file, and no scratch file a script writes, has a name Windows reserves', () => {
  const files = tracked();
  assert.ok(files.length > 100, 'git listed no files');
  for (const bad of ['nul', 'skills/nul/SKILL.md', 'a/Con.txt', 'dir./file.txt', 'a/b ', 'a:b']) assert.ok(refused(bad), bad);
  for (const good of ['.gitignore', 'a/null.md', 'console/x.txt']) assert.ok(!refused(good), good);
  assert.deepEqual(files.filter(refused), []);
  for (const file of files.filter(f => f.endsWith('.sh') && !f.startsWith('test/'))) {
    const names = [...read(file).matchAll(/\/([\w.-]+)/g)].map(m => m[1]);
    assert.deepEqual(names.filter(n => RESERVED.test(n)), [], file);
  }
});

const MKDIR_MODE = /\bmkdir\s+(-\S+\s+)*(-[a-z]*m|--mode\b)/;

// Git Bash makes the folder and then fails on its mode, so `mkdir -m` reads as "already there".
test('a delegated run gets its own folder, for its owner only, without mkdir -m', (t) => {
  for (const file of tracked().filter(f => /^(skills|share)\/.*\.(sh|md)$/.test(f))) assert.doesNotMatch(read(file), MKDIR_MODE, file);
  for (const bad of ['mkdir -m 700 x', 'mkdir -m700 x', 'mkdir -pm 700 x', 'mkdir -p -m 700 x', 'mkdir --mode=700 x']) assert.match(bad, MKDIR_MODE);
  assert.doesNotMatch('mkdir -p x-m', MKDIR_MODE);

  const { env, cleanup } = isolatedGitEnv();
  t.after(cleanup);
  const dir = tempDir(t, 'reserve');
  for (const args of [['init', '-q'], ['commit', '-q', '--allow-empty', '-m', 'a'], ['checkout', '-q', '-b', 'feat/x']]) {
    const r = spawnSync('git', args, { cwd: dir, env, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
  }
  // A stand-in for one command, found before the real one. It leaves a file that says it ran.
  const bin = tempDir(t, 'bin');
  const standIn = (command, text) => {
    fs.mkdirSync(path.join(bin, command));
    fs.writeFileSync(path.join(bin, command, command), `#!/bin/sh\n: > "$0.ran"\n${text}\n`, { mode: 0o755 });
    return path.join(bin, command);
  };
  const reserve = (slug, first = '') => {
    const r = spawnSync('sh', ['-c', 'umask 022; PATH=${3:+$3:}$PATH; exec sh "$1" "$2"', 'sh', path.join(ROOT, 'skills/implement/scripts/delegate/reserve.sh'), slug, first], { cwd: dir, env, encoding: 'utf8' });
    assert.ifError(r.error);
    assert.equal(r.status, 0, r.stderr);
    return r.stdout;
  };
  const reserved = first => {
    const slug = `t${crypto.randomBytes(5).toString('hex')}`;
    t.after(() => spawnSync('sh', ['-c', 'rm -rf "/tmp/delegate-$1"', 'sh', slug]));
    assert.equal(reserve(slug, first), `RUN=/tmp/delegate-${slug}\n`);
    return slug;
  };
  const slug = reserved();
  assert.match(reserve(slug), /^STOP: .* exists/, 'one slug was reserved twice');
  if (process.platform === 'win32') return;
  const mode = name => fs.statSync(`/tmp/delegate-${name}`).mode & 0o777;
  assert.equal(mode(slug), 0o700);
  // Each of umask and chmod hides the loss of the other, so each is seen to hold alone. Where /tmp has
  // a default ACL, mkdir takes no notice of the umask.
  for (const [command, text] of [['mkdir', 'umask 022; command -p mkdir "$@"'], ['chmod', 'exit 1']]) {
    const first = standIn(command, text);
    assert.equal(mode(reserved(first)), 0o700, `open with the stand-in for ${command}`);
    assert.ok(fs.existsSync(path.join(first, `${command}.ran`)), `the script never called the stand-in for ${command}`);
  }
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

// Windows still saves it, as it always has: its modes say nothing, and S3 brings the real check.
test('a typed key is not saved to a file others may still open, except on Windows', (t) => {
  const home = tempDir(t, 'typed');
  const env = path.join(home, 'devkit.env');
  fs.writeFileSync(env, 'OTHER=kept\n');
  fs.chmodSync(env, 0o644);
  const mcp = { src: 'claude/mcp.json', dest: '~/.mcp.json', name: 'Claude mcp.json', mode: 'copy' };
  const r = installFilesInTerminal(home, [mcp], { key: 'typed-key', before: 'fs.chmodSync = () => {};' });
  assert.equal(r.results?.failed, 0, r.out);
  assert.match(r.out, /devkit could not limit who can open it/, r.out);
  const saved = fs.readFileSync(env, 'utf8');
  if (process.platform === 'win32') {
    assert.match(saved, /^CONTEXT7_API_KEY=typed-key$/m);
  } else {
    assert.match(r.out, /Not saved for future runs/, r.out);
    assert.equal(saved, 'OTHER=kept\n');
  }
});
