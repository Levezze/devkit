// Behaviour tests for the /setup-devkit and /setup-project wiring:
// - the installer's end-of-install hint (src/setup-offer.js); skills run inside an agent,
//   so the installer only says what to type and never prompts;
// - the shared reference both skills read, which must be installed where they look for it.
// Run: node --test test/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setupHints } from '../src/setup-offer.js';
import { getFilesForPackages } from '../src/packages.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const SETUP_FILES = [
  { src: 'skills/setup-devkit', dest: '~/.claude/skills/setup-devkit' },
  { src: 'skills/setup-project', dest: '~/.claude/skills/setup-project' },
];

test('after installing the setup skills, the hint names both of them', () => {
  const text = setupHints({ installedFiles: SETUP_FILES, results: { copied: 2, skipped: 0, failed: 0 } }).join('\n');
  assert.match(text, /\/setup-devkit/);
  assert.match(text, /\/setup-project/);
});

test('setup skills already linked (skipped) still get the hint', () => {
  assert.notDeepEqual(setupHints({ installedFiles: SETUP_FILES, results: { copied: 0, skipped: 2, failed: 0 } }), []);
});

test('no hint when the setup skills were not part of the install', () => {
  const files = [{ src: 'claude/CLAUDE.md', dest: '~/CLAUDE.md' }];
  assert.deepEqual(setupHints({ installedFiles: files, results: { copied: 1, skipped: 0, failed: 0 } }), []);
});

test('no hint after a failed install', () => {
  assert.deepEqual(setupHints({ installedFiles: SETUP_FILES, results: { copied: 1, skipped: 0, failed: 1 } }), []);
});

test('the installer prints the setup hint after installing', () => {
  const cli = fs.readFileSync(path.join(ROOT, 'src', 'cli.js'), 'utf8');
  assert.match(cli, /setupHints\(\{ installedFiles: filesToInstall, results \}\)/);
});

// Both skills point at one shared reference installed beside the resolver, so it must be
// part of every install that carries the resolver, and the path the skills name must be
// the path the installer writes.
test('the shared setup reference ships with the resolver and both skills point at it', () => {
  const files = getFilesForPackages(['skills'], ['claude']);
  const resolver = files.find(f => f.src === 'bin/devkit-config.mjs');
  const shared = files.find(f => f.src === 'share/workflow-setup.md');
  assert.ok(resolver, 'resolver entry missing');
  assert.ok(shared, 'shared setup reference entry missing from the skills package');
  assert.ok(fs.existsSync(path.join(ROOT, shared.src)), `${shared.src} does not exist`);
  for (const env of ['codex', 'cursor', 'antigravity']) {
    assert.ok(getFilesForPackages(['skills'], [env]).some(f => f.src === shared.src), `not installed for ${env}`);
  }
  for (const skill of ['setup-devkit', 'setup-project']) {
    const text = fs.readFileSync(path.join(ROOT, 'skills', skill, 'SKILL.md'), 'utf8');
    assert.ok(text.includes(shared.dest), `${skill}/SKILL.md does not point at ${shared.dest}`);
  }
});

test('the setup skills are user-invoked only', () => {
  for (const skill of ['setup-devkit', 'setup-project']) {
    const text = fs.readFileSync(path.join(ROOT, 'skills', skill, 'SKILL.md'), 'utf8');
    const frontmatter = text.split('---')[1];
    assert.match(frontmatter, /^disable-model-invocation: true$/m, `${skill} must not be model-invoked`);
  }
});
