// Resolver tests for the consult-peers section of bin/devkit-config.mjs: which layers may name the
// peers a consult sends the user's words to.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { MARKER, devkitConfigFixtures, write, body, source } from './helpers/devkit-config-fixtures.mjs';

const { sandbox, repo, run } = devkitConfigFixtures();

// consult-peers is machine-owned (D-16): the peers a consult sends the user's words to are the
// user's choice, never a branch's, so the project layer never supplies it.
test('consult-peers resolves from the user file, never from the committed project file', () => {
  const { root, home } = sandbox();
  const dir = repo(path.join(root, 'proj'));
  write(path.join(home, 'workflow.md'), '## consult-peers\nPeers: codex.\n');
  write(path.join(dir, '.devkit', 'workflow.md'), '## consult-peers\nnone\n');
  const r = run(dir, home, 'consult-peers');
  assert.equal(r.code, 0);
  assert.equal(body(r.out), 'Peers: codex.');
  assert.match(source(r.out), /\(user\)/);
});

test('consult-peers in the project file alone falls through to the default, and doctor says it is ignored', () => {
  const { root, home } = sandbox();
  const dir = repo(path.join(root, 'proj'));
  write(path.join(dir, '.devkit', 'workflow.md'), '## consult-peers\nPeers: claude.\n');
  const r = run(dir, home, 'consult-peers');
  assert.equal(r.code, 0);
  assert.equal(source(r.out), 'default');
  assert.equal(body(r.out), '');
  const d = run(dir, home, '--doctor');
  assert.match(d.out, /consult-peers.*ignored: machine-only section/);
});

test('a repo-local consult-peers section beats the user file, and none switches consulting off', () => {
  const { root, home } = sandbox();
  const dir = repo(path.join(root, 'proj'));
  write(path.join(home, 'workflow.md'), '## consult-peers\nPeers: codex, agy.\n');
  write(path.join(dir, '.devkit', 'workflow.local.md'), `${MARKER}\n## consult-peers\nnone\n`);
  const r = run(dir, home, 'consult-peers');
  assert.equal(r.code, 0);
  assert.equal(body(r.out), 'none');
  assert.match(source(r.out), /\(local\)/);
});
