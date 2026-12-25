// Saving an API key to devkit's .env. The file is the user's: .env.example, which they are told to
// copy, starts with comments, and people keep notes in it.
// Run: node --test test/installer-env-file.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { installFilesInTerminal } from './helpers/installer-terminal.mjs';

const MCP = { src: 'claude/mcp.json', dest: '~/.mcp.json', name: 'Claude mcp.json', mode: 'copy' };

// Installs mcp.json typing `key` at the prompt, with `before` as the .env (null: none). Returns
// the .env afterwards.
function saveKey(t, before, key = 'typed-key') {
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'devkit-env-')));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const envFile = path.join(home, 'devkit.env');
  if (before !== null) fs.writeFileSync(envFile, before);
  const r = installFilesInTerminal(home, [MCP], { key });
  assert.deepEqual(r.results, { copied: 1, skipped: 0, failed: 0 }, r.out);
  assert.match(r.out, /Enter your Context7 API key/, r.out);
  assert.ok(fs.readFileSync(path.join(home, '.mcp.json'), 'utf8').includes(key), 'the key did not reach mcp.json');
  return fs.readFileSync(envFile, 'utf8');
}

test('a new key is added after everything already in the file, comments and blank lines included', (t) => {
  const mine = '# my notes\n\nOTHER = "a # b"\n  # indented\nnot a variable\n';
  assert.equal(saveKey(t, mine), `${mine}CONTEXT7_API_KEY=typed-key\n`);
});

test('a last line with no line break is not joined to the new key', (t) => {
  assert.equal(saveKey(t, '# note\nOTHER=1'), '# note\nOTHER=1\nCONTEXT7_API_KEY=typed-key\n');
});

test('an empty value is filled in where it stands, once', (t) => {
  assert.equal(
    saveKey(t, '# keys\nCONTEXT7_API_KEY=\n\n# the rest\nOTHER=1\n', 'a$&b=c'),
    '# keys\nCONTEXT7_API_KEY=a$&b=c\n\n# the rest\nOTHER=1\n',
  );
});

test('with no .env yet, the file holds just the key', (t) => {
  assert.equal(saveKey(t, null), 'CONTEXT7_API_KEY=typed-key\n');
});

test('a key typed on a second run is not asked for or written again', (t) => {
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'devkit-env-')));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  installFilesInTerminal(home, [MCP], { key: 'first' });
  const r = installFilesInTerminal(home, [MCP], { key: 'second' });
  assert.doesNotMatch(r.out, /Enter your/, r.out);
  assert.equal(fs.readFileSync(path.join(home, 'devkit.env'), 'utf8'), 'CONTEXT7_API_KEY=first\n');
});

test('a write that fails half-way keeps every line of the file', (t) => {
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'devkit-env-')));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const envFile = path.join(home, 'devkit.env');
  fs.writeFileSync(envFile, '# mine\nOTHER=1\n');
  installFilesInTerminal(home, [MCP], {
    key: 'typed-key',
    before: `const real = fs.writeFileSync;
      fs.writeFileSync = (file, data, ...rest) => { real(file, String(data).slice(0, 5), ...rest); throw new Error('injected full disk'); };`,
  });
  assert.equal(fs.readFileSync(envFile, 'utf8'), '# mine\nOTHER=1\n');
  assert.deepEqual(fs.readdirSync(home), ['devkit.env']);
});
