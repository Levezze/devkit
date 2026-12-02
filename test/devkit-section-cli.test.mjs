// bin/devkit-section.mjs: the managed-section writer /setup-project runs on a repo's
// CLAUDE.md / AGENTS.md. Same markers and rules as the installer.
// Run: node --test test/*.test.mjs
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const URL = 'https://example.invalid/fork/devkit';
const dirs = [];
afterEach(() => { while (dirs.length) fs.rmSync(dirs.pop(), { recursive: true, force: true }); });
function tmp() {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'devkit-section-cli-')));
  dirs.push(d);
  return d;
}

// Run through a symlink, as ~/.config/devkit/bin/devkit-section is installed.
function cli(args, { cwd } = {}) {
  const d = tmp();
  const link = path.join(d, 'devkit-section');
  fs.symlinkSync(path.join(ROOT, 'bin', 'devkit-section.mjs'), link);
  const r = spawnSync(process.execPath, [link, ...args], {
    cwd: cwd ?? d,
    env: { PATH: process.env.PATH, HOME: d, DEVKIT_REPO_URL: URL },
    encoding: 'utf8',
  });
  return { ...r, out: r.stdout + r.stderr };
}

test('print shows the block it would write, with the URL', () => {
  const r = cli(['print', 'workflow']);
  assert.equal(r.status, 0, r.out);
  assert.ok(r.stdout.startsWith(`<!-- devkit:begin workflow ${URL} -->\n## devkit workflow\n\nSource and updates: ${URL}\n`), r.stdout);
  assert.ok(r.stdout.trimEnd().endsWith('<!-- devkit:end workflow -->'));
});

test('apply appends to an existing file, is idempotent, and remove restores it', () => {
  const d = tmp();
  const file = path.join(d, 'AGENTS.md');
  fs.writeFileSync(file, '# Repo rules\n');
  assert.equal(cli(['apply', 'workflow', file]).status, 0);
  const once = fs.readFileSync(file, 'utf8');
  assert.ok(once.startsWith(`# Repo rules\n\n<!-- devkit:begin workflow ${URL} -->\n`));
  const again = cli(['apply', 'workflow', file]);
  assert.equal(again.status, 0);
  assert.match(again.out, /unchanged/);
  assert.equal(fs.readFileSync(file, 'utf8'), once);
  assert.equal(cli(['remove', 'workflow', file]).status, 0);
  assert.equal(fs.readFileSync(file, 'utf8'), '# Repo rules\n');
});

test('apply creates a missing file; --local puts the local marker first', () => {
  const d = tmp();
  const plain = path.join(d, 'CLAUDE.md');
  assert.equal(cli(['apply', 'workflow', plain]).status, 0);
  assert.ok(fs.readFileSync(plain, 'utf8').startsWith('<!-- devkit:begin workflow '));
  const local = path.join(d, 'sub', 'AGENTS.md');
  assert.equal(cli(['apply', 'workflow', local, '--local']).status, 0);
  assert.ok(fs.readFileSync(local, 'utf8').startsWith('<!-- devkit:local — never commit -->\n\n<!-- devkit:begin workflow '));
});

test('--local on an existing file is refused: the marker would land outside the section', () => {
  const d = tmp();
  const file = path.join(d, 'CLAUDE.md');
  fs.writeFileSync(file, 'mine\n');
  const r = cli(['apply', 'workflow', file, '--local']);
  assert.equal(r.status, 2, r.out);
  assert.equal(fs.readFileSync(file, 'utf8'), 'mine\n');
});

test('a symlink exits 3 naming its target, and --through-symlink writes through', () => {
  const d = tmp();
  const real = path.join(d, 'AGENTS.md');
  fs.writeFileSync(real, 'shared\n');
  const link = path.join(d, 'CLAUDE.md');
  fs.symlinkSync('AGENTS.md', link);
  const r = cli(['apply', 'workflow', link]);
  assert.equal(r.status, 3, r.out);
  assert.ok(r.out.includes(real), r.out);
  assert.equal(fs.readFileSync(real, 'utf8'), 'shared\n');
  assert.equal(cli(['apply', 'workflow', link, '--through-symlink']).status, 0);
  assert.ok(fs.lstatSync(link).isSymbolicLink());
  assert.match(fs.readFileSync(real, 'utf8'), /^shared\n\n<!-- devkit:begin workflow /);
});

