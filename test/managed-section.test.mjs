// Managed sections: devkit adds its block to an instruction file between
// <!-- devkit:begin <id> [url] --> and <!-- devkit:end <id> -->, and never changes a byte outside it.
// Run: node --test test/*.test.mjs
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  upsertSection, removeSection, renderBody, normalizeRepoUrl, resolveRepoUrl,
  applySectionToFile, applySectionsToFile, removeSectionFromFile, inspectSection, previewSections, targetOf, MarkerError, ManualEditError,
} from '../src/managed-section.js';

const URL = 'https://example.invalid/owner/devkit';
const BODY = '## devkit workflow\n\nUse the ladder.\n';

const dirs = [];
afterEach(() => { while (dirs.length) fs.rmSync(dirs.pop(), { recursive: true, force: true }); });
function tmp() {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'devkit-section-')));
  dirs.push(d);
  return d;
}

// ── pure text ────────────────────────────────────────────────────────────────

test('appends to an existing file, leaving every earlier byte as it was', () => {
  const before = '# Mine\n\nmy rules\n';
  const after = upsertSection(before, 'workflow', BODY, URL);
  assert.ok(after.startsWith(before), 'bytes before the section changed');
  assert.equal(after.slice(before.length),
    `\n<!-- devkit:begin workflow ${URL} -->\n## devkit workflow\n\nSource and updates: ${URL}\n\nUse the ladder.\n<!-- devkit:end workflow -->\n`);
});

test('an empty file gets the section alone', () => {
  const after = upsertSection('', 'workflow', BODY, URL);
  assert.ok(after.startsWith(`<!-- devkit:begin workflow ${URL} -->\n`));
  assert.ok(after.endsWith('<!-- devkit:end workflow -->\n'));
});

test('re-install replaces only the content between the markers', () => {
  const head = 'top\n';
  const tail = '\nwritten after the section\n';
  const old = `${head}\n<!-- devkit:begin workflow ${URL} -->\nold body\n<!-- devkit:end workflow -->${tail}`;
  const after = upsertSection(old, 'workflow', BODY, URL);
  assert.ok(after.startsWith(`${head}\n<!-- devkit:begin workflow ${URL} -->\n## devkit workflow\n`));
  assert.ok(after.endsWith(`<!-- devkit:end workflow -->${tail}`), 'bytes after the section changed');
  assert.doesNotMatch(after, /old body/);
});

test('idempotent: a second upsert returns the same bytes', () => {
  const once = upsertSection('a\n', 'workflow', BODY, URL);
  assert.equal(upsertSection(once, 'workflow', BODY, URL), once);
});

test('an existing section with an old URL is replaced in place, never duplicated', () => {
  const old = `x\n\n<!-- devkit:begin workflow https://old.invalid/a/b -->\n## devkit workflow\n\nSource and updates: https://old.invalid/a/b\n\nold\n<!-- devkit:end workflow -->\ny\n`;
  const after = upsertSection(old, 'workflow', BODY, URL);
  assert.equal(after.match(/devkit:begin workflow/g).length, 1);
  assert.ok(after.startsWith(`x\n\n<!-- devkit:begin workflow ${URL} -->\n`));
  assert.ok(after.endsWith('<!-- devkit:end workflow -->\ny\n'));
  assert.doesNotMatch(after, /old\.invalid/);
});

test('a section written without a URL is replaced when a URL appears, and vice versa', () => {
  const bare = upsertSection('x\n', 'workflow', BODY, null);
  assert.match(bare, /^<!-- devkit:begin workflow -->$/m);
  assert.doesNotMatch(bare, /Source and updates/);
  const withUrl = upsertSection(bare, 'workflow', BODY, URL);
  assert.equal(withUrl.match(/devkit:begin workflow/g).length, 1);
  assert.match(withUrl, new RegExp(`^<!-- devkit:begin workflow ${URL} -->$`, 'm'));
  const backToBare = upsertSection(withUrl, 'workflow', BODY, null);
  assert.equal(backToBare, bare);
});

test('ids do not match by prefix', () => {
  const other = '<!-- devkit:begin workflow-extra -->\nkeep\n<!-- devkit:end workflow-extra -->\n';
  const after = upsertSection(other, 'workflow', BODY, URL);
  assert.ok(after.startsWith(other));
  assert.equal(removeSection(after, 'workflow').text, other);
});

test('two ids live side by side in one file', () => {
  const one = upsertSection('mine\n', 'workflow', BODY, URL);
  const two = upsertSection(one, 'personal', '# Personal\n\nbe terse\n', URL);
  assert.ok(two.startsWith(one));
  assert.equal(upsertSection(two, 'workflow', BODY, URL), two);
  assert.equal(removeSection(two, 'personal').text, one);
});

for (const [name, before] of [
  ['a trailing newline', '# Mine\n\nmy rules\n'],
  ['no trailing newline', '# Mine\n\nmy rules'],
  ['an empty file', ''],
  ['CRLF line endings', '# Mine\r\n\r\nmy rules\r\n'],
]) {
  test(`uninstall restores a file with ${name} byte for byte`, () => {
    const installed = upsertSection(before, 'workflow', BODY, URL);
    const { text, removed } = removeSection(installed, 'workflow');
    assert.equal(removed, true);
    assert.equal(text, before);
  });
}

test('remove on a file without the section is a no-op', () => {
  assert.deepEqual(removeSection('plain\n', 'workflow'), { text: 'plain\n', removed: false });
});

for (const [name, text] of [
  ['a duplicate begin', '<!-- devkit:begin workflow -->\na\n<!-- devkit:end workflow -->\n<!-- devkit:begin workflow -->\nb\n<!-- devkit:end workflow -->\n'],
  ['a begin without an end', 'x\n<!-- devkit:begin workflow -->\nbody\n'],
  ['an end without a begin', 'x\n<!-- devkit:end workflow -->\n'],
  ['an end before its begin', '<!-- devkit:end workflow -->\n<!-- devkit:begin workflow -->\n'],
  ['another marker inside the section', '<!-- devkit:begin workflow -->\n<!-- devkit:begin personal -->\n<!-- devkit:end workflow -->\n'],
]) {
  test(`refuses ${name}`, () => {
    assert.throws(() => upsertSection(text, 'workflow', BODY, URL), ManualEditError);
    assert.throws(() => removeSection(text, 'workflow'), ManualEditError);
  });
}

test('a body carrying a marker line is refused', () => {
  assert.throws(() => upsertSection('', 'workflow', 'x\n<!-- devkit:end workflow -->\n', URL), MarkerError);
});

test('the source line goes under the first heading, or on top when there is none', () => {
  assert.equal(renderBody('## H\n\ntext\n', URL), `## H\n\nSource and updates: ${URL}\n\ntext`);
  assert.equal(renderBody('no heading\n', URL), `Source and updates: ${URL}\n\nno heading`);
  // A heading further down is not the section's heading: the line stays on top.
  assert.equal(renderBody('intro prose\n\n## Later\n\ntext\n', URL), `Source and updates: ${URL}\n\nintro prose\n\n## Later\n\ntext`);
  assert.equal(renderBody('\n\n## H\ntext\n', URL), `## H\n\nSource and updates: ${URL}\n\ntext`);
  assert.equal(renderBody('## H\n\ntext\n', null), '## H\n\ntext');
});

// ── repo URL ─────────────────────────────────────────────────────────────────

for (const [raw, want] of [
  ['https://github.com/o/r.git', 'https://github.com/o/r'],
  ['https://github.com/o/r', 'https://github.com/o/r'],
  ['https://user:tok3n@github.com/o/r.git', 'https://github.com/o/r'],
  ['http://host.example/o/r.git', 'https://host.example/o/r'],
  ['git@github.com:o/r.git', 'https://github.com/o/r'],
  ['ssh://git@github.com/o/r.git', 'https://github.com/o/r'],
  ['ssh://git@github.com:2222/o/r.git', 'https://github.com/o/r'],
  ['git+https://github.com/o/r.git', 'https://github.com/o/r'],
  ['git+ssh://git@github.com/o/r.git', 'https://github.com/o/r'],
  ['git://github.com/o/r.git', 'https://github.com/o/r'],
  // Shorthand is npm's `repository` syntax, read only from package.json (see below): a remote or
  // an override shaped like it is a relative local path.
  ['github:o/r', null],
  ['o/r', null],
  ['file:///home/me/devkit', null],
  ['/home/me/devkit', null],
  ['../devkit', null],
  ['C:\\src\\devkit', null],
  ['', null],
  [undefined, null],
]) {
  test(`normalizeRepoUrl(${JSON.stringify(raw)}) → ${want}`, () => {
    assert.equal(normalizeRepoUrl(raw), want);
  });
}

test('resolveRepoUrl prefers package.json repository, then the origin remote', () => {
  assert.equal(resolveRepoUrl({ packageJson: { repository: { url: 'git+https://h.example/o/r.git' } }, originUrl: () => 'git@x.example:a/b.git' }), 'https://h.example/o/r');
  assert.equal(resolveRepoUrl({ packageJson: { repository: 'h.example/o/r' }, originUrl: () => null }), null, 'a bare host path is not a GitHub shorthand');
  assert.equal(resolveRepoUrl({ packageJson: { repository: 'o/r' }, originUrl: () => null }), 'https://github.com/o/r');
  assert.equal(resolveRepoUrl({ packageJson: { repository: 'github:o/r' }, originUrl: () => null }), 'https://github.com/o/r');
  assert.equal(resolveRepoUrl({ packageJson: {}, originUrl: () => 'repos/devkit' }), null, 'a relative local remote became a GitHub URL');
  assert.equal(resolveRepoUrl({ packageJson: {}, originUrl: () => 'git@x.example:a/b.git' }), 'https://x.example/a/b');
  assert.equal(resolveRepoUrl({ packageJson: {}, originUrl: () => null }), null);
  assert.equal(resolveRepoUrl({ packageJson: {}, originUrl: () => { throw new Error('no git'); } }), null);
});

// ── files ────────────────────────────────────────────────────────────────────

const opts = (extra = {}) => ({ id: 'workflow', body: BODY, url: URL, confirmSymlink: async () => false, ...extra });

test('creates a missing file and its parent directory', async () => {
  const d = tmp();
  const file = path.join(d, 'new', 'dir', 'AGENTS.md');
  const r = await applySectionToFile(file, opts());
  assert.equal(r.status, 'created');
  assert.equal(fs.readFileSync(file, 'utf8'), upsertSection('', 'workflow', BODY, URL));
});

test('appends to an existing file, then reports unchanged on a second run without writing', async () => {
  const d = tmp();
  const file = path.join(d, 'CLAUDE.md');
  fs.writeFileSync(file, 'mine\n');
  assert.equal((await applySectionToFile(file, opts())).status, 'updated');
  const written = fs.readFileSync(file, 'utf8');
  const mtime = fs.statSync(file).mtimeMs;
  assert.equal((await applySectionToFile(file, opts())).status, 'unchanged');
  assert.equal(fs.readFileSync(file, 'utf8'), written);
  assert.equal(fs.statSync(file).mtimeMs, mtime, 'an unchanged file was rewritten');
});

