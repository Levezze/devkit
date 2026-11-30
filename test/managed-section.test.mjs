// Managed sections: devkit adds its block to an instruction file between
// <!-- devkit:begin <id> [url] --> and <!-- devkit:end <id> -->, and never changes a byte outside it.
// Run: node --test test/*.test.mjs
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  upsertSection, removeSection, renderBody, normalizeRepoUrl, resolveRepoUrl,
  applySectionToFile, removeSectionFromFile, MarkerError,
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
    assert.throws(() => upsertSection(text, 'workflow', BODY, URL), MarkerError);
    assert.throws(() => removeSection(text, 'workflow'), MarkerError);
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
  assert.throws(() => removeSection(trailing, 'workflow'), MarkerError);
  const lone = 'notes\n<!-- devkit:end workflow --> KEEP ME\n';
  const after = upsertSection(lone, 'workflow', BODY, URL);
  assert.ok(after.startsWith(lone), 'a non-marker line was rewritten');
  assert.equal(removeSection(after, 'workflow').text, lone);
});

test('an unclosed comment is not a marker', () => {
  const text = 'a\n<!-- devkit:begin workflow\nb\n';
  const after = upsertSection(text, 'workflow', BODY, URL);
  assert.ok(after.startsWith(text));
  assert.equal(after.match(/<!-- devkit:begin workflow/g).length, 2);
  assert.equal(removeSection(after, 'workflow').text, text);
});

for (const fence of ['```', '~~~', '````']) {
  test(`markers inside a ${fence} code fence are ignored`, () => {
    // A shorter fence of the same kind inside a longer one does not close it.
    const inner = fence === '````' ? '```\n' : '';
    const doc = `# Docs\n\n${fence}markdown\n${inner}<!-- devkit:begin workflow -->\nexample\n<!-- devkit:end workflow -->\n${fence}\n`;
    const once = upsertSection(doc, 'workflow', BODY, URL);
    assert.ok(once.startsWith(doc), 'the fenced example changed');
    assert.equal(upsertSection(once, 'workflow', BODY, URL), once);
    assert.equal(removeSection(once, 'workflow').text, doc);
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
