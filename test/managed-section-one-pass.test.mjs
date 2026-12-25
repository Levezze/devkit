// Managed sections, one pass per file: every section a run puts into a file goes in with one symlink
// prompt and one write.
// Run: node --test test/*.test.mjs
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { upsertSection, applySectionsToFile } from '../src/managed-section.js';

const URL = 'https://example.invalid/owner/devkit';
const BODY = '## devkit workflow\n\nUse the ladder.\n';

const dirs = [];
afterEach(() => { while (dirs.length) fs.rmSync(dirs.pop(), { recursive: true, force: true }); });
function tmp() {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'devkit-section-')));
  dirs.push(d);
  return d;
}

// One pass per file: every section the run puts into a file goes in with one symlink prompt and
// one write. Written one at a time, an edit made while the user was asked about the second
// section could leave the first one in and the second refused.
const BOTH = [{ id: 'workflow', body: BODY, url: URL }, { id: 'personal', body: 'mine\n', url: URL }];
const statuses = r => Object.fromEntries([...r].map(([id, v]) => [id, v.status]));

test('one pass asks once about a symlinked file and writes every section, in order', async () => {
  const d = tmp();
  const real = path.join(d, 'real.md');
  const link = path.join(d, 'AGENTS.md');
  fs.writeFileSync(real, '# Mine\n');
  fs.symlinkSync(real, link);
  const asked = [];
  const r = await applySectionsToFile(link, { sections: BOTH, confirmSymlink: async (...args) => { asked.push(args); return true; } });
  assert.deepEqual(asked, [[link, real, ['workflow', 'personal']]], 'one prompt, naming the sections that change');
  assert.deepEqual(statuses(r), { workflow: 'updated', personal: 'updated' });
  assert.equal(fs.readFileSync(real, 'utf8'), upsertSection(upsertSection('# Mine\n', 'workflow', BODY, URL), 'personal', 'mine\n', URL));
});

test('one pass: an edit during the prompt that puts one section in doubt leaves the file with neither', async () => {
  const d = tmp();
  const real = path.join(d, 'real.md');
  const link = path.join(d, 'AGENTS.md');
  fs.writeFileSync(real, '# Mine\n');
  fs.symlinkSync(real, link);
  const edited = '# Mine\n\n    <!-- devkit:begin personal -->\n';
  const r = await applySectionsToFile(link, { sections: BOTH, confirmSymlink: async () => { fs.writeFileSync(real, edited); return true; } });
  assert.deepEqual(statuses(r), { workflow: 'failed', personal: 'failed' });
  assert.equal(r.get('workflow').id, 'personal', 'the section in doubt is named for the other one too');
  assert.match(r.get('personal').message, /changed while waiting/);
  assert.equal(fs.readFileSync(real, 'utf8'), edited, 'one section went in without the other');
});

test('one pass: a harmless edit during the prompt is kept, under both sections', async () => {
  const d = tmp();
  const real = path.join(d, 'real.md');
  const link = path.join(d, 'AGENTS.md');
  fs.writeFileSync(real, '# Mine\n');
  fs.symlinkSync(real, link);
  const r = await applySectionsToFile(link, { sections: BOTH, confirmSymlink: async () => { fs.writeFileSync(real, '# Mine\ntyped meanwhile\n'); return true; } });
  assert.deepEqual(statuses(r), { workflow: 'updated', personal: 'updated' });
  assert.equal(fs.readFileSync(real, 'utf8'), upsertSection(upsertSection('# Mine\ntyped meanwhile\n', 'workflow', BODY, URL), 'personal', 'mine\n', URL));
});

test('one pass reports each section as one write at a time would: created then written, unchanged, skipped', async () => {
  const d = tmp();
  const file = path.join(d, 'new', 'AGENTS.md');
  const never = async () => { throw new Error('a regular file was asked about'); };
  let r = await applySectionsToFile(file, { sections: BOTH, confirmSymlink: never });
  assert.deepEqual(statuses(r), { workflow: 'created', personal: 'updated' });
  assert.equal(r.get('workflow').path, file);
  const both = upsertSection(upsertSection('', 'workflow', BODY, URL), 'personal', 'mine\n', URL);
  assert.equal(fs.readFileSync(file, 'utf8'), both);
  r = await applySectionsToFile(file, { sections: BOTH, confirmSymlink: never });
  assert.deepEqual(statuses(r), { workflow: 'unchanged', personal: 'unchanged' });

  // Through a link, with only one section out of date: that one is asked about, and on a no it is
  // the only one skipped.
  const link = path.join(d, 'link.md');
  fs.symlinkSync(file, link);
  const asked = [];
  const newer = [BOTH[0], { ...BOTH[1], body: 'mine, edited\n' }];
  r = await applySectionsToFile(link, { sections: newer, confirmSymlink: async (...args) => { asked.push(args); return false; } });
  assert.deepEqual(asked, [[link, file, ['personal']]]);
  assert.deepEqual(statuses(r), { workflow: 'unchanged', personal: 'skipped-symlink' });
  assert.deepEqual(r.get('personal'), { status: 'skipped-symlink', path: link, resolved: file, existing: true });
  assert.equal(fs.readFileSync(file, 'utf8'), both);
});