test('uninstall leaves the file byte-identical to before install', async () => {
  const d = tmp();
  const file = path.join(d, 'AGENTS.md');
  fs.writeFileSync(file, 'line one\nline two');
  await applySectionToFile(file, opts());
  const r = await removeSectionFromFile(file, opts());
  assert.equal(r.status, 'removed');
  assert.equal(fs.readFileSync(file, 'utf8'), 'line one\nline two');
});

test('malformed markers fail clearly and leave the file alone', async () => {
  const d = tmp();
  const file = path.join(d, 'AGENTS.md');
  const bad = 'x\n<!-- devkit:begin workflow -->\nno end\n';
  fs.writeFileSync(file, bad);
  const r = await applySectionToFile(file, opts());
  assert.equal(r.status, 'failed');
  assert.match(r.message, /devkit:begin workflow/);
  assert.match(r.message, /devkit:end workflow/);
  assert.equal(fs.readFileSync(file, 'utf8'), bad);
});

test('a directory at the destination fails clearly', async () => {
  const d = tmp();
  const file = path.join(d, 'AGENTS.md');
  fs.mkdirSync(file);
  const r = await applySectionToFile(file, opts());
  assert.equal(r.status, 'failed');
  assert.match(r.message, /not a regular file/);
});

test('a symlinked target is skipped when the answer is no, and written through on yes', async () => {
  const d = tmp();
  const real = path.join(d, 'dotfiles', 'AGENTS.md');
  fs.mkdirSync(path.dirname(real));
  fs.writeFileSync(real, 'shared\n');
  const link = path.join(d, 'AGENTS.md');
  fs.symlinkSync(real, link);

  const asked = [];
  const no = await applySectionToFile(link, opts({ confirmSymlink: async (p, target) => { asked.push([p, target]); return false; } }));
  assert.equal(no.status, 'skipped-symlink');
  assert.deepEqual(asked, [[link, real]], 'the prompt must name the file the link resolves to');
  assert.equal(fs.readFileSync(real, 'utf8'), 'shared\n');

  const yes = await applySectionToFile(link, opts({ confirmSymlink: async () => true }));
  assert.equal(yes.status, 'updated');
  assert.ok(fs.lstatSync(link).isSymbolicLink(), 'the link was replaced');
  assert.equal(fs.readFileSync(real, 'utf8'), upsertSection('shared\n', 'workflow', BODY, URL));
});

// A devkit checkout elsewhere: install.js and src/packages.js beside claude/.
function fakeCheckout(d) {
  const personal = path.join(d, 'devkit', 'claude', 'CLAUDE.md');
  fs.mkdirSync(path.dirname(personal), { recursive: true });
  fs.mkdirSync(path.join(d, 'devkit', 'src'));
  fs.writeFileSync(path.join(d, 'devkit', 'install.js'), '');
  fs.writeFileSync(path.join(d, 'devkit', 'src', 'packages.js'), '');
  fs.writeFileSync(personal, 'personal\n');
  return personal;
}

test('an old devkit link to claude/CLAUDE.md is reported and never written through', async () => {
  const d = tmp();
  const personal = fakeCheckout(d);
  const link = path.join(d, 'AGENTS.md');
  fs.symlinkSync(personal, link);
  let asked = false;
  const r = await applySectionToFile(link, opts({ confirmSymlink: async () => { asked = true; return true; } }));
  assert.equal(r.status, 'legacy-link');
  assert.equal(asked, false, 'an old devkit link must not be offered for writing through');
  assert.equal(fs.readlinkSync(link), personal);
  assert.equal(fs.readFileSync(personal, 'utf8'), 'personal\n');
});

test('a dangling symlink is skipped, not followed into a new file', async () => {
  const d = tmp();
  const link = path.join(d, 'AGENTS.md');
  fs.symlinkSync(path.join(d, 'missing.md'), link);
  const r = await applySectionToFile(link, opts({ confirmSymlink: async () => true }));
  assert.equal(r.status, 'skipped-symlink');
  assert.equal(fs.existsSync(path.join(d, 'missing.md')), false);
});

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
  assert.ok(r.message.startsWith(`${link} is a symlink to a missing file`), r.message);
  assert.ok(r.message.includes(path.join(d, 'dotfiles')), `the missing path is not named: ${r.message}`);
});

test('a link to some other claude/CLAUDE.md is an ordinary symlink, offered for writing through', async () => {
  const d = tmp();
  const mine = path.join(d, 'dotfiles', 'claude', 'CLAUDE.md');
  fs.mkdirSync(path.dirname(mine), { recursive: true });
  fs.writeFileSync(mine, 'my dotfiles\n');
  const link = path.join(d, 'CLAUDE.md');
  fs.symlinkSync(mine, link);
  const asked = [];
  const r = await applySectionToFile(link, opts({ confirmSymlink: async (p, t) => { asked.push(t); return false; } }));
  assert.equal(r.status, 'skipped-symlink');
  assert.deepEqual(asked, [mine]);
});

test('a symlinked target already current is not asked about again', async () => {
  const d = tmp();
  const real = path.join(d, 'real.md');
  fs.writeFileSync(real, 'x\n');
  const link = path.join(d, 'AGENTS.md');
  fs.symlinkSync(real, link);
  await applySectionToFile(link, opts({ confirmSymlink: async () => true }));
  const never = async () => { throw new Error('asked about a file that needs no write'); };
  assert.equal((await applySectionToFile(link, opts({ confirmSymlink: never }))).status, 'unchanged');
  assert.equal((await removeSectionFromFile(path.join(d, 'other-link.md'), opts({ confirmSymlink: never }))).status, 'absent');
  fs.writeFileSync(path.join(d, 'plain.md'), 'none\n');
  fs.symlinkSync(path.join(d, 'plain.md'), path.join(d, 'plain-link.md'));
  assert.equal((await removeSectionFromFile(path.join(d, 'plain-link.md'), opts({ confirmSymlink: never }))).status, 'absent');
});

// ── review round 1 ───────────────────────────────────────────────────────────

const lfOnly = s => !s.includes('\r');
const crlfOnly = s => !/(^|[^\r])\n/.test(s) && !/\r(?!\n)/.test(s);

test('a CRLF file gets a CRLF block, stays CRLF on re-install, and is restored byte for byte', () => {
  const before = '# Mine\r\n\r\nmy rules\r\n';
  const once = upsertSection(before, 'workflow', BODY, URL);
  assert.ok(crlfOnly(once), JSON.stringify(once));
  assert.equal(upsertSection(once, 'workflow', BODY, URL), once);
  assert.equal(removeSection(once, 'workflow').text, before);
});

test('an LF file stays LF', () => {
  assert.ok(lfOnly(upsertSection('a\nb\n', 'workflow', BODY, URL)));
});

test('removal from a CRLF file keeps the lines around the block apart', () => {
  const text = `# Mine\r\n<!-- devkit:begin workflow -->\r\nx\r\n<!-- devkit:end workflow -->\r\n# After\r\n`;
  assert.equal(removeSection(text, 'workflow').text, '# Mine\r\n# After\r\n');
});

for (const [name, before] of [
  ['no final newline', 'one'],
  ['a final newline', 'one\n'],
  ['a blank line at the end', 'one\n\n'],
]) {
  test(`text written after the block survives removal (file with ${name})`, () => {
    const installed = upsertSection(before, 'workflow', BODY, URL) + 'two\n';
    const { text } = removeSection(installed, 'workflow');
    assert.ok(text.includes('one') && text.includes('two'));
    assert.doesNotMatch(text, /onetwo/);
    assert.ok(text.startsWith(before.replace(/\n+$/, '')) && text.endsWith('two\n'), JSON.stringify(text));
    assert.match(text, /one\n+two\n$/);
  });
}

test('a block at the top of the file with text after it leaves only that text', () => {
  const text = `<!-- devkit:begin workflow -->\nx\n<!-- devkit:end workflow -->\nafter\n`;
  assert.equal(removeSection(text, 'workflow').text, 'after\n');
});

test('renderBody reads a CRLF source the same as an LF one', () => {
  assert.equal(renderBody('## devkit workflow\r\n\r\nUse the ladder.\r\n', URL), renderBody(BODY, URL));
  assert.equal(renderBody('## devkit workflow\r\n\r\nUse the ladder.\r\n', null), renderBody(BODY, null));
});

test('a marker line with trailing text is not a marker, and its text is never deleted', () => {
  const trailing = 'x\n<!-- devkit:begin workflow -->\nbody\n<!-- devkit:end workflow --> KEEP ME\n';
  assert.throws(() => upsertSection(trailing, 'workflow', BODY, URL), /no "devkit:end workflow"/);
  assert.throws(() => removeSection(trailing, 'workflow'), ManualEditError);
  // A line that only mentions the marker is no marker, and no file holding one is written.
  const lone = 'notes\n<!-- devkit:end workflow --> KEEP ME\n';
  assert.throws(() => upsertSection(lone, 'workflow', BODY, URL), ManualEditError);
  assert.throws(() => removeSection(lone, 'workflow'), ManualEditError);
});

test('an unclosed comment is not a marker, and is not appended after', () => {
  // The comment runs to the first `-->`, which would be the appended begin marker's own, so
  // that marker would be comment text and the section could never be found again.
  const text = 'a\n<!-- devkit:begin workflow\nb\n';
  assert.throws(() => removeSection(text, 'workflow'), ManualEditError);
  assert.throws(() => upsertSection(text, 'workflow', BODY, URL), /unclosed HTML comment/);
  // A section an older devkit appended there sits partly inside the comment: it is refused,
  // never removed or rewritten.
  const appended = `${text}${upsertSection('', 'workflow', BODY, URL)}`;
  assert.throws(() => removeSection(appended, 'workflow'), /unclosed HTML comment/);
  assert.throws(() => upsertSection(appended, 'workflow', BODY, URL), /unclosed HTML comment/);
});

for (const fence of ['```', '~~~', '````']) {
  test(`markers inside a ${fence} code fence are never taken for the section: the file is refused`, () => {
    // A shorter fence of the same kind inside a longer one does not close it.
    const inner = fence === '````' ? '```\n' : '';
    const doc = `# Docs\n\n${fence}markdown\n${inner}<!-- devkit:begin workflow -->\nexample\n<!-- devkit:end workflow -->\n${fence}\n`;
    assert.throws(() => upsertSection(doc, 'workflow', BODY, URL), /fence/);
    assert.throws(() => removeSection(doc, 'workflow'), /fence/);
  });
}

test('a file ending inside an unclosed fence is refused rather than appended to again and again', () => {
  const text = 'intro\n```\ncode with no closing fence\n';
  assert.throws(() => upsertSection(text, 'workflow', BODY, URL), /fence/);
});

test('one malformed section stops every write to the file, whichever id is written', () => {
  const text = 'x\n<!-- devkit:begin workflow -->\nno end\n';
  assert.throws(() => upsertSection(text, 'personal', BODY, URL), /devkit:begin workflow/);
  assert.throws(() => removeSection(text, 'personal'), /devkit:begin workflow/);
});