test('malformed markers exit 5, left to edit by hand, and change nothing', () => {
  const d = tmp();
  const file = path.join(d, 'AGENTS.md');
  const bad = '<!-- devkit:begin workflow -->\n<!-- devkit:begin workflow -->\n<!-- devkit:end workflow -->\n';
  fs.writeFileSync(file, bad);
  const r = cli(['apply', 'workflow', file]);
  assert.equal(r.status, 5, r.out);
  assert.match(r.out, /duplicate/);
  assert.equal(fs.readFileSync(file, 'utf8'), bad);
});

test('only the workflow section is offered to a repo', () => {
  const r = cli(['print', 'personal']);
  assert.equal(r.status, 2, r.out);
});

// ── review round 1 ───────────────────────────────────────────────────────────

test('an old devkit link to claude/CLAUDE.md exits 4 and is not written through', () => {
  const d = tmp();
  const personal = path.join(ROOT, 'claude', 'CLAUDE.md');
  const before = fs.readFileSync(personal, 'utf8');
  const link = path.join(d, 'CLAUDE.md');
  fs.symlinkSync(personal, link);
  for (const args of [['apply', 'workflow', link], ['apply', 'workflow', link, '--through-symlink'], ['remove', 'workflow', link]]) {
    const r = cli(args);
    assert.equal(r.status, 4, `${args.join(' ')}: ${r.out}`);
    assert.match(r.out, /README/);
  }
  assert.equal(fs.readlinkSync(link), personal);
  assert.equal(fs.readFileSync(personal, 'utf8'), before);
});

test('--local reports created: for the new file', () => {
  const d = tmp();
  const file = path.join(d, 'CLAUDE.md');
  const r = cli(['apply', 'workflow', file, '--local']);
  assert.equal(r.status, 0, r.out);
  assert.match(r.stdout, /^created: /m, r.out);
  assert.match(fs.readFileSync(file, 'utf8'), /^<!-- devkit:local — never commit -->\n/);
});

test('--local that cannot write exits 2 and leaves no file behind', () => {
  const d = tmp();
  fs.writeFileSync(path.join(d, 'notadir'), 'x\n');
  const file = path.join(d, 'notadir', 'CLAUDE.md');
  const r = cli(['apply', 'workflow', file, '--local']);
  assert.equal(r.status, 2, r.out);
  assert.match(r.out, /devkit-section:/);
  assert.deepEqual(fs.readdirSync(d), ['notadir']);
});

for (const [name, args] of [
  ['an extra file', ['apply', 'workflow', 'a.md', 'b.md']],
  ['--local on remove', ['remove', 'workflow', 'a.md', '--local']],
  ['a flag before the command', ['--local', 'apply', 'workflow', 'a.md']],
  ['a flag in place of the file', ['apply', 'workflow', '-h']],
  ['an unknown short flag', ['apply', 'workflow', 'a.md', '-x']],
  ['a flag on print', ['print', 'workflow', '--local']],
  ['an extra argument on print', ['print', 'workflow', 'a.md']],
]) {
  test(`${name} is a usage error: exit 2, nothing written`, () => {
    const d = tmp();
    const r = cli(args, { cwd: d });
    assert.equal(r.status, 2, r.out);
    assert.match(r.out, /usage:/);
    assert.deepEqual(fs.readdirSync(d), [], 'a file was written');
  });
}

test('remove through a symlink asks first, then restores the real file and keeps the link', () => {
  const d = tmp();
  const real = path.join(d, 'AGENTS.md');
  fs.writeFileSync(real, 'shared\n');
  const link = path.join(d, 'CLAUDE.md');
  fs.symlinkSync('AGENTS.md', link);
  assert.equal(cli(['apply', 'workflow', link, '--through-symlink']).status, 0);
  const installed = fs.readFileSync(real, 'utf8');
  const r = cli(['remove', 'workflow', link]);
  assert.equal(r.status, 3, r.out);
  assert.equal(fs.readFileSync(real, 'utf8'), installed);
  const ok = cli(['remove', 'workflow', link, '--through-symlink']);
  assert.equal(ok.status, 0, ok.out);
  assert.match(ok.stdout, /^removed: /m);
  assert.equal(fs.readlinkSync(link), 'AGENTS.md');
  assert.equal(fs.readFileSync(real, 'utf8'), 'shared\n');
  assert.deepEqual(fs.readdirSync(d).sort(), ['AGENTS.md', 'CLAUDE.md']);
});

// ── review round 2 ───────────────────────────────────────────────────────────

