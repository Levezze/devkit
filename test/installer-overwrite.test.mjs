// "Overwrite" at an existing destination: when the write then fails, what was there must still be
// there. The user agreed to have it replaced, not deleted.
// Run: node --test test/installer-overwrite.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ROOT, installFilesInTerminal } from './helpers/installer-terminal.mjs';

const LINK = { src: 'skills/tdd', dest: '~/.claude/skills/tdd', name: 'Claude /tdd', mode: 'link' };
const COPY = { src: 'claude/settings.json', dest: '~/.claude/settings.json', name: 'Claude settings.json', mode: 'copy' };
const asRoot = process.getuid?.() === 0;

function freshHome(t) {
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'devkit-overwrite-')));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  return home;
}

function write(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

const at = (home, file) => path.join(home, file.dest.slice(2));

test('overwriting works: a folder, a file and a stale link become the devkit link, with nothing left beside it', (t) => {
  for (const kind of ['folder', 'file', 'link']) {
    const home = freshHome(t);
    const dest = at(home, LINK);
    if (kind === 'folder') write(path.join(dest, 'mine.md'), 'mine\n');
    if (kind === 'file') write(dest, 'mine\n');
    if (kind === 'link') { fs.mkdirSync(path.dirname(dest), { recursive: true }); fs.symlinkSync(path.join(home, 'gone'), dest); }
    const r = installFilesInTerminal(home, [LINK]);
    assert.deepEqual(r.results, { copied: 1, skipped: 0, failed: 0 }, `${kind}: ${r.out}`);
    assert.equal(fs.readlinkSync(dest), path.join(ROOT, 'skills', 'tdd'), kind);
    assert.deepEqual(fs.readdirSync(path.dirname(dest)), ['tdd'], kind);
  }
});

test('overwriting works: a copied file replaces a file, or a link without touching what it points at', (t) => {
  for (const kind of ['file', 'link']) {
    const home = freshHome(t);
    const dest = at(home, COPY);
    const elsewhere = path.join(home, 'dotfiles', 'settings.json');
    write(elsewhere, '{"mine": true}\n');
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    if (kind === 'file') write(dest, '{"mine": true}\n');
    else fs.symlinkSync(elsewhere, dest);
    const r = installFilesInTerminal(home, [COPY]);
    assert.deepEqual(r.results, { copied: 1, skipped: 0, failed: 0 }, `${kind}: ${r.out}`);
    assert.ok(fs.lstatSync(dest).isFile(), kind);
    assert.equal(fs.readFileSync(dest, 'utf8'), fs.readFileSync(path.join(ROOT, COPY.src), 'utf8'), kind);
    assert.equal(fs.readFileSync(elsewhere, 'utf8'), '{"mine": true}\n', kind);
    assert.deepEqual(fs.readdirSync(path.dirname(dest)), ['settings.json'], kind);
  }
});

test("a link that can't be made leaves the user's folder, file or link as it was", (t) => {
  for (const kind of ['folder', 'file', 'link']) {
    const home = freshHome(t);
    const dest = at(home, LINK);
    if (kind === 'folder') write(path.join(dest, 'mine.md'), 'mine\n');
    if (kind === 'file') write(dest, 'mine\n');
    if (kind === 'link') { fs.mkdirSync(path.dirname(dest), { recursive: true }); fs.symlinkSync(path.join(home, 'my-skill'), dest); }
    const r = installFilesInTerminal(home, [LINK], { before: "fs.symlinkSync = () => { throw new Error('injected symlink failure'); };" });
    assert.equal(r.results?.failed, 1, r.out);
    assert.match(r.out, /Failed to link.*injected symlink failure/);
    if (kind === 'folder') assert.equal(fs.readFileSync(path.join(dest, 'mine.md'), 'utf8'), 'mine\n');
    if (kind === 'file') assert.equal(fs.readFileSync(dest, 'utf8'), 'mine\n');
    if (kind === 'link') assert.equal(fs.readlinkSync(dest), path.join(home, 'my-skill'));
    assert.deepEqual(fs.readdirSync(path.dirname(dest)), ['tdd'], `${kind}: something was left beside it`);
  }
});

test("a parent folder that can't be written keeps the user's folder and file", { skip: asRoot }, (t) => {
  const home = freshHome(t);
  write(path.join(at(home, LINK), 'mine.md'), 'mine\n');
  write(at(home, COPY), '{"mine": true}\n');
  const parents = [LINK, COPY].map(file => path.dirname(at(home, file)));
  for (const dir of parents) fs.chmodSync(dir, 0o555);
  const r = installFilesInTerminal(home, [LINK, COPY]);
  for (const dir of parents) fs.chmodSync(dir, 0o755); // before any assertion, so the cleanup can run
  assert.equal(r.results?.failed, 2, r.out);
  assert.equal(fs.readFileSync(path.join(at(home, LINK), 'mine.md'), 'utf8'), 'mine\n');
  assert.equal(fs.readFileSync(at(home, COPY), 'utf8'), '{"mine": true}\n');
});

test("a source that can't be read keeps the user's file", { skip: asRoot }, (t) => {
  const home = freshHome(t);
  const dest = at(home, COPY);
  write(dest, '{"mine": true}\n');
  const src = path.join(home, 'unreadable.json');
  write(src, '{}\n');
  fs.chmodSync(src, 0o000);
  const r = installFilesInTerminal(home, [{ ...COPY, src: path.relative(ROOT, src) }]);
  assert.equal(r.results?.failed, 1, r.out);
  assert.equal(fs.readFileSync(dest, 'utf8'), '{"mine": true}\n');
});

test("a write that fails half-way keeps the user's file and leaves nothing beside it", (t) => {
  const home = freshHome(t);
  const dest = at(home, COPY);
  write(dest, '{"mine": true}\n');
  const r = installFilesInTerminal(home, [COPY], {
    before: `const real = fs.writeFileSync;
      fs.writeFileSync = (file, data, ...rest) => { real(file, String(data).slice(0, 5), ...rest); throw new Error('injected full disk'); };`,
  });
  assert.equal(r.results?.failed, 1, r.out);
  assert.match(r.out, /Failed to copy.*injected full disk/);
  assert.equal(fs.readFileSync(dest, 'utf8'), '{"mine": true}\n');
  assert.deepEqual(fs.readdirSync(path.dirname(dest)), ['settings.json']);
});

test("when the user's folder can't be put back either, the report says where it is", (t) => {
  const home = freshHome(t);
  const dest = at(home, LINK);
  write(path.join(dest, 'mine.md'), 'mine\n');
  const r = installFilesInTerminal(home, [LINK], {
    before: `fs.symlinkSync = () => { throw new Error('injected symlink failure'); };
      const real = fs.renameSync;
      let calls = 0;
      fs.renameSync = (...args) => { if (++calls > 1) throw new Error('injected rename failure'); return real(...args); };`,
  });
  assert.equal(r.results?.failed, 1, r.out);
  const kept = r.out.match(/what was there is in (\S+)/)?.[1];
  assert.ok(kept, r.out);
  assert.equal(fs.readFileSync(path.join(kept, 'mine.md'), 'utf8'), 'mine\n');
});

test("a skills folder that links into the checkout is already in place: the checkout's own skill stays", (t) => {
  const home = freshHome(t);
  // A stand-in for the checkout: only the folder above the destination is a link.
  const source = path.join(home, 'checkout', 'skills', 'mine');
  write(path.join(source, 'SKILL.md'), 'uncommitted\n');
  fs.mkdirSync(path.join(home, '.claude'));
  fs.symlinkSync(path.join(home, 'checkout', 'skills'), path.join(home, '.claude', 'skills'));
  const r = installFilesInTerminal(home, [{ src: path.relative(ROOT, source), dest: '~/.claude/skills/mine', name: 'mine', mode: 'link' }]);
  assert.doesNotMatch(r.out, /PROMPT/, r.out);
  assert.equal(r.results?.failed, 0, r.out);
  assert.equal(fs.readFileSync(path.join(source, 'SKILL.md'), 'utf8'), 'uncommitted\n');
  assert.ok(fs.lstatSync(source).isDirectory());
});

test('something that appears after the check is not replaced: nobody was asked about it', (t) => {
  const home = freshHome(t);
  const dest = at(home, LINK);
  const r = installFilesInTerminal(home, [LINK], {
    before: `const real = fs.mkdirSync;
      fs.mkdirSync = (dir, ...rest) => {
        real(dir, ...rest);
        if (dir === ${JSON.stringify(path.dirname(dest))}) { real(${JSON.stringify(dest)}); fs.writeFileSync(${JSON.stringify(path.join(dest, 'mine.md'))}, 'mine\\n'); }
      };`,
  });
  assert.equal(r.results?.failed, 1, r.out);
  assert.equal(fs.readFileSync(path.join(dest, 'mine.md'), 'utf8'), 'mine\n');
});

test('a folder that was replaced but could not be deleted is not a failed link', (t) => {
  const home = freshHome(t);
  const dest = at(home, LINK);
  write(path.join(dest, 'mine.md'), 'mine\n');
  const r = installFilesInTerminal(home, [LINK], { before: "fs.rmSync = () => { throw new Error('injected rm failure'); };" });
  assert.deepEqual(r.results, { copied: 1, skipped: 0, failed: 0 }, r.out);
  assert.equal(fs.readlinkSync(dest), path.join(ROOT, 'skills', 'tdd'));
  const left = r.out.match(/could not be deleted; it is in (\S+)/)?.[1];
  assert.ok(left && fs.existsSync(path.join(left, 'mine.md')), r.out);
});

test('what took the place of a folder or file while the user was asked is not replaced', (t) => {
  // Deleting it first can give the new entry the old one's number on disk.
  const gone = dest => `fs.rmSync(${JSON.stringify(dest)}, { recursive: true })`;
  const aside = dest => `fs.renameSync(${JSON.stringify(dest)}, ${JSON.stringify(`${dest}.old`)})`;
  for (const [file, away] of [[LINK, aside], [COPY, aside], [LINK, gone], [COPY, gone]]) {
    const home = freshHome(t);
    const dest = at(home, file);
    if (file === LINK) write(path.join(dest, 'old.md'), 'old\n');
    else write(dest, 'old\n');
    // Somebody else swaps it at the moment the question is answered.
    const r = installFilesInTerminal(home, [file], {
      before: `const real = inquirer.prompt;
        inquirer.prompt = async (...args) => {
          ${away(dest)};
          fs.writeFileSync(${JSON.stringify(dest)}, 'theirs\\n');
          return real(...args);
        };`,
    });
    assert.equal(r.results?.failed, 1, r.out);
    assert.match(r.out, /in the meantime/, r.out);
    assert.equal(fs.readFileSync(dest, 'utf8'), 'theirs\n');
  }
});

test('what the user removed while they were asked is simply installed', (t) => {
  for (const file of [LINK, COPY]) {
    const home = freshHome(t);
    const dest = at(home, file);
    write(dest, 'old\n');
    const r = installFilesInTerminal(home, [file], {
      before: `const real = inquirer.prompt;
        inquirer.prompt = async (...args) => { fs.unlinkSync(${JSON.stringify(dest)}); return real(...args); };`,
    });
    assert.deepEqual(r.results, { copied: 1, skipped: 0, failed: 0 }, r.out);
  }
});
