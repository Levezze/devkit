// Managed sections, a dangling instruction link: the skip says which file is missing.
// Run: node --test test/*.test.mjs
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { applySectionToFile } from '../src/managed-section.js';

const URL = 'https://example.invalid/owner/devkit';
const BODY = '## devkit workflow\n\nUse the ladder.\n';

const dirs = [];
afterEach(() => { while (dirs.length) fs.rmSync(dirs.pop(), { recursive: true, force: true }); });
function tmp() {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'devkit-section-')));
  dirs.push(d);
  return d;
}

const opts = (extra = {}) => ({ id: 'workflow', body: BODY, url: URL, confirmSymlink: async () => false, ...extra });

// The skip names what is missing, so the user can tell which link to fix: the file the link leads
// to, through any links between.
test('a dangling symlink names the file that is missing, through a chain of links too', async () => {
  const d = tmp();
  const missing = path.join(d, 'dotfiles', 'missing.md');
  fs.symlinkSync(missing, path.join(d, 'middle.md'));
  const link = path.join(d, 'AGENTS.md');
  fs.symlinkSync('middle.md', link);
  const r = await applySectionToFile(link, opts({ confirmSymlink: async () => true }));
  assert.equal(r.status, 'skipped-symlink');
  assert.equal(r.message, `${link} is a symlink to a missing file (${missing})`);
});

// A link's target is read against the directory the link is really in, as the kernel reads it. A
// link reached through a linked directory, with `..` in its target, is the usual dotfiles layout:
// ~/.codex -> ~/dotfiles/codex, and ~/dotfiles/codex/AGENTS.md -> ../shared/AGENTS.md.
test('a dangling relative link reached through a linked directory names the path the link really leads to', async () => {
  const d = tmp();
  fs.mkdirSync(path.join(d, 'dotfiles', 'codex'), { recursive: true });
  fs.symlinkSync(path.join(d, 'dotfiles', 'codex'), path.join(d, '.codex'));
  fs.symlinkSync('../shared/AGENTS.md', path.join(d, 'dotfiles', 'codex', 'AGENTS.md'));
  const link = path.join(d, '.codex', 'AGENTS.md');
  const missing = path.join(d, 'dotfiles', 'shared', 'AGENTS.md');
  let r = await applySectionToFile(link, opts({ confirmSymlink: async () => true }));
  assert.equal(r.status, 'skipped-symlink');
  assert.equal(r.message, `${link} is a symlink to a missing file (${missing})`);
  // A file that is there, where the target would lead if the linked directory were a real one, is
  // not the missing file.
  fs.mkdirSync(path.join(d, 'shared'));
  fs.writeFileSync(path.join(d, 'shared', 'AGENTS.md'), 'not this one\n');
  r = await applySectionToFile(link, opts({ confirmSymlink: async () => true }));
  assert.equal(r.message, `${link} is a symlink to a missing file (${missing})`);
  assert.equal(fs.readFileSync(path.join(d, 'shared', 'AGENTS.md'), 'utf8'), 'not this one\n');
});

test('a link through a directory that is itself a dangling link names where that directory leads', async () => {
  const d = tmp();
  fs.symlinkSync(path.join(d, 'nowhere'), path.join(d, 'config'));
  const link = path.join(d, 'AGENTS.md');
  fs.symlinkSync('config/AGENTS.md', link);
  const r = await applySectionToFile(link, opts({ confirmSymlink: async () => true }));
  assert.equal(r.status, 'skipped-symlink');
  assert.equal(r.message, `${link} is a symlink to a missing file (${path.join(d, 'nowhere', 'AGENTS.md')})`);
});
