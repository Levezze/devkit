// Behaviour tests for the /setup-devkit and /setup-project wiring:
// - the installer's end-of-install hint (src/setup-offer.js); skills run inside an agent,
//   so the installer only names the setup skills that are actually linked;
// - manual mode bringing a setup skill's prerequisites;
// - the shared reference both skills read, which must be installed where they look for it.
// Run: node --test test/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setupHints } from '../src/setup-offer.js';
import { getFilesForPackages, getAllItems, withSetupPrerequisites } from '../src/packages.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const SETUP_FILES = [
  { src: 'skills/setup-devkit', dest: '~/.claude/skills/setup-devkit' },
  { src: 'skills/setup-project', dest: '~/.claude/skills/setup-project' },
];
const available = (...srcs) => file => srcs.includes(file.src);

test('the hint names both setup skills when both are available', () => {
  const text = setupHints({ installedFiles: SETUP_FILES, isAvailable: available('skills/setup-devkit', 'skills/setup-project') }).join('\n');
  assert.match(text, /\/setup-devkit/);
  assert.match(text, /\/setup-project/);
});

test('the hint names only the setup skills that are actually available', () => {
  const onlyProject = setupHints({ installedFiles: SETUP_FILES, isAvailable: available('skills/setup-project') }).join('\n');
  assert.match(onlyProject, /\/setup-project/);
  assert.doesNotMatch(onlyProject, /\/setup-devkit/);
  const onlyDevkit = setupHints({ installedFiles: SETUP_FILES, isAvailable: available('skills/setup-devkit') }).join('\n');
  assert.match(onlyDevkit, /\/setup-devkit/);
  assert.doesNotMatch(onlyDevkit, /\/setup-project/);
});

test('no hint when no setup skill is available', () => {
  assert.deepEqual(setupHints({ installedFiles: SETUP_FILES, isAvailable: () => false }), []);
  const files = [{ src: 'claude/CLAUDE.md', dest: '~/CLAUDE.md' }];
  assert.deepEqual(setupHints({ installedFiles: files, isAvailable: () => true }), []);
});

// Manual mode installs exactly the picked items, so a setup skill picked alone must bring
// the two files it cannot run without.
test('picking one setup skill alone in manual mode also installs its prerequisites', () => {
  for (const skill of ['setup-devkit', 'setup-project']) {
    const picked = getAllItems(['claude']).filter(item => item.src === `skills/${skill}`);
    assert.equal(picked.length, 1);
    const files = withSetupPrerequisites(picked);
    for (const src of ['bin/devkit-config.mjs', 'share/workflow-setup.md']) {
      const entry = files.find(f => f.src === src);
      assert.ok(entry, `${skill} alone does not bring ${src}`);
      assert.equal(entry.mode, 'link');
    }
  }
});

test('prerequisites are added once and only for the setup skills', () => {
  const items = getAllItems(['claude']);
  const both = withSetupPrerequisites(items.filter(i => /^skills\/setup-/.test(i.src) || i.src === 'bin/devkit-config.mjs'));
  assert.equal(both.filter(f => f.src === 'bin/devkit-config.mjs').length, 1);
  assert.equal(both.filter(f => f.src === 'share/workflow-setup.md').length, 1);
  const other = items.filter(i => i.src === 'skills/tdd');
  assert.deepEqual(withSetupPrerequisites(other), other);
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