test('an inherited property name is neither a command nor a section, and only remove removes', () => {
  const d = tmp();
  const file = path.join(d, 'AGENTS.md');
  fs.writeFileSync(file, 'mine\n');
  assert.equal(cli(['apply', 'workflow', file]).status, 0);
  const withSection = fs.readFileSync(file, 'utf8');
  for (const args of [['constructor', 'workflow', file], ['toString', 'workflow', file], ['apply', 'constructor', file], ['remove', '__proto__', file], ['print', 'constructor']]) {
    const r = cli(args);
    assert.equal(r.status, 2, `${args.join(' ')}: ${r.out}`);
    assert.match(r.out, /usage:/, r.out);
    assert.equal(fs.readFileSync(file, 'utf8'), withSection, `${args.join(' ')} changed the file`);
  }
});

test('a file in a symlinked directory under the project exits 3; the project root itself is not asked about', () => {
  const d = tmp();
  const proj = path.join(d, 'proj');
  const elsewhere = path.join(d, 'elsewhere');
  fs.mkdirSync(proj);
  fs.mkdirSync(elsewhere);
  fs.symlinkSync(elsewhere, path.join(proj, 'docs'));
  const r = cli(['apply', 'workflow', 'docs/CLAUDE.md'], { cwd: proj });
  assert.equal(r.status, 3, r.out);
  assert.equal(fs.existsSync(path.join(elsewhere, 'CLAUDE.md')), false);
  assert.equal(cli(['apply', 'workflow', 'docs/CLAUDE.md', '--through-symlink'], { cwd: proj }).status, 0);
  assert.match(fs.readFileSync(path.join(elsewhere, 'CLAUDE.md'), 'utf8'), /devkit:begin workflow/);
  assert.equal(cli(['apply', 'workflow', 'CLAUDE.md'], { cwd: proj }).status, 0);
});

// ── deferred edge cases (#46) ────────────────────────────────────────────────

test('exit 3 prints the exact flag that approves the target it named', () => {
  const d = tmp();
  const real = path.join(d, 'AGENTS.md');
  fs.writeFileSync(real, 'shared\n');
  const link = path.join(d, 'CLAUDE.md');
  fs.symlinkSync('AGENTS.md', link);
  const r = cli(['apply', 'workflow', link]);
  assert.equal(r.status, 3, r.out);
  assert.ok(r.out.includes(`--through-symlink=${real}`), r.out);
  const ok = cli(['apply', 'workflow', link, `--through-symlink=${real}`]);
  assert.equal(ok.status, 0, ok.out);
  assert.match(fs.readFileSync(real, 'utf8'), /^shared\n\n<!-- devkit:begin workflow /);
});

for (const command of ['apply', 'remove']) {
  test(`${command}: a link retargeted after approval exits 3, names both files, and writes neither`, () => {
    const d = tmp();
    const approved = path.join(d, 'approved.md');
    const other = path.join(d, 'other.md');
    const start = command === 'remove' ? `shared\n\n<!-- devkit:begin workflow ${URL} -->\nold\n<!-- devkit:end workflow -->\n` : 'shared\n';
    fs.writeFileSync(approved, start);
    fs.writeFileSync(other, start);
    const link = path.join(d, 'CLAUDE.md');
    fs.symlinkSync(approved, link);
    assert.equal(cli([command, 'workflow', link]).status, 3);
    fs.rmSync(link);
    fs.symlinkSync(other, link);
    const r = cli([command, 'workflow', link, `--through-symlink=${approved}`]);
    assert.equal(r.status, 3, r.out);
    assert.ok(r.out.includes(other) && r.out.includes(approved), r.out);
    assert.match(r.out, /ask/i, r.out);
    assert.ok(r.out.includes(`--through-symlink=${other}`), r.out);
    assert.equal(fs.readFileSync(approved, 'utf8'), start);
    assert.equal(fs.readFileSync(other, 'utf8'), start);
  });
}

test('a linked directory retargeted after approval exits 3 and creates nothing', () => {
  const d = tmp();
  const proj = path.join(d, 'proj');
  const first = path.join(d, 'first');
  const second = path.join(d, 'second');
  for (const dir of [proj, first, second]) fs.mkdirSync(dir);
  fs.symlinkSync(first, path.join(proj, 'docs'));
  assert.equal(cli(['apply', 'workflow', 'docs/CLAUDE.md'], { cwd: proj }).status, 3);
  fs.rmSync(path.join(proj, 'docs'));
  fs.symlinkSync(second, path.join(proj, 'docs'));
  const r = cli(['apply', 'workflow', 'docs/CLAUDE.md', `--through-symlink=${path.join(first, 'CLAUDE.md')}`], { cwd: proj });
  assert.equal(r.status, 3, r.out);
  assert.equal(fs.existsSync(path.join(first, 'CLAUDE.md')), false);
  assert.equal(fs.existsSync(path.join(second, 'CLAUDE.md')), false);
  const ok = cli(['apply', 'workflow', 'docs/CLAUDE.md', `--through-symlink=${path.join(second, 'CLAUDE.md')}`], { cwd: proj });
  assert.equal(ok.status, 0, ok.out);
});

