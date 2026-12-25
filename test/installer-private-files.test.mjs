// The files that can hold an API key: devkit's .env and ~/.mcp.json. Only their owner reads them,
// and the key goes to the server through its environment, since a command line shows in the process
// list.
// Run: node --test test/installer-private-files.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT, installFilesInTerminal } from './helpers/installer-terminal.mjs';

const MCP = { src: 'claude/mcp.json', dest: '~/.mcp.json', name: 'Claude mcp.json', mode: 'copy' };
const SETTINGS = { src: 'claude/settings.json', dest: '~/.claude/settings.json', name: 'Claude settings.json', mode: 'copy' };
const modeOf = file => (fs.statSync(file).mode & 0o777).toString(8);

function freshHome(t) {
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'devkit-private-')));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  return { home, mcp: path.join(home, '.mcp.json'), env: path.join(home, 'devkit.env') };
}

function writeMode(file, content, mode) {
  fs.writeFileSync(file, content);
  fs.chmodSync(file, mode);
}

test('both files are created readable by their owner only, and a file that holds no key is not', (t) => {
  const { home, mcp, env } = freshHome(t);
  const r = installFilesInTerminal(home, [MCP, SETTINGS], { key: 'typed-key' });
  assert.equal(r.results?.copied, 2, r.out);
  assert.equal(modeOf(mcp), '600');
  assert.equal(modeOf(env), '600');
  assert.equal(modeOf(path.join(home, '.claude', 'settings.json')), '644');
});

test('~/.mcp.json is never readable by others, not even while it is being written', (t) => {
  const { home } = freshHome(t);
  const r = installFilesInTerminal(home, [MCP], {
    key: 'typed-key',
    before: `const real = fs.writeFileSync;
      fs.writeFileSync = (file, data, ...rest) => {
        real(file, data, ...rest);
        if (String(data).includes('typed-key')) console.log('WROTE ' + (fs.statSync(file).mode & 0o777).toString(8));
      };`,
  });
  assert.deepEqual(r.out.match(/^WROTE .*$/gm), ['WROTE 600', 'WROTE 600'], r.out);
});

test('files that are already there are tightened, overwritten or not, and their content is kept', (t) => {
  for (const overwrite of ['overwrite', 'skip']) {
    const { home, mcp, env } = freshHome(t);
    writeMode(mcp, '{"mine": "mcp"}\n', 0o644);
    writeMode(env, 'CONTEXT7_API_KEY=saved-key\n', 0o664);
    const r = installFilesInTerminal(home, [MCP], { overwrite });
    assert.equal(r.results?.failed, 0, r.out);
    assert.equal(modeOf(mcp), '600', overwrite);
    assert.equal(modeOf(env), '600', overwrite);
    assert.equal(fs.readFileSync(env, 'utf8'), 'CONTEXT7_API_KEY=saved-key\n');
    const text = fs.readFileSync(mcp, 'utf8');
    if (overwrite === 'skip') assert.equal(text, '{"mine": "mcp"}\n');
    else assert.match(text, /saved-key/);
    assert.match(r.out, /devkit\.env.*only you can read it now/, r.out);
  }
});

test('a stricter mode is not loosened, and a kept file that holds no key is left alone', (t) => {
  const { home, mcp } = freshHome(t);
  writeMode(mcp, '{"mine": "mcp"}\n', 0o400);
  const settings = path.join(home, '.claude', 'settings.json');
  fs.mkdirSync(path.dirname(settings));
  writeMode(settings, '{}\n', 0o664);
  const r = installFilesInTerminal(home, [MCP, SETTINGS], { overwrite: 'skip' });
  assert.equal(r.results?.skipped, 2, r.out);
  assert.equal(modeOf(mcp), '400');
  assert.equal(modeOf(settings), '664');
  assert.doesNotMatch(r.out, /only you can read it now/, r.out);
});

test('a kept link is not followed: what it points at keeps its mode, and the report says so', (t) => {
  const { home, mcp } = freshHome(t);
  const real = path.join(home, 'shared.json');
  writeMode(real, '{"mine": "mcp"}\n', 0o644);
  fs.symlinkSync(real, mcp);
  const r = installFilesInTerminal(home, [MCP], { overwrite: 'skip' });
  assert.equal(r.results?.failed, 0, r.out);
  assert.equal(modeOf(real), '644');
  assert.ok(r.out.includes(`chmod 600 ${real}`), r.out);
});

test('the key is in the server environment and in no command line', (t) => {
  const { home, mcp } = freshHome(t);
  const r = installFilesInTerminal(home, [MCP], { key: 'typed-key' });
  assert.equal(r.results?.copied, 1, r.out);
  const { mcpServers } = JSON.parse(fs.readFileSync(mcp, 'utf8'));
  assert.equal(mcpServers.context7.env.CONTEXT7_API_KEY, 'typed-key');
  for (const [id, { command, args }] of Object.entries(mcpServers)) {
    assert.doesNotMatch([command, ...args].join(' '), /typed-key|api-key|__[A-Z0-9_]+__/, id);
  }
});