for (const [raw, want] of [
  ['https://git.example:8443/team/devkit.git', 'https://git.example:8443/team/devkit'],
  ['https://github.com:443/o/r', 'https://github.com/o/r'],
  ['git@github.com:/o/r.git', 'https://github.com/o/r'],
  ['C:Users/alice@corp.example/devkit', null],
  ['foo:bar/baz@qux', null],
  ['~/src/devkit', null],
  ['./devkit', null],
  ['D:/src/devkit', null],
  ['\\\\server\\share\\devkit', null],
]) {
  test(`normalizeRepoUrl(${JSON.stringify(raw)}) → ${want} (round 1)`, () => {
    assert.equal(normalizeRepoUrl(raw), want);
  });
}

test('an update replaces the file whole: a reader holding the old file still sees all of it', async () => {
  const d = tmp();
  const file = path.join(d, 'AGENTS.md');
  const mine = 'my rules\n'.repeat(50);
  fs.writeFileSync(file, mine);
  const fd = fs.openSync(file, 'r');
  try {
    const r = await applySectionToFile(file, opts());
    assert.equal(r.status, 'updated');
    const buf = Buffer.alloc(mine.length + 10);
    const n = fs.readSync(fd, buf, 0, buf.length, 0);
    assert.equal(buf.subarray(0, n).toString(), mine, 'the old file was truncated and rewritten in place');
  } finally {
    fs.closeSync(fd);
  }
  assert.match(fs.readFileSync(file, 'utf8'), /devkit:begin workflow/);
  assert.deepEqual(fs.readdirSync(d), ['AGENTS.md'], 'a temp file was left behind');
});

test('an update keeps the file mode, through a symlink too', async () => {
  const d = tmp();
  const real = path.join(d, 'real.md');
  fs.writeFileSync(real, 'x\n');
  fs.chmodSync(real, 0o640);
  const link = path.join(d, 'AGENTS.md');
  fs.symlinkSync(real, link);
  const r = await applySectionToFile(link, opts({ confirmSymlink: async () => true }));
  assert.equal(r.status, 'updated');
  assert.ok(fs.lstatSync(link).isSymbolicLink(), 'the link was replaced');
  assert.equal(fs.statSync(real).mode & 0o777, 0o640);
  assert.match(fs.readFileSync(real, 'utf8'), /devkit:begin workflow/);
  assert.deepEqual(fs.readdirSync(d).sort(), ['AGENTS.md', 'real.md']);
});

test('a read-only file is not replaced', async () => {
  const d = tmp();
  const file = path.join(d, 'AGENTS.md');
  fs.writeFileSync(file, 'x\n');
  fs.chmodSync(file, 0o444);
  const r = await applySectionToFile(file, opts());
  assert.equal(r.status, 'failed');
  assert.equal(fs.readFileSync(file, 'utf8'), 'x\n');
  assert.deepEqual(fs.readdirSync(d), ['AGENTS.md']);
});

test('a file that is not valid UTF-8 is left alone', async () => {
  const d = tmp();
  const file = path.join(d, 'AGENTS.md');
  const bytes = Buffer.from([0x93, 0x71, 0x94, 0x0a]); // Windows-1252 “q”
  fs.writeFileSync(file, bytes);
  const r = await applySectionToFile(file, opts());
  assert.equal(r.status, 'failed');
  assert.match(r.message, /UTF-8/);
  assert.ok(fs.readFileSync(file).equals(bytes));
});

test('Ctrl-C at the symlink prompt propagates, on apply and on remove', async () => {
  const d = tmp();
  const real = path.join(d, 'real.md');
  fs.writeFileSync(real, upsertSection('x\n', 'workflow', 'old\n', URL));
  const link = path.join(d, 'AGENTS.md');
  fs.symlinkSync(real, link);
  const cancel = async () => { const e = new Error('User force closed the prompt'); e.name = 'ExitPromptError'; throw e; };
  await assert.rejects(applySectionToFile(link, opts({ confirmSymlink: cancel })), { name: 'ExitPromptError' });
  await assert.rejects(removeSectionFromFile(link, opts({ confirmSymlink: cancel })), { name: 'ExitPromptError' });
});

test('a skipped symlink says whether the file already carries the section', async () => {
  const d = tmp();
  const withBlock = path.join(d, 'with.md');
  fs.writeFileSync(withBlock, upsertSection('x\n', 'workflow', 'old\n', URL));
  const without = path.join(d, 'without.md');
  fs.writeFileSync(without, 'x\n');
  fs.symlinkSync(withBlock, path.join(d, 'a.md'));
  fs.symlinkSync(without, path.join(d, 'b.md'));
  assert.equal((await applySectionToFile(path.join(d, 'a.md'), opts())).existing, true);
  assert.equal((await applySectionToFile(path.join(d, 'b.md'), opts())).existing, false);
});

// ── review round 2 ───────────────────────────────────────────────────────────

test('an edit made while the symlink prompt is open is kept, on apply and on remove', async () => {
  const d = tmp();
  const real = path.join(d, 'real.md');
  fs.writeFileSync(real, 'shared\n');
  const link = path.join(d, 'AGENTS.md');
  fs.symlinkSync(real, link);
  const editWhileAsking = text => async () => { fs.appendFileSync(real, text); return true; };

  const applied = await applySectionToFile(link, opts({ confirmSymlink: editWhileAsking('typed meanwhile\n') }));
  assert.equal(applied.status, 'updated');
  assert.equal(fs.readFileSync(real, 'utf8'), upsertSection('shared\ntyped meanwhile\n', 'workflow', BODY, URL));

  const removed = await removeSectionFromFile(link, opts({ confirmSymlink: editWhileAsking('after the block\n') }));
  assert.equal(removed.status, 'removed');
  assert.equal(fs.readFileSync(real, 'utf8'), 'shared\ntyped meanwhile\nafter the block\n');
});

test('an edit during the prompt that breaks the markers is a conflict, and the file keeps the edit', async () => {
  const d = tmp();
  const real = path.join(d, 'real.md');
  fs.writeFileSync(real, 'shared\n');
  const link = path.join(d, 'AGENTS.md');
  fs.symlinkSync(real, link);
  const broken = 'shared\n<!-- devkit:begin workflow -->\nno end\n';
  const r = await applySectionToFile(link, opts({ confirmSymlink: async () => { fs.writeFileSync(real, broken); return true; } }));
  assert.equal(r.status, 'failed');
  assert.match(r.message, /changed/);
  assert.equal(fs.readFileSync(real, 'utf8'), broken);
});

test('a marker example inside a list-item fence is refused, on apply and on remove', () => {
  const doc = [
    '1. Write the section like this:',
    '',
    '    ```md',
    '    <!-- devkit:begin workflow -->',
    '    example body',
    '    <!-- devkit:end workflow -->',
    '    ```',
    '',
  ].join('\n');
  assert.throws(() => upsertSection(doc, 'workflow', BODY, URL), ManualEditError);
  assert.throws(() => removeSection(doc, 'workflow'), ManualEditError);
});

test('the temp file is owner-only before any byte is written', async () => {
  const d = tmp();
  const file = path.join(d, 'AGENTS.md');
  fs.writeFileSync(file, 'private\n');
  fs.chmodSync(file, 0o600);
  const modes = [];
  const original = fs.writeFileSync;
  const oldMask = process.umask(0o022);
  fs.writeFileSync = function (target, ...rest) {
    if (typeof target === 'number') modes.push(fs.fstatSync(target).mode & 0o777);
    return original.call(this, target, ...rest);
  };
  try {
    assert.equal((await applySectionToFile(file, opts())).status, 'updated');
  } finally {
    fs.writeFileSync = original;
    process.umask(oldMask);
  }
  assert.deepEqual(modes, [0o600]);
  assert.equal(fs.statSync(file).mode & 0o777, 0o600);
});

test('a new file still gets the usual mode', async () => {
  const d = tmp();
  const file = path.join(d, 'AGENTS.md');
  const oldMask = process.umask(0o022);
  try {
    assert.equal((await applySectionToFile(file, opts())).status, 'created');
  } finally {
    process.umask(oldMask);
  }
  assert.equal(fs.statSync(file).mode & 0o777, 0o644);
});

// Root searches any directory, so this one needs an ordinary user.
test('a path that cannot be looked up is failed, not missing', { skip: process.getuid?.() === 0 }, async () => {
  const d = tmp();
  const locked = path.join(d, 'locked');
  fs.mkdirSync(locked);
  fs.writeFileSync(path.join(locked, 'AGENTS.md'), upsertSection('x\n', 'workflow', BODY, URL));
  fs.chmodSync(locked, 0o000);
  try {
    const file = path.join(locked, 'AGENTS.md');
    assert.equal(inspectSection(file, 'workflow').status, 'failed');
    assert.equal((await removeSectionFromFile(file, opts())).status, 'failed');
    assert.equal((await applySectionToFile(file, opts())).status, 'failed');
  } finally {
    fs.chmodSync(locked, 0o700);
  }
});

test('a symlink loop is failed, not a dangling link', async () => {
  const d = tmp();
  fs.symlinkSync(path.join(d, 'b.md'), path.join(d, 'a.md'));
  fs.symlinkSync(path.join(d, 'a.md'), path.join(d, 'b.md'));
  const file = path.join(d, 'a.md');
  const inspected = inspectSection(file, 'workflow');
  assert.equal(inspected.status, 'failed');
  assert.match(inspected.message, /ELOOP|loop|too many/i);
  assert.equal((await removeSectionFromFile(file, opts())).status, 'failed');
});

test('a dangling symlink is still absent for uninstall', () => {
  const d = tmp();
  fs.symlinkSync(path.join(d, 'gone.md'), path.join(d, 'a.md'));
  assert.equal(inspectSection(path.join(d, 'a.md'), 'workflow').status, 'absent');
});

test('removing an LF block from CRLF text takes back a whole CRLF break', () => {
  const lfBlock = upsertSection('', 'workflow', BODY, URL);
  for (const mine of ['# Mine\r\n\r\n', '# Mine\r\n']) {
    assert.equal(removeSection(mine + lfBlock, 'workflow').text, mine.replace(/\r\n$/, ''));
  }
  assert.equal(removeSection(`# Mine\r\n\r\n${lfBlock}more\r\n`, 'workflow').text, '# Mine\r\nmore\r\n');
});

test('an end marker cannot swallow a comment after it, and only begin takes a URL', () => {
  const swallowing = `a\n\n<!-- devkit:begin workflow -->\nb\n<!-- devkit:end workflow --><!--keep-->\n`;
  assert.throws(() => removeSection(swallowing, 'workflow'), ManualEditError);
  assert.throws(() => upsertSection(swallowing, 'workflow', BODY, URL), ManualEditError);
  const urlOnEnd = `a\n\n<!-- devkit:begin workflow -->\nb\n<!-- devkit:end workflow ${URL} -->\n`;
  assert.throws(() => removeSection(urlOnEnd, 'workflow'), ManualEditError);
  const urlSwallowing = `<!-- devkit:begin workflow ${URL}--><!--keep-->\nb\n<!-- devkit:end workflow -->\n`;
  assert.throws(() => removeSection(urlSwallowing, 'workflow'), ManualEditError);
});

// ── review round 3 ───────────────────────────────────────────────────────────

// A config directory linked into a dotfiles checkout: ~/.codex → dotfiles/codex.
function linkedDir(d) {
  const real = path.join(d, 'dotfiles', 'codex');
  fs.mkdirSync(real, { recursive: true });
  fs.mkdirSync(path.join(d, 'home'));
  const dir = path.join(d, 'home', '.codex');
  fs.symlinkSync(real, dir);
  return { real, dir };
}