test('an empty --through-symlink= is a usage error', () => {
  const d = tmp();
  const r = cli(['apply', 'workflow', path.join(d, 'a.md'), '--through-symlink='], { cwd: d });
  assert.equal(r.status, 2, r.out);
  assert.match(r.out, /usage:/);
});

test('a hard-linked file exits 5 pointing at print, and is left alone', () => {
  const d = tmp();
  const file = path.join(d, 'AGENTS.md');
  fs.writeFileSync(file, 'mine\n');
  fs.linkSync(file, path.join(d, 'twin.md'));
  const r = cli(['apply', 'workflow', file]);
  assert.equal(r.status, 5, r.out);
  assert.match(r.out, /hard link.*devkit-section print workflow/s, r.out);
  assert.equal(fs.readFileSync(file, 'utf8'), 'mine\n');
});

// ── PR review round 1 ────────────────────────────────────────────────────────

for (const [name, change] of [
  ['replaced by a regular file', link => { fs.rmSync(link); fs.writeFileSync(link, 'mine now\n'); }],
  ['deleted', link => fs.rmSync(link)],
]) {
  for (const command of ['apply', 'remove']) {
    test(`${command}: a link ${name} after approval exits 3 naming both paths, and nothing is written`, () => {
      const d = tmp();
      const approved = path.join(d, 'dotfiles.md');
      const start = `shared\n\n<!-- devkit:begin workflow ${URL} -->\nold\n<!-- devkit:end workflow -->\n`;
      fs.writeFileSync(approved, start);
      const link = path.join(d, 'CLAUDE.md');
      fs.symlinkSync(approved, link);
      change(link);
      const before = fs.existsSync(link) ? fs.readFileSync(link, 'utf8') : null;
      const r = cli([command, 'workflow', link, `--through-symlink=${approved}`]);
      assert.equal(r.status, 3, r.out);
      assert.ok(r.out.includes(approved) && r.out.includes(link), r.out);
      assert.equal(fs.existsSync(link) ? fs.readFileSync(link, 'utf8') : null, before);
      assert.equal(fs.readFileSync(approved, 'utf8'), start);
    });
  }
}

test('a linked directory replaced by a real one after approval exits 3 and creates nothing', () => {
  const d = tmp();
  const proj = path.join(d, 'proj');
  const first = path.join(d, 'first');
  fs.mkdirSync(proj);
  fs.mkdirSync(first);
  fs.symlinkSync(first, path.join(proj, 'docs'));
  fs.rmSync(path.join(proj, 'docs'));
  fs.mkdirSync(path.join(proj, 'docs'));
  const r = cli(['apply', 'workflow', 'docs/CLAUDE.md', `--through-symlink=${path.join(first, 'CLAUDE.md')}`], { cwd: proj });
  assert.equal(r.status, 3, r.out);
  assert.deepEqual(fs.readdirSync(path.join(proj, 'docs')), []);
  assert.deepEqual(fs.readdirSync(first), []);
});

test('remove of a hard-linked file says to delete the marked lines, with no pointer to print', () => {
  const d = tmp();
  const file = path.join(d, 'AGENTS.md');
  fs.writeFileSync(file, 'mine\n');
  assert.equal(cli(['apply', 'workflow', file]).status, 0);
  fs.linkSync(file, path.join(d, 'twin.md'));
  const r = cli(['remove', 'workflow', file]);
  assert.equal(r.status, 5, r.out);
  assert.match(r.out, /deleting the lines/);
  assert.doesNotMatch(r.out, /print workflow|past/);
});