test('a typed key is not saved where others could read it, and the run says so', (t) => {
  const { home, mcp, env } = freshHome(t);
  const real = path.join(home, 'shared.env');
  writeMode(real, 'OTHER=1\n', 0o644);
  fs.symlinkSync(real, env);
  const r = installFilesInTerminal(home, [MCP], { key: 'typed-key' });
  assert.equal(r.results?.copied, 1, r.out);
  assert.match(fs.readFileSync(mcp, 'utf8'), /typed-key/);
  assert.equal(fs.readFileSync(real, 'utf8'), 'OTHER=1\n');
  assert.match(r.out, /Not saved for future runs/, r.out);
  assert.doesNotMatch(r.out, /Saved to \.env/, r.out);

  fs.chmodSync(real, 0o600);
  installFilesInTerminal(home, [MCP], { key: 'typed-key' });
  assert.equal(fs.readFileSync(real, 'utf8'), 'OTHER=1\nCONTEXT7_API_KEY=typed-key\n', 'a link to a private file was not saved to');
  assert.ok(fs.lstatSync(env).isSymbolicLink(), 'the link was replaced');
  assert.equal(modeOf(real), '600');
});

test('only a regular file is tightened, and a link that leads nowhere is not reported', (t) => {
  const { home, mcp, env } = freshHome(t);
  fs.mkdirSync(env);
  fs.chmodSync(env, 0o755);
  fs.symlinkSync(path.join(home, 'gone.json'), mcp);
  const r = installFilesInTerminal(home, [MCP], { overwrite: 'skip' });
  assert.equal(modeOf(env), '755', r.out);
  assert.doesNotMatch(r.out, /ENOENT|Could not make/, r.out);
});

test('overwriting a file only its owner could read keeps it that way', (t) => {
  const { home } = freshHome(t);
  const settings = path.join(home, '.claude', 'settings.json');
  fs.mkdirSync(path.dirname(settings));
  writeMode(settings, '{}\n', 0o600);
  const r = installFilesInTerminal(home, [SETTINGS]);
  assert.equal(r.results?.copied, 1, r.out);
  assert.equal(modeOf(settings), '600');
});

test('a kept file from an older install that passes its key on the command line is named', (t) => {
  for (const [text, said] of [['{"args": ["--api-key", "old-key"]}\n', true], ['{"env": {"KEY": "old-key"}}\n', false]]) {
    const { home, mcp } = freshHome(t);
    writeMode(mcp, text, 0o600);
    const r = installFilesInTerminal(home, [MCP], { overwrite: 'skip' });
    assert.equal(/command line/.test(r.out), said, r.out);
    assert.doesNotMatch(r.out, /old-key/);
  }
});

test('a read-only .env stays as it is, and the run says the key was not saved', { skip: process.getuid?.() === 0 }, (t) => {
  const { home, env } = freshHome(t);
  writeMode(env, 'OTHER=1\n', 0o400);
  const r = installFilesInTerminal(home, [MCP], { key: 'typed-key' });
  assert.equal(r.results?.copied, 1, r.out);
  assert.match(r.out, /Not saved for future runs/, r.out);
  assert.equal(fs.readFileSync(env, 'utf8'), 'OTHER=1\n');
  assert.equal(modeOf(env), '400');
});

test('a key that was saved is reported as saved when only the clean-up failed', (t) => {
  const { home, env } = freshHome(t);
  const r = installFilesInTerminal(home, [MCP], { key: 'typed-key', before: "fs.rmSync = () => { throw new Error('injected rm failure'); };" });
  assert.deepEqual(r.results, { copied: 1, skipped: 0, failed: 0 }, r.out);
  assert.match(r.out, /Saved to \.env/, r.out);
  assert.equal(fs.readFileSync(env, 'utf8'), 'CONTEXT7_API_KEY=typed-key\n');
});

test('a kept destination that is a pipe is not read: that would wait for ever', (t) => {
  const { home, mcp } = freshHome(t);
  if (spawnSync('mkfifo', [mcp]).status !== 0) return t.skip('no mkfifo');
  const r = installFilesInTerminal(home, [MCP], { overwrite: 'skip' });
  assert.equal(r.results?.skipped, 1, r.out);
});

test('git ignores the folder a key passes through on its way into .env', () => {
  const r = spawnSync('git', ['check-ignore', '-q', '.devkit-relink-AbC123/new'], { cwd: ROOT });
  assert.equal(r.status, 0);
});

test('a .env that is a link to nowhere gets no key, and the run says why', (t) => {
  const { home, env } = freshHome(t);
  fs.symlinkSync(path.join(home, 'gone.env'), env);
  const r = installFilesInTerminal(home, [MCP], { key: 'typed-key' });
  assert.match(r.out, /it is a link that leads nowhere/, r.out);
  assert.ok(!fs.existsSync(path.join(home, 'gone.env')));
});

test('when neither the write nor the clean-up works, the run names what was left', (t) => {
  const { home } = freshHome(t);
  const r = installFilesInTerminal(home, [MCP], { key: 'typed-key', before: `fs.rmSync = () => { throw new Error('injected rm failure'); };
    fs.renameSync = () => { throw new Error('injected rename failure'); };` });
  const left = r.out.match(/delete (\S+), which could not be removed/)?.[1];
  assert.ok(left && fs.existsSync(path.join(left, 'new')), r.out);
});