test('a file inside a symlinked directory gets the symlink prompt, on apply and on remove', async () => {
  const d = tmp();
  const { real, dir } = linkedDir(d);
  fs.writeFileSync(path.join(real, 'AGENTS.md'), 'shared\n');
  const file = path.join(dir, 'AGENTS.md');
  const asked = [];
  const no = await applySectionToFile(file, opts({ confirmSymlink: async (l, t) => { asked.push([l, t]); return false; } }));
  assert.equal(no.status, 'skipped-symlink');
  assert.equal(no.resolved, path.join(real, 'AGENTS.md'));
  assert.deepEqual(asked, [[file, path.join(real, 'AGENTS.md')]]);
  assert.equal(fs.readFileSync(path.join(real, 'AGENTS.md'), 'utf8'), 'shared\n');
  assert.equal((await applySectionToFile(file, opts({ confirmSymlink: async () => true }))).status, 'updated');
  const withSection = fs.readFileSync(path.join(real, 'AGENTS.md'), 'utf8');
  assert.equal((await removeSectionFromFile(file, opts())).status, 'skipped-symlink');
  assert.equal(fs.readFileSync(path.join(real, 'AGENTS.md'), 'utf8'), withSection);
  assert.equal((await removeSectionFromFile(file, opts({ confirmSymlink: async () => true }))).status, 'removed');
  assert.equal(fs.readFileSync(path.join(real, 'AGENTS.md'), 'utf8'), 'shared\n');
});

test('a missing file inside a symlinked directory is created only on a yes', async () => {
  const d = tmp();
  const { real, dir } = linkedDir(d);
  const file = path.join(dir, 'AGENTS.md');
  const no = await applySectionToFile(file, opts());
  assert.equal(no.status, 'skipped-symlink');
  assert.equal(no.resolved, path.join(real, 'AGENTS.md'));
  assert.equal(fs.existsSync(path.join(real, 'AGENTS.md')), false);
  assert.equal((await applySectionToFile(file, opts({ confirmSymlink: async () => true }))).status, 'created');
  assert.match(fs.readFileSync(path.join(real, 'AGENTS.md'), 'utf8'), /devkit:begin workflow/);
});

test('a symlink at or above HOME is a system alias, not asked about', async () => {
  const d = tmp();
  fs.mkdirSync(path.join(d, 'realhome', '.codex'), { recursive: true });
  fs.symlinkSync(path.join(d, 'realhome'), path.join(d, 'home'));
  fs.writeFileSync(path.join(d, 'realhome', '.codex', 'AGENTS.md'), 'x\n');
  const old = process.env.HOME;
  process.env.HOME = path.join(d, 'home');
  try {
    const r = await applySectionToFile(path.join(d, 'home', '.codex', 'AGENTS.md'), opts());
    assert.equal(r.status, 'updated');
  } finally {
    process.env.HOME = old;
  }
});

test('a replaced file keeps its group', async (t) => {
  const d = tmp();
  const file = path.join(d, 'AGENTS.md');
  fs.writeFileSync(file, 'x\n');
  const other = process.getgroups().find(g => g !== fs.statSync(d).gid && g !== process.getgid());
  if (other === undefined) return t.skip('no second group to test with');
  try { fs.chownSync(file, -1, other); } catch { return t.skip('cannot change the group'); }
  assert.equal((await applySectionToFile(file, opts())).status, 'updated');
  assert.equal(fs.statSync(file).gid, other);
});

test('a file whose group cannot be kept is refused', async (t) => {
  const d = tmp();
  const file = path.join(d, 'AGENTS.md');
  fs.writeFileSync(file, 'x\n');
  const other = process.getgroups().find(g => g !== fs.statSync(d).gid && g !== process.getgid());
  if (other === undefined) return t.skip('no second group to test with');
  try { fs.chownSync(file, -1, other); } catch { return t.skip('cannot change the group'); }
  const original = fs.fchownSync;
  fs.fchownSync = () => { const e = new Error('EPERM: operation not permitted'); e.code = 'EPERM'; throw e; };
  let r;
  try { r = await applySectionToFile(file, opts()); } finally { fs.fchownSync = original; }
  assert.equal(r.status, 'failed');
  assert.match(r.message, /group/);
  assert.equal(fs.readFileSync(file, 'utf8'), 'x\n');
  assert.equal(fs.statSync(file).gid, other);
  assert.deepEqual(fs.readdirSync(d), ['AGENTS.md']);
});

test('a file with an extended ACL is refused, to be edited by hand', { skip: process.platform !== 'darwin' && 'macOS chmod +a' }, async () => {
  const d = tmp();
  const file = path.join(d, 'AGENTS.md');
  fs.writeFileSync(file, 'x\n');
  const r0 = spawnSync('chmod', ['+a', `user:${os.userInfo().username} allow read`, file]);
  assert.equal(r0.status, 0, String(r0.stderr));
  const r = await applySectionToFile(file, opts());
  assert.equal(r.status, 'failed');
  assert.match(r.message, /ACL.*by hand/);
  assert.equal(r.manual, true);
  assert.equal(fs.readFileSync(file, 'utf8'), 'x\n');
});

test('a file without owner write permission is refused even when access says writable, as for root', async () => {
  const d = tmp();
  const file = path.join(d, 'AGENTS.md');
  const withSection = upsertSection('x\n', 'workflow', BODY, URL);
  fs.writeFileSync(file, withSection);
  fs.chmodSync(file, 0o444);
  const original = fs.accessSync;
  fs.accessSync = () => {};
  try {
    assert.equal((await applySectionToFile(file, opts({ body: 'new\n' }))).status, 'failed');
    assert.equal((await removeSectionFromFile(file, opts())).status, 'failed');
  } finally {
    fs.accessSync = original;
  }
  assert.equal(fs.readFileSync(file, 'utf8'), withSection);
});

// ── deferred edge cases (#46) ────────────────────────────────────────────────

// A fence line indented two or three spaces may open a top-level fence, so one left open is refused.
test('a fence opened on a bullet\'s line, with a fence line at two spaces inside, is refused rather than appended after', () => {
  assert.throws(() => upsertSection(['Steps:', '', '- ```sh', '  ~~~ not a fence here', '  ```', ''].join('\n'), 'workflow', BODY, URL), /fence/);
});

for (const [name, open, body, close] of [
  ['a two-digit ordered item', '10. ```sh', '    ~~~ not a fence here', '    ```'],
  ['a nested list', '- 1) ~~~', '     ``` not a fence here', '     ~~~'],
]) {
  test(`a fence opened on ${name}'s line closes at the item's indent, so the file is appended to and restored`, () => {
    const doc = ['Steps:', '', open, body, close, ''].join('\n');
    const once = upsertSection(doc, 'workflow', BODY, URL);
    assert.ok(once.startsWith(doc));
    assert.equal(once.match(/devkit:begin workflow/g).length, 1);
    assert.equal(upsertSection(once, 'workflow', BODY, URL), once);
    assert.equal(removeSection(once, 'workflow').text, doc);
  });
}

test('a line indented less than the list item ends its fence, so a column-0 marker after it is a marker', () => {
  for (const lead of ['- ```sh\n  code\n', '- ```sh\n\tcode\n']) {
    const doc = `${lead}<!-- devkit:begin workflow -->\nold\n<!-- devkit:end workflow -->\n`;
    assert.deepEqual(removeSection(doc, 'workflow'), { text: lead.replace(/\n$/, ''), removed: true });
  }
});

test('a bullet that only mentions a fence does not hide a section written after it', () => {
  const installed = '- ``` marks a code block\n- next\n\n' + upsertSection('', 'workflow', 'old\n', URL);
  assert.equal(removeSection(installed, 'workflow').removed, true);
  const updated = upsertSection(installed, 'workflow', BODY, URL);
  assert.equal(updated.match(/devkit:begin workflow/g).length, 1);
  assert.doesNotMatch(updated, /\nold\n/);
});

test('a list item\'s fence still counts backticks in its info string as inline code', () => {
  const doc = '- ```not a fence```\n<!-- devkit:begin workflow -->\nold\n<!-- devkit:end workflow -->\n';
  assert.deepEqual(removeSection(doc, 'workflow'), { text: '- ```not a fence```', removed: true });
});

test('a list item\'s fence left open at the end of the file is ended by the appended section', () => {
  const doc = '- ```sh\n  code\n';
  const once = upsertSection(doc, 'workflow', BODY, URL);
  assert.equal(upsertSection(once, 'workflow', BODY, URL), once);
  assert.equal(removeSection(once, 'workflow').text, doc);
});

const BOM = '\uFEFF';
const EXAMPLE = '<!-- devkit:begin workflow -->\nexample\n<!-- devkit:end workflow -->\n';

test('a BOM before the first marker is kept outside the section, on update and on remove', () => {
  const installed = BOM + upsertSection('', 'workflow', 'old\n', URL) + 'after\n';
  const updated = upsertSection(installed, 'workflow', BODY, URL);
  assert.ok(updated.startsWith(`${BOM}<!-- devkit:begin workflow ${URL} -->\n## devkit workflow\n`), JSON.stringify(updated.slice(0, 60)));
  assert.equal(updated.match(/devkit:begin workflow/g).length, 1);
  assert.equal(removeSection(updated, 'workflow').text, `${BOM}after\n`);
});

test('a BOM-only file gets the section right after the BOM, and removal gives the BOM back', () => {
  const once = upsertSection(BOM, 'workflow', BODY, URL);
  assert.ok(once.startsWith(`${BOM}<!-- devkit:begin workflow `), JSON.stringify(once.slice(0, 40)));
  assert.equal(upsertSection(once, 'workflow', BODY, URL), once);
  assert.equal(removeSection(once, 'workflow').text, BOM);
});

test('a BOM before a fence on the first line still opens the fence', () => {
  assert.throws(() => upsertSection(`${BOM}\`\`\`\ncode\n`, 'workflow', BODY, URL), /fence/);
  assert.throws(() => removeSection(`${BOM}\`\`\`\n${EXAMPLE}\`\`\`\n`, 'workflow'), /fence/);
});

test('a file saved with a BOM keeps its bytes through update and uninstall', async () => {
  const d = tmp();
  const file = path.join(d, 'AGENTS.md');
  const bom = Buffer.from([0xef, 0xbb, 0xbf]);
  fs.writeFileSync(file, Buffer.concat([bom, Buffer.from(upsertSection('', 'workflow', 'old\n', URL) + 'mine\n')]));
  assert.equal(inspectSection(file, 'workflow').status, 'present');
  assert.equal((await applySectionToFile(file, opts())).status, 'updated');
  const updated = fs.readFileSync(file);
  assert.ok(updated.subarray(0, 3).equals(bom), 'the BOM was lost');
  assert.equal(updated.toString('utf8').match(/devkit:begin workflow/g).length, 1);
  assert.equal((await removeSectionFromFile(file, opts())).status, 'removed');
  assert.ok(fs.readFileSync(file).equals(Buffer.concat([bom, Buffer.from('mine\n')])));
});