test('one pass: a missing file behind a link is created only on a yes, with every section', async () => {
  const d = tmp();
  const real = path.join(d, 'real.md');
  const link = path.join(d, 'AGENTS.md');
  fs.symlinkSync(real, link);
  // A dangling link is skipped as before, for every section.
  let r = await applySectionsToFile(link, { sections: BOTH, confirmSymlink: async () => true });
  assert.deepEqual(statuses(r), { workflow: 'skipped-symlink', personal: 'skipped-symlink' });
  assert.ok(!fs.existsSync(real));
  // A file missing inside a linked directory is asked about once.
  const dir = path.join(d, 'dotfiles');
  fs.mkdirSync(dir);
  const linkedDir = path.join(d, 'config');
  fs.symlinkSync(dir, linkedDir);
  const asked = [];
  r = await applySectionsToFile(path.join(linkedDir, 'AGENTS.md'), { sections: BOTH, confirmSymlink: async (...args) => { asked.push(args); return false; } });
  assert.equal(asked.length, 1);
  assert.deepEqual(asked[0][2], ['workflow', 'personal']);
  assert.deepEqual(statuses(r), { workflow: 'skipped-symlink', personal: 'skipped-symlink' });
  assert.equal(r.get('personal').existing, false);
  assert.deepEqual(fs.readdirSync(dir), []);
  r = await applySectionsToFile(path.join(linkedDir, 'AGENTS.md'), { sections: BOTH, confirmSymlink: async () => true });
  assert.deepEqual(statuses(r), { workflow: 'created', personal: 'updated' });
  assert.equal(fs.readFileSync(path.join(dir, 'AGENTS.md'), 'utf8'), upsertSection(upsertSection('', 'workflow', BODY, URL), 'personal', 'mine\n', URL));
});