test('apply --local checks the approved target before refusing an existing file', () => {
  const d = tmp();
  const proj = path.join(d, 'proj');
  const first = path.join(d, 'first');
  const second = path.join(d, 'second');
  for (const dir of [proj, first, second]) fs.mkdirSync(dir);
  const theirs = path.join(second, 'CLAUDE.md');
  fs.writeFileSync(theirs, 'theirs\n');
  const docs = path.join(proj, 'docs');
  fs.symlinkSync(first, docs);
  const local = args => cli(['apply', 'workflow', 'docs/CLAUDE.md', '--local', ...args], { cwd: proj });
  const asked = local([]);
  assert.equal(asked.status, 3, asked.out);
  assert.ok(asked.out.includes(`--through-symlink=${path.join(first, 'CLAUDE.md')}`), asked.out);
  fs.rmSync(docs);
  fs.symlinkSync(second, docs);
  const moved = local([`--through-symlink=${path.join(first, 'CLAUDE.md')}`]);
  assert.equal(moved.status, 3, moved.out);
  assert.ok(moved.out.includes(`now resolves to ${theirs}`), moved.out);
  assert.doesNotMatch(moved.out, /--local only creates/);
  const same = local([`--through-symlink=${theirs}`]);
  assert.equal(same.status, 2, same.out);
  assert.match(same.out, /--local only creates a new file/);
  assert.equal(local([]).status, 2);
  fs.rmSync(docs);
  fs.mkdirSync(docs);
  fs.writeFileSync(path.join(docs, 'CLAUDE.md'), 'mine\n');
  const replaced = local([`--through-symlink=${theirs}`]);
  assert.equal(replaced.status, 3, replaced.out);
  assert.match(replaced.out, /no longer a link/);
  assert.equal(fs.readFileSync(theirs, 'utf8'), 'theirs\n');
  assert.equal(fs.readFileSync(path.join(docs, 'CLAUDE.md'), 'utf8'), 'mine\n');
  assert.equal(fs.existsSync(path.join(first, 'CLAUDE.md')), false);
});

// ── fail-closed (#53) ────────────────────────────────────────────────────────

test('a file in doubt exits 5 with the reason and the block to paste, and is left byte-identical', () => {
  const d = tmp();
  const file = path.join(d, 'AGENTS.md');
  const doc = 'notes\n\n```md\n<!-- devkit:begin workflow -->\nexample\n<!-- devkit:end workflow -->\n```\n';
  fs.writeFileSync(file, doc);
  const r = cli(['apply', 'workflow', file]);
  assert.equal(r.status, 5, r.out);
  assert.match(r.stderr, /AGENTS\.md.*code fence.*line 3.*pasting in the devkit block/s);
  assert.equal(r.stdout, cli(['print', 'workflow']).stdout);
  const removed = cli(['remove', 'workflow', file]);
  assert.equal(removed.status, 5, removed.out);
  assert.match(removed.stderr, /devkit:begin workflow.*leave any example/s);
  assert.doesNotMatch(removed.stderr, /deleting the lines from/);
  assert.equal(removed.stdout, '');
  assert.equal(fs.readFileSync(file, 'utf8'), doc);
  assert.deepEqual(fs.readdirSync(d), ['AGENTS.md']);
});

test('a section source that mentions its own markers exits 2 with a clean message on print and apply', () => {
  const copy = tmp();
  for (const rel of ['bin/devkit-section.mjs', 'src/managed-section.js', 'package.json', 'claude/devkit-workflow.md']) {
    fs.mkdirSync(path.dirname(path.join(copy, rel)), { recursive: true });
    fs.copyFileSync(path.join(ROOT, rel), path.join(copy, rel));
  }
  fs.appendFileSync(path.join(copy, 'claude', 'devkit-workflow.md'), '\nNever edit below devkit:end workflow.\n');
  const run = args => {
    const r = spawnSync(process.execPath, [path.join(copy, 'bin', 'devkit-section.mjs'), ...args], {
      cwd: copy, env: { PATH: process.env.PATH, HOME: copy, DEVKIT_REPO_URL: URL }, encoding: 'utf8',
    });
    return { ...r, out: r.stdout + r.stderr };
  };
  const file = path.join(copy, 'AGENTS.md');
  const doc = 'notes\n\n```md\n<!-- devkit:begin workflow -->\nexample\n<!-- devkit:end workflow -->\n```\n';
  fs.writeFileSync(file, doc);
  for (const args of [['print', 'workflow'], ['apply', 'workflow', file]]) {
    const r = run(args);
    assert.equal(r.status, 2, r.out);
    assert.match(r.stderr, /^devkit-section: .*devkit workflow section's own text/, r.out);
    assert.doesNotMatch(r.out, /^\s+at /m, 'a stack trace was printed');
    assert.equal(r.stdout, '');
  }
  assert.equal(fs.readFileSync(file, 'utf8'), doc);
});

test('a file whose other section needs repair exits 5 naming that section, with no block to paste', () => {
  const d = tmp();
  const file = path.join(d, 'AGENTS.md');
  const doc = '# Mine\n\n<!-- devkit:begin personal -->\n';
  fs.writeFileSync(file, doc);
  const r = cli(['apply', 'workflow', file]);
  assert.equal(r.status, 5, r.out);
  assert.match(r.stderr, /devkit:begin personal/);
  assert.doesNotMatch(r.stderr, /block is on stdout|pasting in the devkit block/);
  assert.equal(r.stdout, '');
  assert.equal(fs.readFileSync(file, 'utf8'), doc);
});