for (const before of ['hello\r', 'x\r\r', 'a\r\nhello\r', 'mac\rclassic\r']) {
  test(`a file ending in a lone CR is restored byte for byte (${JSON.stringify(before)})`, () => {
    const once = upsertSection(before, 'workflow', BODY, URL);
    assert.ok(once.startsWith(before));
    assert.equal(upsertSection(once, 'workflow', BODY, URL), once);
    assert.equal(removeSection(once, 'workflow').text, before);
  });
}

test('a hard-linked file is refused, to be edited by hand, and the link is kept', async () => {
  const d = tmp();
  const file = path.join(d, 'AGENTS.md');
  const other = path.join(d, 'other-name.md');
  fs.writeFileSync(file, 'x\n');
  fs.linkSync(file, other);
  const r = await applySectionToFile(file, opts());
  assert.equal(r.status, 'failed');
  assert.equal(r.manual, true);
  assert.match(r.message, /hard link.*by hand/);
  assert.equal(fs.statSync(file).ino, fs.statSync(other).ino, 'the hard link was broken');
  assert.equal(fs.readFileSync(file, 'utf8'), 'x\n');
  assert.deepEqual(fs.readdirSync(d).sort(), ['AGENTS.md', 'other-name.md']);
});

test('a hard-linked file already current is unchanged, and removal is refused the same way', async () => {
  const d = tmp();
  const file = path.join(d, 'AGENTS.md');
  const other = path.join(d, 'other-name.md');
  const current = upsertSection('x\n', 'workflow', BODY, URL);
  fs.writeFileSync(file, current);
  fs.linkSync(file, other);
  assert.equal((await applySectionToFile(file, opts())).status, 'unchanged');
  const r = await removeSectionFromFile(file, opts());
  assert.equal(r.status, 'failed');
  assert.equal(r.manual, true);
  assert.equal(fs.statSync(file).ino, fs.statSync(other).ino);
  assert.equal(fs.readFileSync(other, 'utf8'), current);
});

test('five spaces after a list marker make indented code, not a fence', () => {
  const doc = '-     ```\n<!-- devkit:begin workflow -->\nold\n<!-- devkit:end workflow -->\n';
  assert.deepEqual(removeSection(doc, 'workflow'), { text: '-     ```', removed: true });
});

// ── PR review round 1 ────────────────────────────────────────────────────────

for (const divider of ['-    '.repeat(40), '*   '.repeat(40), '- 1. '.repeat(40), '-     - ```']) {
  test(`a spaced divider scans in linear time (${JSON.stringify(divider.slice(0, 12))}…)`, () => {
    const doc = `x\n${divider}\n<!-- devkit:begin workflow -->\nold\n<!-- devkit:end workflow -->\n`;
    const t0 = process.hrtime.bigint();
    const r = removeSection(doc, 'workflow');
    const ms = Number(process.hrtime.bigint() - t0) / 1e6;
    assert.ok(ms < 100, `took ${ms} ms`);
    assert.equal(r.removed, true);
  });
}

test('an example after an ordered item that may or may not open a fence is refused', () => {
  const example = '   ```\n<!-- devkit:begin workflow -->\nexample\n<!-- devkit:end workflow -->\n   ```\n';
  for (const lead of ['Some prose\n', ' Some prose\n', 'Prose\n2. more prose\n']) {
    const doc = `${lead}${lead.includes('2.') ? '3' : '2'}. ~~~\n${example}`;
    assert.throws(() => removeSection(doc, 'workflow'), ManualEditError, JSON.stringify(lead));
    assert.throws(() => upsertSection(doc, 'workflow', BODY, URL), ManualEditError, JSON.stringify(lead));
  }
});

test('a file ending in a fence line indented three spaces, which may still be open, is refused', () => {
  for (const lead of ['1. first\n2. ```sh\n', '1. first\n   more\n2. ```sh\n', '1. first\n\n2. ```sh\n', 'Prose\n1. ```sh\n', 'Prose\n- ```sh\n', 'Prose\n\n2. ```sh\n']) {
    const doc = `${lead}   ~~~ not a fence here\n   \`\`\`\n`;
    assert.throws(() => upsertSection(doc, 'workflow', BODY, URL), /fence/, JSON.stringify(lead));
  }
});

test('a tab-indented closing fence closes a list item\'s fence', () => {
  const doc = '- ```sh\n\techo hi\n\t```\n  ```\n  ~~~ not a fence here\n  ```\n';
  const once = upsertSection(doc, 'workflow', BODY, URL);
  assert.equal(removeSection(once, 'workflow').text, doc);
});

test('a tab-indented fence line does not close a top-level fence', () => {
  assert.throws(() => upsertSection('```\n\t```\n', 'workflow', BODY, URL), /fence/);
  assert.throws(() => removeSection(`\`\`\`\n\t\`\`\`\n${EXAMPLE}\`\`\`\n`, 'workflow'), /fence/);
});

for (const [name, before] of [
  ['an end marker', `x\n<!-- devkit:begin other -->\nb\n<!-- devkit:end other -->\r`],
  ['a closing fence', '```\ncode\n```\r'],
  ['an LF file', 'a\nhello\r'],
]) {
  test(`after ${name} and a lone CR, the file still parses once the section is appended`, () => {
    const once = upsertSection(before, 'workflow', BODY, URL);
    assert.ok(once.startsWith(before));
    assert.equal(upsertSection(once, 'workflow', BODY, URL), once);
    assert.equal(removeSection(once, 'workflow').text, before);
  });
}

test('updating a section whose end marker carries the user\'s lone CR keeps that CR', () => {
  const before = `x\n<!-- devkit:begin other -->\nb\n<!-- devkit:end other -->\r`;
  const once = upsertSection(before, 'workflow', BODY, URL);
  const otherUpdated = upsertSection(once, 'other', 'c\n', null);
  assert.match(otherUpdated, /<!-- devkit:end other -->\r\r\n<!-- devkit:begin workflow /);
});

test('a lone CR before the section survives install and uninstall on disk', async () => {
  const d = tmp();
  const file = path.join(d, 'AGENTS.md');
  fs.writeFileSync(file, 'a\nhello\r');
  assert.equal((await applySectionToFile(file, opts())).status, 'updated');
  assert.equal((await removeSectionFromFile(file, opts())).status, 'removed');
  assert.equal(fs.readFileSync(file, 'utf8'), 'a\nhello\r');
});

test('a hard-linked file refused on remove says to delete the marked lines, not to paste the block', async () => {
  const d = tmp();
  const file = path.join(d, 'AGENTS.md');
  fs.writeFileSync(file, upsertSection('x\n', 'workflow', BODY, URL));
  fs.linkSync(file, path.join(d, 'twin.md'));
  const removed = await removeSectionFromFile(file, opts());
  assert.equal(removed.manual, true);
  assert.match(removed.message, /delet.*devkit:begin workflow.*devkit:end workflow/);
  assert.doesNotMatch(removed.message, /past/);
  const applied = await applySectionToFile(file, opts({ body: 'new\n' }));
  assert.match(applied.message, /pasting in the devkit block/);
});

test('an approved path refuses a write once the link is gone or points elsewhere', async () => {
  const d = tmp();
  const real = path.join(d, 'dotfiles', 'AGENTS.md');
  fs.mkdirSync(path.dirname(real));
  fs.writeFileSync(real, 'shared\n');
  const link = path.join(d, 'AGENTS.md');
  fs.writeFileSync(link, 'a regular file now\n');
  const yes = async () => true;
  const replaced = await applySectionToFile(link, opts({ confirmSymlink: yes, approvedPath: real }));
  assert.equal(replaced.status, 'skipped-symlink');
  assert.equal(replaced.retargeted, true);
  assert.equal(replaced.resolved, link);
  assert.equal(fs.readFileSync(link, 'utf8'), 'a regular file now\n');
  fs.rmSync(link);
  const gone = await applySectionToFile(link, opts({ confirmSymlink: yes, approvedPath: real }));
  assert.equal(gone.status, 'skipped-symlink');
  assert.equal(gone.retargeted, true);
  assert.equal(fs.existsSync(link), false);
  fs.symlinkSync(real, link);
  assert.equal((await applySectionToFile(link, opts({ confirmSymlink: yes, approvedPath: real }))).status, 'updated');
  fs.writeFileSync(path.join(d, 'regular.md'), upsertSection('y\n', 'workflow', BODY, URL));
  const removeRegular = await removeSectionFromFile(path.join(d, 'regular.md'), opts({ confirmSymlink: yes, approvedPath: real }));
  assert.equal(removeRegular.status, 'skipped-symlink');
  assert.equal(removeRegular.retargeted, true);
});

test('a missing file under a linked directory is created at the approved path; a link moved meanwhile is refused', async () => {
  const d = tmp();
  const { real, dir } = linkedDir(d);
  const elsewhere = path.join(d, 'elsewhere');
  fs.mkdirSync(elsewhere);
  const file = path.join(dir, 'sub', 'AGENTS.md');
  const moveLink = async () => { fs.rmSync(dir); fs.symlinkSync(elsewhere, dir); return true; };
  const r = await applySectionToFile(file, opts({ confirmSymlink: moveLink }));
  assert.equal(r.status, 'skipped-symlink');
  assert.equal(r.retargeted, true);
  assert.equal(fs.existsSync(path.join(real, 'sub')), false);
  assert.equal(fs.existsSync(path.join(elsewhere, 'sub')), false);
  const ok = await applySectionToFile(file, opts({ confirmSymlink: async () => true, approvedPath: path.join(elsewhere, 'sub', 'AGENTS.md') }));
  assert.equal(ok.status, 'created');
  assert.match(fs.readFileSync(path.join(elsewhere, 'sub', 'AGENTS.md'), 'utf8'), /devkit:begin workflow/);
});

test('an existing file behind a link moved during the prompt is refused, on apply and on remove', async () => {
  const d = tmp();
  const a = path.join(d, 'a.md');
  const b = path.join(d, 'b.md');
  const withSection = upsertSection('x\n', 'workflow', 'old\n', URL);
  fs.writeFileSync(a, withSection);
  fs.writeFileSync(b, withSection);
  const link = path.join(d, 'AGENTS.md');
  fs.symlinkSync(a, link);
  const move = async () => { fs.rmSync(link); fs.symlinkSync(b, link); return true; };
  const applied = await applySectionToFile(link, opts({ confirmSymlink: move }));
  assert.equal(applied.status, 'skipped-symlink');
  assert.equal(applied.retargeted, true);
  fs.rmSync(link); fs.symlinkSync(a, link);
  const removed = await removeSectionFromFile(link, opts({ confirmSymlink: move }));
  assert.equal(removed.status, 'skipped-symlink');
  assert.equal(removed.retargeted, true);
  assert.equal(fs.readFileSync(a, 'utf8'), withSection);
  assert.equal(fs.readFileSync(b, 'utf8'), withSection);
});