test('one pass: a section whose own text is broken fails alone, and the other still goes in', async () => {
  const d = tmp();
  const file = path.join(d, 'AGENTS.md');
  fs.writeFileSync(file, '# Mine\n');
  const broken = { id: 'workflow', body: `${BODY}\nNever edit below devkit:end workflow.\n`, url: URL };
  const r = await applySectionsToFile(file, { sections: [broken, BOTH[1]], confirmSymlink: async () => false });
  assert.deepEqual(statuses(r), { workflow: 'failed', personal: 'updated' });
  assert.match(r.get('workflow').message, /devkit workflow section's own text cannot be installed/);
  assert.equal(fs.readFileSync(file, 'utf8'), upsertSection('# Mine\n', 'personal', 'mine\n', URL));
});

test('one pass: a file one section leaves in doubt gets none of them, each reported for itself', async () => {
  const d = tmp();
  const file = path.join(d, 'AGENTS.md');
  const mine = '# Mine\n\n    <!-- devkit:begin personal -->\n';
  fs.writeFileSync(file, mine);
  const r = await applySectionsToFile(file, { sections: BOTH, confirmSymlink: async () => false });
  assert.deepEqual(statuses(r), { workflow: 'failed', personal: 'failed' });
  assert.equal(r.get('workflow').id, 'personal');
  assert.equal(r.get('personal').manual, true);
  assert.equal(fs.readFileSync(file, 'utf8'), mine);
});

// Only one of two sections out of date: the other is already in place, was never going to be
// written and is never asked about, so whatever happens to the write it is `unchanged`, as it is
// when each section is written on its own.
const stale = d => {
  const file = path.join(d, 'real.md');
  fs.writeFileSync(file, upsertSection(upsertSection('# Mine\n', 'workflow', BODY, URL), 'personal', 'mine\n', URL));
  return { file, text: fs.readFileSync(file, 'utf8'), newer: [BOTH[0], { ...BOTH[1], body: 'mine, edited\n' }] };
};

test('one pass: a write that fails is the out-of-date section\'s failure, and the one in place is unchanged', async () => {
  const d = tmp();
  const { file, text, newer } = stale(d);
  fs.linkSync(file, path.join(d, 'second-name.md'));
  const r = await applySectionsToFile(file, { sections: newer, confirmSymlink: async () => false });
  assert.deepEqual(statuses(r), { workflow: 'unchanged', personal: 'failed' });
  assert.deepEqual(r.get('workflow'), { status: 'unchanged', path: file });
  assert.equal(r.get('personal').manual, true);
  assert.equal(r.get('personal').id, 'personal');
  assert.equal(fs.readFileSync(file, 'utf8'), text);
});

test('one pass: a link moved during the prompt skips the section asked about, and the one in place is unchanged', async () => {
  const d = tmp();
  const { file, text, newer } = stale(d);
  const link = path.join(d, 'AGENTS.md');
  fs.symlinkSync(file, link);
  const other = path.join(d, 'other.md');
  fs.writeFileSync(other, '# Other\n');
  const r = await applySectionsToFile(link, { sections: newer, confirmSymlink: async () => { fs.unlinkSync(link); fs.symlinkSync(other, link); return true; } });
  assert.deepEqual(r.get('workflow'), { status: 'unchanged', path: file });
  assert.deepEqual(r.get('personal'), { status: 'skipped-symlink', path: link, resolved: other, existing: true, retargeted: true });
  assert.equal(fs.readFileSync(file, 'utf8'), text);
  assert.equal(fs.readFileSync(other, 'utf8'), '# Other\n');
});

// The yes covers the sections the prompt named. An edit made meanwhile that would have another
// section written too is not covered by it: nothing is written, and a re-run asks about both.
test('one pass: an edit during the prompt that would have a section written the prompt did not name writes nothing', async () => {
  const d = tmp();
  const { file, newer } = stale(d);
  const link = path.join(d, 'AGENTS.md');
  fs.symlinkSync(file, link);
  const asked = [];
  const edited = upsertSection('# Mine\n', 'personal', 'mine\n', URL);
  const r = await applySectionsToFile(link, { sections: newer, confirmSymlink: async (...args) => { asked.push(args[2]); fs.writeFileSync(file, edited); return true; } });
  assert.deepEqual(asked, [['personal']]);
  assert.deepEqual(statuses(r), { workflow: 'failed', personal: 'failed' });
  for (const id of ['workflow', 'personal']) {
    assert.match(r.get(id).message, /changed while waiting for the answer, and now the devkit workflow section would change too/);
    assert.equal(r.get(id).manual, undefined, 'nothing here needs an edit by hand: a re-run asks again');
  }
  assert.equal(fs.readFileSync(file, 'utf8'), edited, 'a section the prompt did not name was written');
  // The re-run names both.
  const again = [];
  await applySectionsToFile(link, { sections: newer, confirmSymlink: async (...args) => { again.push(args[2]); return false; } });
  assert.deepEqual(again, [['workflow', 'personal']]);
});

// An edit meanwhile that leaves the same sections to write is still kept, with one of two in place.
test('one pass: a harmless edit during the prompt, with one section in place, writes only the one asked about', async () => {
  const d = tmp();
  const { file, text, newer } = stale(d);
  const link = path.join(d, 'AGENTS.md');
  fs.symlinkSync(file, link);
  const r = await applySectionsToFile(link, { sections: newer, confirmSymlink: async () => { fs.writeFileSync(file, `${text}typed meanwhile\n`); return true; } });
  assert.deepEqual(statuses(r), { workflow: 'unchanged', personal: 'updated' });
  assert.equal(fs.readFileSync(file, 'utf8'), upsertSection(`${text}typed meanwhile\n`, 'personal', 'mine, edited\n', URL));
});

// The advice after a failed write is to paste the section by hand (a file with a second hard link
// here), so it must not name one the edit already put in place.
test('one pass: a write that fails after an edit put one section in place reports only the other', async () => {
  const d = tmp();
  const real = path.join(d, 'real.md');
  const link = path.join(d, 'AGENTS.md');
  fs.writeFileSync(real, '# Mine\n');
  fs.symlinkSync(real, link);
  const edited = upsertSection('# Mine\n', 'workflow', BODY, URL);
  const r = await applySectionsToFile(link, {
    sections: BOTH,
    confirmSymlink: async () => { fs.writeFileSync(real, edited); fs.linkSync(real, path.join(d, 'second-name.md')); return true; },
  });
  assert.deepEqual(statuses(r), { workflow: 'unchanged', personal: 'failed' });
  assert.equal(r.get('personal').manual, true);
  assert.equal(fs.readFileSync(real, 'utf8'), edited);
});

test('a call with no sections is a rejected promise, not a throw', async () => {
  await assert.rejects(Promise.resolve().then(() => applySectionsToFile(path.join(tmp(), 'AGENTS.md'), { confirmSymlink: async () => false })));
  let threw = false;
  try { applySectionsToFile(path.join(tmp(), 'AGENTS.md'), { confirmSymlink: async () => false }).catch(() => {}); } catch { threw = true; }
  assert.equal(threw, false);
});