test('a link that cannot be looked up after the prompt fails with the lookup error, on apply and on remove', async () => {
  const d = tmp();
  const a = path.join(d, 'a.md');
  const withSection = upsertSection('x\n', 'workflow', 'old\n', URL);
  fs.writeFileSync(a, withSection);
  const link = path.join(d, 'AGENTS.md');
  fs.symlinkSync(a, link);
  // A link to itself: every lookup through it fails with ELOOP.
  const loop = async () => { fs.rmSync(link); fs.symlinkSync('AGENTS.md', link); return true; };
  const applied = await applySectionToFile(link, opts({ confirmSymlink: loop }));
  assert.equal(applied.status, 'failed');
  assert.equal(applied.retargeted, undefined);
  assert.match(applied.message, /ELOOP|too many/i);
  fs.rmSync(link); fs.symlinkSync(a, link);
  const removed = await removeSectionFromFile(link, opts({ confirmSymlink: loop }));
  assert.equal(removed.status, 'failed');
  assert.equal(removed.retargeted, undefined);
  assert.match(removed.message, /ELOOP|too many/i);
  assert.equal(fs.readFileSync(a, 'utf8'), withSection);
});

// ── PR review round 2 ────────────────────────────────────────────────────────
// Each document below was checked against the CommonMark reference parser: the markers sit
// inside a code block, so they are an example. devkit never takes them for the section: the
// file is refused, on apply and on remove, and left as it is.

function keepsExample(doc, name) {
  assert.throws(() => removeSection(doc, 'workflow'), ManualEditError, name);
  assert.throws(() => upsertSection(doc, 'workflow', BODY, URL), ManualEditError, name);
}

test('a list item ends at its own content column, so a number after dedented prose opens no fence', () => {
  for (const [name, doc] of [
    ['10. item', `10. item\n\n   Some prose\n2. ~~~\n   \`\`\`markdown\n${EXAMPLE}   \`\`\`\n`],
    ['10. first', `10. first\n\n   prose\n2. ~~~\n   \`\`\`\n${EXAMPLE}   \`\`\`\n`],
    ['   1. item', `   1. item\n\n   prose\n2. ~~~\n   \`\`\`\n${EXAMPLE}   \`\`\`\n`],
  ]) keepsExample(doc, name);
});

test('an empty ordered item cannot interrupt a paragraph', () => {
  for (const empty of ['1.', '1.  ', '1.\t']) {
    keepsExample(`See section\n${empty}\n2. ~~~\n   \`\`\`markdown\n${EXAMPLE}   \`\`\`\n`, JSON.stringify(empty));
  }
  keepsExample(`1.\nfoo\n2. ~~~\n   \`\`\`\n${EXAMPLE}   \`\`\`\n`, 'text after an empty item');
});

test('a lazy continuation line keeps a list item open', () => {
  keepsExample(`1. item\nlazy\n2. ~~~\n   \`\`\`\n\`\`\`\n${EXAMPLE}\`\`\`\n`, 'lazy');
  keepsExample(`10. first\n   more\n2. ~~~\n   \`\`\`\n\`\`\`\n${EXAMPLE}\`\`\`\n`, 'two-digit');
});

test('a fence line indented three spaces after a list item may still be open at the end, so nothing is appended', () => {
  for (const lead of ['- a bullet\n', '> quoted\n', '1. a\n> quoted\n', '1. a\nlazy\n', '- a\n\n  para\n', '10. first\n   more\n']) {
    const doc = `${lead}2. \`\`\`sh\n   ~~~ not a fence here\n   \`\`\`\n`;
    assert.throws(() => upsertSection(doc, 'workflow', BODY, URL), /fence/, JSON.stringify(lead));
  }
});

test('a line holding only a nonbreaking space is text, so it ends a list item\'s fence', () => {
  keepsExample(`- \`\`\`\n\u00a0\n  ~~~\n${EXAMPLE}  ~~~\n`, 'nbsp');
});

test('a long run of carriage returns scans in linear time', () => {
  const doc = `a${'\r'.repeat(60000)}x\n`;
  const t0 = process.hrtime.bigint();
  const once = upsertSection(doc, 'workflow', BODY, URL);
  removeSection(once, 'workflow');
  const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  assert.ok(ms < 300, `took ${ms} ms`);
});

test('an HTML comment block holds its lines as text until the line holding -->', () => {
  for (const [name, lead] of [
    ['a comment holding a bullet', '<!--\n- note\n-->\n'],
    ['after a paragraph', 'Text\n<!--\n- note\n-->\n'],
    ['closed after text', '<!-- start\n- note -->\n'],
  ]) keepsExample(`${lead}  ~~~\n${EXAMPLE}  ~~~\n`, name);
  // A fence line inside the comment opens nothing for CommonMark, but would for a reader that took
  // the comment as closed, so the markers after it are in doubt.
  const doc = `<!--\n~~~\n-->\n${EXAMPLE}`;
  assert.throws(() => removeSection(doc, 'workflow'), ManualEditError);
});

test('a line of many quote and list markers scans in linear time', () => {
  const t0 = process.hrtime.bigint();
  for (const unit of ['> ', '- ', '1. ', '- * ']) {
    for (const lead of ['', 'para\n', '> q\n', '- a\n']) {
      const doc = `${lead}${unit.repeat(20000)}x\n`;
      removeSection(upsertSection(doc, 'workflow', BODY, URL), 'workflow');
    }
  }
  const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  assert.ok(ms < 1500, `took ${ms} ms`);
  // Nested items on one line are pushed one at a time, not spread into a call.
  const deep = `${'- '.repeat(150000)}x\n`;
  assert.equal(removeSection(upsertSection(deep, 'workflow', BODY, URL), 'workflow').text, deep);
});

test('a fence inside a list item ends with the item, so a column-0 fence after it opens a new one', () => {
  keepsExample(`- 1. ~~~\n   \`\`\`\n\`\`\`\n${EXAMPLE}\`\`\`\n`, 'nested item');
  keepsExample(`1.\t~~~\n    \`\`\`\n\`\`\`\n${EXAMPLE}\`\`\`\n`, 'a tab after the marker');
  keepsExample(`1.\n\n   \`\`\`\n${EXAMPLE}   \`\`\`\n`, 'an empty item then a blank line ends the item');
  keepsExample(`> \`\`\`\n\u00a0\n-\n  \`\`\`\n${EXAMPLE}  \`\`\`\n`, 'a quoted fence is no paragraph');
});

test('a block opened inside a list item or quote is no paragraph, so the line after it starts one', () => {
  const tail = `2. ~~~\n   \`\`\`\n${EXAMPLE}   \`\`\`\n`;
  for (const lead of [
    '- # h\nlazy\n',
    '- <!-- c -->\nlazy\n',
    '- ***\nlazy\n',
    '10. a\n\n    # h\nlazy\n',
    '> 1.\npara\n',
    '> ```\n> q\npara\n',
    '> - a\n> 2. ~~~\npara\n',
  ]) keepsExample(lead + tail, JSON.stringify(lead));
  keepsExample(`- > \`\`\`\n   > q\npara\n  ~~~\n${tail}  ~~~\n`, 'a quoted fence in a list item');
  keepsExample(`> 2. ~~~\n> q\n\u00a0\n2. ~~~\n   \`\`\`\n\`\`\`\n${EXAMPLE}\`\`\`\n`, 'a fence in a quoted item ends with the item');
});

// ── fail-closed (#53) ────────────────────────────────────────────────────────
// devkit edits a file only when its section is beyond doubt; otherwise ManualEditError, and the
// file is left as it was.

function refuses(doc, name, re) {
  assert.throws(() => upsertSection(doc, 'workflow', BODY, URL), e => e instanceof ManualEditError && (!re || re.test(e.message)), name);
  assert.throws(() => removeSection(doc, 'workflow'), e => e instanceof ManualEditError, name);
}

test('every corner case from #53 is refused rather than parsed', () => {
  // Other HTML blocks: a comment opened inside a <div> block.
  refuses(`<div>\n<!--\n</div>\n\n~~~\n-->\n${EXAMPLE}~~~\n`, 'html block');
  // A quote prefix inside a quoted fence: the example is quoted, so never a marker.
  refuses(`> ~~~\n> > ~~~\n> <!-- devkit:begin workflow -->\n> x\n> <!-- devkit:end workflow -->\n> ~~~\n`, 'quoted fence');
  // A setext heading after a reference definition.
  refuses(`[link]: /url\n---\n-\n  ~~~\n${EXAMPLE}  ~~~\n`, 'setext after a reference definition');
  // A closing fence in a quoted list item.
  refuses(`> 10. \`\`\`\`\n>     \`\`\`\`\n\`\`\`\`\n${EXAMPLE}\`\`\`\`\n`, 'quoted list item');
});

test('a marker example inside a fence, with no real section, is refused rather than appended after', () => {
  for (const doc of [`# Docs\n\n\`\`\`md\n${EXAMPLE}\`\`\`\n`, `~~~\n${EXAMPLE}~~~\n`, `1. Like this:\n\n    \`\`\`md\n    <!-- devkit:begin workflow -->\n    \`\`\`\n`]) {
    refuses(doc, JSON.stringify(doc.slice(0, 12)));
  }
});

test('a file that ends inside an open fence or HTML block is not appended to', () => {
  for (const [doc, re] of [
    ['intro\n```\ncode\n', /fence/],
    ['  ~~~\ncode\n', /fence/],
    ['<details>\n<summary>More</summary>\n', /HTML block/],
    ['<pre>\n\nkept as it is\n', /HTML block/],
    ['<!--\nnote\n', /unclosed HTML comment/],
  ]) {
    assert.throws(() => upsertSection(doc, 'workflow', BODY, URL), e => e instanceof ManualEditError && re.test(e.message), JSON.stringify(doc));
  }
});

test('a closed HTML block is no longer appended after: raw HTML puts the rest of the file in doubt', () => {
  for (const doc of ['<details>\n<summary>More</summary>\n\n</details>\n\n', '<pre>\n\n</pre>\n']) {
    assert.throws(() => upsertSection(doc, 'workflow', BODY, URL), ManualEditError, JSON.stringify(doc));
  }
});

test('a fence closed before the end is appended after as before', () => {
  for (const doc of ['```\ncode\n```\n', '- Step:\n  ```sh\n  run\n  ```\n', '1. Step:\n\n    ```sh\n    run\n    ```\n']) {
    const once = upsertSection(doc, 'workflow', BODY, URL);
    assert.ok(once.startsWith(doc), JSON.stringify(doc));
    assert.equal(upsertSection(once, 'workflow', BODY, URL), once);
    assert.equal(removeSection(once, 'workflow').text, doc);
  }
});

test('a clean marker that might sit in a code block is refused, even where a crude reading would close it', () => {
  // Indented code holding a fence line, then a real fence around the example.
  refuses(`    \`\`\`\n\`\`\`\n${EXAMPLE}\`\`\`\n`, 'indented code');
  // A list item's fence ended by a dedented line; the next fence is a new one.
  refuses(`- a\n  \`\`\`\nfoo\n  \`\`\`\n${EXAMPLE}  \`\`\`\n`, 'dedented fence');
  // A <pre> block runs across blank lines.
  refuses(`<pre>\n\n${EXAMPLE}</pre>\n`, 'pre');
  // A comment opened on its own line holds the markers.
  refuses(`<!--\n${EXAMPLE}-->\n`, 'comment');
});

test('any other mention of the id\'s markers is refused: indented, quoted, in a list, or with other text', () => {
  const real = upsertSection('', 'workflow', 'old\n', URL);
  for (const mention of ['    <!-- devkit:begin workflow -->', '> <!-- devkit:end workflow -->', '- <!-- devkit:begin workflow -->', 'see <!-- DEVKIT:BEGIN workflow --> above', 'notes\n<!-- devkit:end workflow --> KEEP ME']) {
    refuses(`${mention}\n\n${real}`, mention, /line \d+/);
    refuses(`${real}\n${mention}\n`, mention, /line \d+/);
  }
  // Another id, or one that only starts the same, is no mention of this one.
  const other = `- <!-- devkit:begin personal -->\n<!-- devkit:begin workflow-extra -->\nx\n<!-- devkit:end workflow-extra -->\n\n${real}`;
  assert.equal(removeSection(other, 'workflow').removed, true);
});

test('devkit\'s own sections, from this repo, sit side by side in one file and update in place', () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const personal = fs.readFileSync(path.join(root, 'claude', 'CLAUDE.md'), 'utf8');
  const workflow = fs.readFileSync(path.join(root, 'claude', 'devkit-workflow.md'), 'utf8');
  for (const [first, second] of [[['personal', personal], ['workflow', workflow]], [['workflow', workflow], ['personal', personal]]]) {
    for (const mine of ['# Mine\n', '# Mine\r\n', `${BOM}# Mine\n`]) {
      const one = upsertSection(mine, first[0], first[1], URL);
      const two = upsertSection(one, second[0], second[1], URL);
      assert.ok(two.startsWith(one));
      assert.equal(upsertSection(two, first[0], first[1], URL), two);
      assert.equal(upsertSection(two, second[0], second[1], URL), two);
      const changed = upsertSection(two, first[0], 'changed\n', URL);
      assert.equal(upsertSection(changed, first[0], first[1], URL), two);
      assert.equal(removeSection(removeSection(two, second[0]).text, first[0]).text, mine);
    }
  }
});

test('a doubt after the section does not stop its update or removal, but stops an append', () => {
  const installed = `${upsertSection('mine\n', 'workflow', 'old\n', URL)}<div>\n\`\`\`\nstill open\n`;
  const updated = upsertSection(installed, 'workflow', BODY, URL);
  assert.ok(updated.endsWith('<!-- devkit:end workflow -->\n<div>\n```\nstill open\n'));
  assert.equal(removeSection(updated, 'workflow').text, 'mine\n<div>\n```\nstill open\n');
  assert.throws(() => upsertSection('mine\n<div>\n```\nstill open\n', 'workflow', BODY, URL), ManualEditError);
});

test('uninstall after a lone CR, with text written after the section, gives back the user\'s bytes', () => {
  const installed = `${upsertSection('foo\r', 'workflow', BODY, URL)}more`;
  assert.equal(removeSection(installed, 'workflow').text, 'foo\rmore');
});

test('a section an older devkit appended after an unclosed comment names the comment', () => {
  const appended = `a\n<!-- devkit:begin workflow\nb\n${upsertSection('', 'workflow', BODY, URL)}`;
  for (const run of [() => removeSection(appended, 'workflow'), () => upsertSection(appended, 'workflow', BODY, URL)]) {
    assert.throws(run, e => e instanceof ManualEditError && /unclosed HTML comment/.test(e.message) && /line 2/.test(e.message) && !/has no/.test(e.message));
  }
});

test('a refused file is left byte-identical, and the result says what to do by hand', async () => {
  const d = tmp();
  const file = path.join(d, 'AGENTS.md');
  const doc = `notes\n\n\`\`\`md\n${EXAMPLE}\`\`\`\n`;
  fs.writeFileSync(file, doc);
  const applied = await applySectionToFile(file, opts());
  assert.equal(applied.status, 'failed');
  assert.equal(applied.manual, true);
  assert.match(applied.message, /fence.*line 3.*pasting in the devkit block/s);
  const removed = await removeSectionFromFile(file, opts());
  assert.equal(removed.status, 'failed');
  assert.equal(removed.manual, true);
  // The pair may be an example: deleting it is no instruction to give.
  assert.match(removed.message, /devkit:begin workflow.*leave any example/s);
  assert.doesNotMatch(removed.message, /deleting the lines from/);
  const inspected = inspectSection(file, 'workflow');
  assert.equal(inspected.status, 'failed');
  assert.equal(inspected.manual, true);
  assert.equal(fs.readFileSync(file, 'utf8'), doc);
  assert.deepEqual(fs.readdirSync(d), ['AGENTS.md']);
});

// ── PR #59 review round 1 ────────────────────────────────────────────────────
// The scan is never more certain than CommonMark.

test('an HTML comment or PI that closes on its own opening line holds nothing after it', () => {
  for (const [open, close] of [['<!-->', '-->'], ['<!--->', '-->'], ['<?>', '?>']]) {
    for (const fence of ['```', '~~~']) {
      keepsExample(`${open}\n${fence}\n${close}\n${EXAMPLE}${fence}\n`, `${open} ${fence}`);
      assert.throws(() => upsertSection(`${open}\n${fence}\n${close}\n`, 'workflow', BODY, URL), ManualEditError, `${open} ${fence} append`);
    }
  }
});

test('a block opened on a first line behind a BOM may be paragraph text, so it is only maybe open', () => {
  keepsExample(`${BOM}\`\`\`\n\`\`\`\n${EXAMPLE}\`\`\`\n`, 'BOM fence');
  keepsExample(`${BOM}<!--\n\`\`\`\n-->\n${EXAMPLE}\`\`\`\n`, 'BOM comment');
  assert.throws(() => upsertSection(`${BOM}\`\`\`\n\`\`\`\n`, 'workflow', BODY, URL), ManualEditError);
});

test('a fence line read as text inside an HTML comment or block puts the rest of the file in doubt', () => {
  const real = upsertSection('', 'workflow', 'old\n', URL);
  for (const holder of ['<!--\n```\n-->\n', '<!--\n  ~~~\n-->\n', '<pre>\n~~~\n</pre>\n', '<?\n```\n?>\n', '<![CDATA[\n```\n]]>\n']) {
    keepsExample(`${holder}${EXAMPLE}`, holder);
    assert.throws(() => upsertSection(`${holder}${real}`, 'workflow', BODY, URL), ManualEditError, holder);
    assert.throws(() => upsertSection(holder, 'workflow', BODY, URL), ManualEditError, holder);
  }
  // A comment with no fence line in it is still read through.
  const doc = '<!--\nnote\n-->\n';
  const once = upsertSection(doc, 'workflow', BODY, URL);
  assert.equal(removeSection(once, 'workflow').text, doc);
});

test('a marker inside a code block is named, even when it also breaks the pairing', () => {
  const real = upsertSection('', 'workflow', 'old\n', URL);
  for (const doc of [`${real}\n\`\`\`\n<!-- devkit:begin workflow -->\n\`\`\`\n`, `\`\`\`\n<!-- devkit:end workflow -->\n\`\`\`\n`]) {
    assert.throws(() => removeSection(doc, 'workflow'), e => e instanceof ManualEditError && /line \d+ .*code fence/.test(e.message) && !/duplicate|has no/.test(e.message));
  }
});

test('a block whose own text mentions its markers is a source error, not a manual edit', async () => {
  const bad = 'see devkit:end workflow below\n';
  assert.throws(() => upsertSection('', 'workflow', bad, URL), e => e instanceof MarkerError && !(e instanceof ManualEditError));
  const d = tmp();
  const file = path.join(d, 'AGENTS.md');
  for (const doc of ['mine\n', `\`\`\`\n${EXAMPLE}\`\`\`\n`]) {
    fs.writeFileSync(file, doc);
    const r = await applySectionToFile(file, opts({ body: bad }));
    assert.equal(r.status, 'failed');
    assert.equal(r.manual, undefined, r.message);
    assert.match(r.message, /devkit workflow section's own text/);
    assert.equal(fs.readFileSync(file, 'utf8'), doc);
  }
});

test('a file that turns doubtful while the user is asked stays a manual edit, with the instructions', async () => {
  const d = tmp();
  const real = path.join(d, 'real.md');
  const link = path.join(d, 'AGENTS.md');
  fs.writeFileSync(real, 'shared\n');
  fs.symlinkSync(real, link);
  const doubtful = `shared\n\`\`\`\n${EXAMPLE}\`\`\`\n`;
  const applied = await applySectionToFile(link, opts({ confirmSymlink: async () => { fs.writeFileSync(real, doubtful); return true; } }));
  assert.equal(applied.status, 'failed');
  assert.equal(applied.manual, true);
  assert.match(applied.message, /changed.*code fence.*pasting in the devkit block/s);
  assert.equal(fs.readFileSync(real, 'utf8'), doubtful);
  const installed = upsertSection('shared\n', 'workflow', BODY, URL);
  fs.writeFileSync(real, installed);
  const removed = await removeSectionFromFile(link, opts({ confirmSymlink: async () => { fs.appendFileSync(real, `\`\`\`\n${EXAMPLE}\`\`\`\n`); return true; } }));
  assert.equal(removed.status, 'failed');
  assert.equal(removed.manual, true);
  assert.match(removed.message, /changed.*leave any example/s);
  assert.equal(fs.readFileSync(real, 'utf8'), `${installed}\`\`\`\n${EXAMPLE}\`\`\`\n`);
});

test('previewSections reads through a symlink, and names the first section in doubt while skipping a broken source', () => {
  const d = tmp();
  const real = path.join(d, 'real.md');
  const link = path.join(d, 'AGENTS.md');
  const doubtful = '# Mine\n\n    <!-- devkit:begin workflow -->\n';
  fs.writeFileSync(real, doubtful);
  fs.symlinkSync(real, link);
  const sections = [
    { id: 'personal', body: 'mine\n', url: URL },
    { id: 'other', body: 'see devkit:end other below\n', url: URL },
    { id: 'workflow', body: BODY, url: URL },
  ];
  const result = previewSections(link, sections);
  assert.equal(result.id, 'workflow');
  assert.equal(result.manual, true);
  assert.match(result.message, new RegExp(`^${real.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}: line 3 mentions`));
  assert.equal(fs.readFileSync(real, 'utf8'), doubtful);
  assert.equal(previewSections(link, sections.slice(0, 2)), null, 'a broken source alone blocked the file');
});

// ── PR #59 review round 2 ────────────────────────────────────────────────────

test('U+2028 and U+2029 are not line endings: a fence whose info string holds one still opens', () => {
  for (const sep of ['\u2028', '\u2029']) {
    for (const fence of ['```', '~~~']) {
      const label = `${fence} ${sep.codePointAt(0).toString(16)}`;
      keepsExample(`${fence}md${sep}\n${EXAMPLE}${fence}\n`, label);
      assert.throws(() => upsertSection(`${fence}md${sep}\ncode\n`, 'workflow', BODY, URL), ManualEditError, label);
      keepsExample(`<!--\n${fence}${sep}\n-->\n${EXAMPLE}`, `comment ${label}`);
    }
  }
});

test('a declaration, lowercase or uppercase, is raw HTML: every marker after it is in doubt', () => {
  for (const decl of ['<!doctype html', '<!doctype html>x', '<!x']) {
    keepsExample(`${decl}\n<!--\nplain >\n${EXAMPLE}`, decl);
  }
  // Uppercase is raw HTML too, so the rest of the file is in doubt.
  keepsExample(`<!DOCTYPE html\n<!--\nplain >\n${EXAMPLE}`, '<!DOCTYPE');
});

test('a textarea is raw HTML: every marker after it is in doubt, closed or not', () => {
  keepsExample(`<textarea>\n\n<!--\n</textarea>\n\n${EXAMPLE}`, 'blank inside');
  keepsExample(`<textarea>\nx</textarea>\n${EXAMPLE}`, 'no blank after');
  // Closed, then a blank line: still raw HTML, so the rest of the file is in doubt.
  keepsExample(`<textarea>\nx</textarea>\n\n${EXAMPLE}`, 'blank after');
});

test('a refusal names the section whose markers need repair, not the one being written', async () => {
  const d = tmp();
  const file = path.join(d, 'AGENTS.md');
  const text = '# Mine\n\n<!-- devkit:begin personal -->\n';
  fs.writeFileSync(file, text);
  const sections = [{ id: 'workflow', body: BODY, url: URL }, { id: 'personal', body: 'mine\n', url: URL }];
  const preview = previewSections(file, sections);
  assert.equal(preview.id, 'personal');
  assert.match(preview.message, /devkit:begin personal/);
  assert.doesNotMatch(preview.message, /devkit:begin workflow/);
  const r = await applySectionToFile(file, opts());
  assert.equal(r.status, 'failed');
  assert.equal(r.id, 'personal');
  assert.match(r.message, /devkit:begin personal/);
  assert.doesNotMatch(r.message, /pasting in the devkit block|devkit:begin workflow/);
  assert.equal(fs.readFileSync(file, 'utf8'), text);
});

test('previewSections reports line numbers of the file on disk, not of a file with earlier sections applied', () => {
  const d = tmp();
  const file = path.join(d, 'AGENTS.md');
  const personal = upsertSection('', 'personal', 'short\n', URL);
  fs.writeFileSync(file, `${personal}\n    <!-- devkit:begin workflow -->\n`);
  const lineOf = fs.readFileSync(file, 'utf8').split('\n').findIndex(l => l.includes('    <!-- devkit:begin workflow')) + 1;
  const long = Array.from({ length: 40 }, (_, i) => `line ${i}`).join('\n');
  const r = previewSections(file, [{ id: 'personal', body: long, url: URL }, { id: 'workflow', body: BODY, url: URL }]);
  assert.equal(r.id, 'workflow');
  assert.match(r.message, new RegExp(`line ${lineOf} mentions`));
});

test('a section source that names its own markers is reported even when the symlink write is declined', async () => {
  const d = tmp();
  const { dir } = linkedDir(d);
  const r = await applySectionToFile(path.join(dir, 'AGENTS.md'),
    opts({ body: 'See devkit:end workflow below\n', roots: [d], confirmSymlink: async () => false }));
  assert.equal(r.status, 'failed');
  assert.equal(r.manual, undefined);
  assert.match(r.message, /devkit workflow section's own text/);
});

test('every section going into a file is checked again on the bytes read after the symlink prompt', async () => {
  const d = tmp();
  const real = path.join(d, 'real.md');
  const link = path.join(d, 'AGENTS.md');
  fs.writeFileSync(real, '# Mine\n');
  fs.symlinkSync(real, link);
  const edited = '# Mine\n\n    <!-- devkit:begin personal -->\n';
  const alongside = [{ id: 'workflow', body: BODY, url: URL }, { id: 'personal', body: 'mine\n', url: URL }];
  const r = await applySectionToFile(link, opts({ alongside, confirmSymlink: async () => { fs.writeFileSync(real, edited); return true; } }));
  assert.equal(r.status, 'failed');
  assert.equal(r.manual, true);
  assert.equal(r.id, 'personal');
  assert.equal(fs.readFileSync(real, 'utf8'), edited, 'workflow was written into a file that personal keeps whole');

  const both = upsertSection(upsertSection('# Mine\n', 'workflow', BODY, URL), 'personal', 'mine\n', URL);
  fs.writeFileSync(real, both);
  const broken = `    <!-- devkit:end personal -->\n${both}`;
  const u = await removeSectionFromFile(link, { id: 'workflow', alongside: ['workflow', 'personal'], confirmSymlink: async () => { fs.writeFileSync(real, broken); return true; } });
  assert.equal(u.status, 'failed');
  assert.equal(fs.readFileSync(real, 'utf8'), broken, 'workflow was removed from a file that personal keeps whole');
});

test('a raw HTML tag followed by any character, or a longer tag name, puts every marker after it in doubt', () => {
  for (const tag of ['pre', 'script', 'style', 'textarea']) {
    for (const ch of ['\f', '\v', '\u2028', '\u00a0', '/']) {
      keepsExample(`<${tag}${ch}\n\n${EXAMPLE}`, `<${tag} ${ch.codePointAt(0).toString(16)}`);
    }
  }
  // A longer tag name is raw HTML too.
  keepsExample(`<pre-x>\n\n${EXAMPLE}`, '<pre-x>');
});

test('a pre, script or style block puts every marker after it in doubt, whichever end tag follows', () => {
  for (const tag of ['pre', 'script', 'style']) {
    keepsExample(`<${tag}>\nx</textarea>\n${EXAMPLE}`, tag);
    // Its own end tag too: any raw HTML puts the rest of the file in doubt.
    keepsExample(`<${tag}>\nx</${tag}>\n${EXAMPLE}`, `${tag} closed`);
  }
});

// ── PR #59 review round 3 ────────────────────────────────────────────────────

const RAW_HTML_LINES = [
  '<pre/>\nx</pre>', '<pre></textarea>', '<textarea title="</pre>">', '<div>', '<div>\n</div>', '</x>', '<?x ?>',
  '<!X>', '<![CDATA[x]]>', '<!doctype html>', '   <div>', '- <div>', '> <div>', '1. <div>', '2) <p>', '> - <p>',
  '  > <span>', '-\t<br>',
];

test('any raw HTML line other than a comment puts the rest of the file in doubt, in a list or a quote too', () => {
  for (const html of RAW_HTML_LINES) {
    keepsExample(`${html}\n\n${EXAMPLE}`, html);
    keepsExample(`${html}\n\nprose\n\n\`\`\`\ncode\n\`\`\`\n\n${EXAMPLE}`, `${html} far before`);
    assert.throws(() => upsertSection(`${html}\n\nprose\n`, 'workflow', BODY, URL), ManualEditError, `${html} append`);
  }
});

test('raw HTML after the section does not stop its update or removal', () => {
  const installed = upsertSection('mine\n', 'workflow', 'old\n', URL);
  for (const html of RAW_HTML_LINES) {
    const doc = `${installed}\n${html}\n`;
    assert.ok(upsertSection(doc, 'workflow', BODY, URL).endsWith(`<!-- devkit:end workflow -->\n\n${html}\n`), html);
    assert.equal(removeSection(doc, 'workflow').text, `mine\n\n${html}\n`, html);
  }
});

test('comments are still followed: a closed comment, `<!-->` and inline HTML in prose leave the file editable', () => {
  for (const doc of ['<!-- note -->\n', '<!--\nnote\n-->\n', '<!-->\n', '<!---->\n', 'Press <kbd>Ctrl</kbd> here.\n']) {
    const once = upsertSection(doc, 'workflow', BODY, URL);
    assert.ok(once.startsWith(doc), JSON.stringify(doc));
    assert.equal(removeSection(once, 'workflow').text, doc, JSON.stringify(doc));
  }
  // A fence or raw HTML line inside a comment: a reader that closed the comment would open it.
  keepsExample(`<!--\n<div>\n-->\n${EXAMPLE}`, 'html in a comment');
});

test('a file with raw HTML before its section is left byte-identical on install and on uninstall', async () => {
  const d = tmp();
  const file = path.join(d, 'AGENTS.md');
  const doc = `<details>\n<summary>More</summary>\n\n</details>\n\n${upsertSection('', 'workflow', 'old\n', URL)}`;
  fs.writeFileSync(file, doc);
  const w = await applySectionToFile(file, opts());
  assert.equal(w.status, 'failed');
  assert.equal(w.manual, true);
  assert.match(w.message, /HTML/);
  const r = await removeSectionFromFile(file, { id: 'workflow', confirmSymlink: async () => true });
  assert.equal(r.status, 'failed');
  assert.equal(fs.readFileSync(file, 'utf8'), doc);
});

test('a closing fence followed by a tab may not close it, so what follows is in doubt', () => {
  for (const fence of ['```', '~~~']) {
    for (const close of [`${fence}\t`, `${fence} \t`, `${fence}\t `]) {
      const label = JSON.stringify(close);
      // Before CommonMark 0.31 the fence is still open.
      keepsExample(`${fence}\ncode\n${close}\n${EXAMPLE}${fence}\n`, `${label} open`);
      // From 0.31 it closed, and the next fence line opens a new one.
      keepsExample(`${fence}\ncode\n${close}\n${fence}\n${EXAMPLE}`, `${label} reopened`);
      assert.throws(() => upsertSection(`${fence}\ncode\n${close}\n\nprose\n`, 'workflow', BODY, URL), ManualEditError, `${label} append`);
    }
  }
  // Spaces alone close it for every reader.
  const doc = '```\ncode\n```  \n';
  assert.equal(removeSection(upsertSection(doc, 'workflow', BODY, URL), 'workflow').text, doc);
});

test('a marker a lone CR splits from the rest of its line is refused, whichever section is written', () => {
  const doc = `<!-- devkit:begin workflow ${URL} -->\nnotes\r<!-- devkit:begin personal -->\rpersonal data\n<!-- devkit:end workflow -->\n`;
  for (const id of ['workflow', 'personal']) {
    assert.throws(() => removeSection(doc, id), ManualEditError, id);
    assert.throws(() => upsertSection(doc, id, BODY, URL), ManualEditError, id);
  }
  // A file with no LF at all, its markers split off by CRs only.
  const crOnly = `# Mine\r<!-- devkit:begin personal -->\rmine\r<!-- devkit:end personal -->\r`;
  for (const id of ['workflow', 'personal']) {
    assert.throws(() => removeSection(crOnly, id), ManualEditError, id);
    assert.throws(() => upsertSection(crOnly, id, BODY, URL), ManualEditError, id);
  }
  // A lone CR kept before devkit's own CRLF is still fine.
  const installed = `${upsertSection('foo\r', 'workflow', BODY, URL)}`;
  assert.equal(removeSection(installed, 'workflow').text, 'foo\r');
});

test('a file reached through a linked directory and one beside it share one identity, links followed all the way', () => {
  const d = tmp();
  const home = path.join(d, 'home');
  fs.mkdirSync(path.join(d, 'real', '.cursor'), { recursive: true });
  fs.symlinkSync(path.join(d, 'real'), home);
  fs.symlinkSync(path.join(home, '.cursor'), path.join(d, 'real', '.codex'));
  fs.writeFileSync(path.join(home, '.cursor', 'AGENTS.md'), 'x\n');
  const plain = targetOf(path.join(home, '.cursor', 'AGENTS.md'), [home]);
  assert.equal(plain, path.join(d, 'real', '.cursor', 'AGENTS.md'));
  assert.equal(targetOf(path.join(home, '.codex', 'AGENTS.md'), [home]), plain);
  // A file not written yet resolves the same way.
  assert.equal(targetOf(path.join(home, '.cursor', 'NEW.md'), [home]), path.join(d, 'real', '.cursor', 'NEW.md'));
});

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
