// Delegating a build (skills/implement/delegate.md): the manager moves a coder's work between
// worktrees with the scripts in skills/implement/scripts/delegate/. These tests run them, and
// git-commit's commit script for the commit in between, against scratch repositories: a simulated
// coder works in a locked worktree on its own branch, and each test asserts the tree that lands on
// the manager's branch.
// Run: node --test test/delegate-build-git.test.mjs
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { isolatedGitEnv } from './helpers/git-env.mjs';
import { gitIn } from './helpers/pr-fixture.mjs';
import { COMMIT, runSkillScript, script, shells } from './helpers/scripts.mjs';

// The scripts, and which of a case's values each one takes, in order.
const at = (name) => script(`skills/implement/scripts/delegate/${name}.sh`);
const B = {
  reserve: [at('reserve'), '<slug>'],
  record: [at('attempt'), '<run>', '<branch>', '<base>', '<from>'],
  rebaseline: [at('extend-test'), '<run>', '<commit>', '<base>'],
  review: [at('review'), '<run>', '<branch>'],
  integrate: [at('integrate'), '<run>', '<branch>', '<tip>'],
  post: [at('landed'), '<run>', '<branch>', '<tip>'],
  cleanup: [at('cleanup'), '<run>', '<refs>'],
  frozen: [at('frozen-tests'), '<run>'],
};

const { env, cleanup: cleanHome } = isolatedGitEnv('delegate-build-');
const git = gitIn(env);
const dirs = [];
after(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); cleanHome(); });

const ok = (cwd, ...args) => spawnSync('git', args, { cwd, env }).status === 0;
const tree = (r, rev = 'HEAD') => git(r, 'ls-tree', '-r', '--name-only', '-z', rev).split('\0').filter(Boolean);
const show = (r, spec) => git(r, 'show', spec);
const raw = (cwd, args, input) => { const res = spawnSync('git', args, { cwd, env, input }); assert.equal(res.status, 0, String(res.stderr)); return String(res.stdout).trim(); };
// A manager commit that adds files, frozen at the new HEAD: returns that chunk base.
function freeze(f, files) {
  for (const [name, body] of Object.entries(files)) fs.writeFileSync(path.join(f.r, name), body);
  git(f.r, 'add', '-A'); git(f.r, 'commit', '-qm', 'test: frozen');
  const base = git(f.r, 'rev-parse', 'HEAD');
  fs.writeFileSync(path.join(f.run, 'frozen'), Object.keys(files).map((n) => `${base} ${n}\n`).join(''));
  return base;
}
function hook(f, name, body) {
  const dir = path.join(f.d, 'hooks');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
  git(f.r, 'config', 'core.hooksPath', dir);
}

function run(f, [file, ...names], vars, cwd = f.r, extra = {}) {
  const values = { '<run>': f.run, ...vars };
  return runSkillScript(f.sh, file, names.map((n) => values[n]), { cwd, env: { ...env, ...extra } });
}

// A manager on feat/x with a reserved run, its tests committed and frozen at the chunk base.
function setup(sh) {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'delegate-build-')));
  dirs.push(d);
  const r = path.join(d, 'r');
  git(d, 'init', '-q', '-b', 'main', r);
  fs.writeFileSync(path.join(r, 'a.txt'), 'a\n');
  fs.writeFileSync(path.join(r, 'shared'), 'line1\nline2\nline3\n');
  fs.writeFileSync(path.join(r, 'test.txt'), 'frozen\n');
  git(r, 'add', '-A'); git(r, 'commit', '-qm', 'init');
  git(r, 'checkout', '-qb', 'feat/x');
  const f = { d, r, sh, slug: `t${crypto.randomBytes(5).toString('hex')}` };
  const out = run(f, B.reserve, { '<slug>': f.slug });
  const m = /^RUN=(.+)$/m.exec(out);
  assert.ok(m, out);
  f.run = m[1];
  dirs.push(f.run);
  f.base = git(r, 'rev-parse', 'HEAD');
  fs.writeFileSync(path.join(f.run, 'frozen'), `${f.base} test.txt\n`);
  return f;
}

// What the harness and the coder do: a locked worktree, the attempt's branch cut from its start,
// the coder's edits, and its commit unless it stopped first.
function coder(f, { n = 1, k = 1, base = f.base, from = base, dir, edit = () => {}, commit = true }) {
  const br = `delegate/${f.slug}/c${n}-r${k}`;
  const out = run(f, B.record, { '<branch>': br, '<base>': base, '<from>': from });
  assert.doesNotMatch(out, /STOP/, out);
  const wt = dir ?? path.join(f.r, '.claude/worktrees', `c${n}-r${k}`);
  git(f.r, 'worktree', 'add', '-q', '--detach', wt, 'HEAD');
  git(f.r, 'worktree', 'lock', wt);
  git(wt, 'switch', '-qc', br, from);
  edit(wt);
  if (commit && git(wt, 'status', '--porcelain')) { git(wt, 'add', '-A'); git(wt, 'commit', '-qm', `c${n}`, '--no-verify'); }
  return { br, wt };
}

function review(f, br) {
  const out = run(f, B.review, { '<branch>': br });
  const tip = /^tip: ([0-9a-f]+)$/m.exec(out)?.[1];
  return { out, tip };
}

// Review, integrate, commit through git-commit's block, then the post-commit check.
function land(f, br) {
  const rv = review(f, br);
  assert.ok(rv.tip, rv.out);
  const integ = run(f, B.integrate, { '<branch>': br, '<tip>': rv.tip });
  let committed = '';
  if (/APPLIED/.test(integ)) {
    const msg = path.join(f.d, 'msg');
    fs.writeFileSync(msg, `feat: integrate ${br}\n`);
    committed = runSkillScript(f.sh, COMMIT, [path.join(f.run, 'paths'), msg], { cwd: f.r, env });
  }
  const post = /APPLIED/.test(integ) ? run(f, B.post, { '<branch>': br, '<tip>': rv.tip }) : '';
  return { tip: rv.tip, review: rv.out, integ, committed, post };
}

for (const sh of shells) {
  test(`${sh}: a rename lands both sides`, () => {
    const f = setup(sh);
    const { br } = coder(f, { edit: (wt) => git(wt, 'mv', 'a.txt', 'b.txt') });
    const res = land(f, br);
    assert.match(res.post, /INTEGRATED/, JSON.stringify(res));
    assert.ok(ok(f.r, 'diff', '--quiet', res.tip, 'HEAD'), 'the commit is not the reviewed tree');
    assert.ok(!tree(f.r).includes('a.txt') && tree(f.r).includes('b.txt'));
  });

  test(`${sh}: a non-ASCII path lands`, () => {
    const f = setup(sh);
    const { br } = coder(f, { edit: (wt) => fs.writeFileSync(path.join(wt, 'ü.txt'), 'u\n') });
    const res = land(f, br);
    assert.match(res.post, /INTEGRATED/, JSON.stringify(res));
    assert.ok(tree(f.r).includes('ü.txt'));
  });

  test(`${sh}: a fan-out sibling does not revert the one that landed first`, () => {
    const f = setup(sh);
    const p = coder(f, { n: 1, edit: (wt) => fs.writeFileSync(path.join(wt, 'p.txt'), 'p\n') });
    const q = coder(f, { n: 2, edit: (wt) => fs.writeFileSync(path.join(wt, 'q.txt'), 'q\n') });
    assert.match(land(f, p.br).post, /INTEGRATED/);
    const res = land(f, q.br);
    assert.match(res.post, /INTEGRATED/, JSON.stringify(res));
    assert.ok(tree(f.r).includes('p.txt'), 'the second sibling reverted the first');
    assert.ok(tree(f.r).includes('q.txt'));
  });

  test(`${sh}: a fan-out conflict is resolved in the coder's worktree, and the resolution lands`, () => {
    const f = setup(sh);
    const p = coder(f, { n: 1, edit: (wt) => fs.writeFileSync(path.join(wt, 'shared'), 'P\nline2\nline3\n') });
    const q = coder(f, { n: 2, edit: (wt) => fs.writeFileSync(path.join(wt, 'shared'), 'Q\nline2\nQ3\n') });
    land(f, p.br);
    const before = git(f.r, 'rev-parse', 'HEAD');
    assert.match(review(f, q.br).out, /STOP: merging your branch/);
    assert.equal(git(f.r, 'rev-parse', 'HEAD'), before, 'the conflict touched the checkout');
    fs.writeFileSync(path.join(q.wt, 'shared'), 'P\nline2\nQ3\n');
    git(q.wt, 'add', 'shared'); git(q.wt, 'commit', '-q', '--no-verify', '--no-edit');
    const res = land(f, q.br);
    assert.match(res.post, /INTEGRATED/, JSON.stringify(res));
    assert.equal(show(f.r, 'HEAD:shared'), 'P\nline2\nQ3');
  });

  test(`${sh}: leftovers are committed and the refreshed tip is what lands`, () => {
    const f = setup(sh);
    const { br } = coder(f, { commit: false, edit: (wt) => fs.writeFileSync(path.join(wt, 'left.txt'), 'left\n') });
    const res = land(f, br);
    assert.notEqual(res.tip, f.base, 'the review reported the tip from before the leftover commit');
    assert.match(res.post, /INTEGRATED/, JSON.stringify(res));
    assert.equal(show(f.r, 'HEAD:left.txt'), 'left');
  });

  test(`${sh}: a retry built on a rejected tip is still checked against the chunk base`, () => {
    const f = setup(sh);
    const r1 = coder(f, { edit: (wt) => { fs.writeFileSync(path.join(wt, 'test.txt'), 'gamed\n'); fs.writeFileSync(path.join(wt, 'a.txt'), 'bad\n'); } });
    const from = git(f.r, 'rev-parse', r1.br);
    const r2 = coder(f, { k: 2, from, edit: (wt) => fs.writeFileSync(path.join(wt, 'a.txt'), 'good\n') });
    assert.match(review(f, r2.br).out, /^FROZEN CHANGED: test\.txt$/m);
  });

  test(`${sh}: diff.noprefix and forced color do not reshape the patch`, () => {
    const f = setup(sh);
    git(f.r, 'config', 'diff.noprefix', 'true');
    git(f.r, 'config', 'color.ui', 'always');
    const { br } = coder(f, { edit: (wt) => fs.writeFileSync(path.join(wt, 'a.txt'), 'changed\n') });
    const res = land(f, br);
    assert.match(res.post, /INTEGRATED/, JSON.stringify(res));
    assert.equal(show(f.r, 'HEAD:a.txt'), 'changed');
  });

  test(`${sh}: an empty change is recorded and nothing is applied`, () => {
    const f = setup(sh);
    const { br } = coder(f, {});
    const res = land(f, br);
    assert.match(res.integ, /^EMPTY/m, res.integ);
    assert.equal(git(f.r, 'rev-parse', 'HEAD'), f.base);
    assert.match(fs.readFileSync(path.join(f.run, 'ledger'), 'utf8'), new RegExp(`^status ${br} empty$`, 'm'));
  });

  test(`${sh}: cleanup removes every attempt, including one whose worktree is already gone`, () => {
    const f = setup(sh);
    const r1 = coder(f, { edit: (wt) => fs.writeFileSync(path.join(wt, 'x'), '1\n') });
    const r2 = coder(f, { k: 2, edit: (wt) => fs.writeFileSync(path.join(wt, 'x'), '2\n') });
    git(f.r, 'worktree', 'unlock', r1.wt); git(f.r, 'worktree', 'remove', '--force', r1.wt);
    fs.writeFileSync(path.join(r2.wt, 'build-output'), 'untracked\n');
    run(f, B.cleanup, { '<refs>': `refs/heads/delegate/${f.slug}/c1-*` });
    assert.equal(git(f.r, 'for-each-ref', `refs/heads/delegate/${f.slug}/`), '');
    assert.equal(git(f.r, 'worktree', 'list', '--porcelain').match(/^worktree /gm).length, 1);
  });

  test(`${sh}: integration stops on another branch than the ledger's`, () => {
    const f = setup(sh);
    const { br } = coder(f, { edit: (wt) => fs.writeFileSync(path.join(wt, 'a.txt'), 'x\n') });
    const { tip } = review(f, br);
    git(f.r, 'checkout', '-qb', 'feat/other');
    assert.match(run(f, B.integrate, { '<branch>': br, '<tip>': tip }), /^STOP: this is feat\/other/m);
    assert.equal(show(f.r, 'HEAD:a.txt'), 'a');
    assert.equal(git(f.r, 'status', '--porcelain', '--untracked-files=no'), '');
  });

  test(`${sh}: integration stops when the branch moved past the reviewed tip`, () => {
    const f = setup(sh);
    const { br, wt } = coder(f, { edit: (w) => fs.writeFileSync(path.join(w, 'a.txt'), 'x\n') });
    const { tip } = review(f, br);
    fs.writeFileSync(path.join(wt, 'a.txt'), 'y\n');
    git(wt, 'commit', '-qam', 'shape', '--no-verify');
    assert.match(run(f, B.integrate, { '<branch>': br, '<tip>': tip }), /^STOP: .*not at the reviewed tip/m);
  });

  test(`${sh}: a submodule change is flagged and never applied`, () => {
    const f = setup(sh);
    const { br } = coder(f, { edit: (wt) => { fs.mkdirSync(path.join(wt, 'sub')); git(wt, 'update-index', '--add', '--cacheinfo', `160000,${f.base},sub`); git(wt, 'commit', '-qm', 'sub', '--no-verify'); } });
    const { out, tip } = review(f, br);
    assert.match(out, /^SUBMODULE: /m, out);
    assert.match(run(f, B.integrate, { '<branch>': br, '<tip>': tip }), /^STOP: .*submodule/m);
    assert.equal(git(f.r, 'rev-parse', 'HEAD'), f.base);
  });

  test(`${sh}: a coder worktree anywhere inside the checkout does not make it dirty`, () => {
    const f = setup(sh);
    const { br } = coder(f, { dir: path.join(f.r, 'elsewhere', 'wt'), edit: (wt) => fs.writeFileSync(path.join(wt, 'a.txt'), 'x\n') });
    const res = land(f, br);
    assert.match(res.post, /INTEGRATED/, JSON.stringify(res));
  });

  test(`${sh}: a removed worktree is re-attached outside the checkout`, () => {
    const f = setup(sh);
    const { br, wt } = coder(f, { edit: (w) => fs.writeFileSync(path.join(w, 'a.txt'), 'x\n') });
    git(f.r, 'worktree', 'unlock', wt); git(f.r, 'worktree', 'remove', '--force', wt);
    const res = land(f, br);
    const re = /^worktree: (.+)$/m.exec(res.review)[1];
    assert.ok(re.startsWith(`${f.run}/`), `re-attached outside the run directory: ${re}`);
    assert.match(res.post, /INTEGRATED/, JSON.stringify(res));
  });

  test(`${sh}: the final frozen check catches a change made after review`, () => {
    const f = setup(sh);
    fs.writeFileSync(path.join(f.r, 'test.txt'), 'rewritten by a hook\n');
    git(f.r, 'commit', '-qam', 'gate fix');
    assert.match(run(f, B.frozen, {}), /^FROZEN CHANGED: test\.txt$/m);
  });

  test(`${sh}: a slug is reserved once, and never over existing branches`, () => {
    const f = setup(sh);
    assert.match(run(f, B.reserve, { '<slug>': f.slug }), /^STOP: .* exists/m);
    const other = `t${crypto.randomBytes(5).toString('hex')}`;
    git(f.r, 'branch', `delegate/${other}/c1-r1`);
    assert.match(run(f, B.reserve, { '<slug>': other }), /^STOP: branches under/m);
    assert.ok(!fs.existsSync(`/tmp/delegate-${other}`), 'a refused reservation left its directory');
  });
  test(`${sh}: integration stops when HEAD is not the onto the review saw, even as an ancestor`, () => {
    const f = setup(sh);
    const p = coder(f, { n: 1, edit: (wt) => fs.writeFileSync(path.join(wt, 'p.txt'), 'p\n') });
    const q = coder(f, { n: 2, edit: (wt) => fs.writeFileSync(path.join(wt, 'q.txt'), 'q\n') });
    land(f, p.br);
    const { tip } = review(f, q.br);
    git(f.r, 'reset', '-q', '--hard', f.base);
    assert.match(run(f, B.integrate, { '<branch>': q.br, '<tip>': tip }), /^STOP: .*run review\.sh again/m);
    assert.equal(git(f.r, 'rev-parse', 'HEAD'), f.base);
    assert.equal(git(f.r, 'status', '--porcelain', '--untracked-files=no'), '');
    assert.ok(!fs.existsSync(path.join(f.r, 'q.txt')), 'the sibling was applied');
  });

  test(`${sh}: the review writes nothing when the manager is on another branch`, () => {
    const f = setup(sh);
    const { br, wt } = coder(f, { commit: false, edit: (w) => fs.writeFileSync(path.join(w, 'left.txt'), 'left\n') });
    const before = git(f.r, 'rev-parse', br);
    git(f.r, 'checkout', '-qb', 'feat/other');
    assert.match(review(f, br).out, /^STOP: this is feat\/other/m);
    assert.equal(git(f.r, 'rev-parse', br), before, 'the review committed in the coder worktree');
    assert.notEqual(git(wt, 'status', '--porcelain'), '');
  });

  test(`${sh}: a registered worktree whose directory is gone is re-attached under the run`, () => {
    const f = setup(sh);
    const { br, wt } = coder(f, { edit: (w) => fs.writeFileSync(path.join(w, 'a.txt'), 'x\n') });
    fs.rmSync(wt, { recursive: true, force: true });
    const res = land(f, br);
    assert.match(res.post, /INTEGRATED/, JSON.stringify(res));
    assert.ok(/^worktree: (.+)$/m.exec(res.review)[1].startsWith(`${f.run}/`), res.review);
  });

  test(`${sh}: a coder directory that lost its .git never sends a write to the manager repo`, () => {
    const f = setup(sh);
    const { br, wt } = coder(f, { commit: false, edit: (w) => fs.writeFileSync(path.join(w, 'left.txt'), 'left\n') });
    fs.rmSync(path.join(wt, '.git'));
    const { out } = review(f, br);
    assert.match(out, /^STOP: /m, out);
    assert.doesNotMatch(out, /^tip: /m);
    assert.equal(git(f.r, 'rev-parse', 'HEAD'), f.base, 'the leftover commit landed on the manager branch');
  });

  test(`${sh}: a failed leftover capture stops before a tip is published`, () => {
    const f = setup(sh);
    const { br, wt } = coder(f, { commit: false, edit: (w) => fs.writeFileSync(path.join(w, 'left.txt'), 'left\n') });
    fs.writeFileSync(path.join(git(wt, 'rev-parse', '--absolute-git-dir'), 'index.lock'), '');
    const { out } = review(f, br);
    assert.match(out, /^STOP: /m, out);
    assert.doesNotMatch(out, /^tip: /m, out);
  });

  test(`${sh}: both frozen checks read a last line with no newline`, () => {
    const f = setup(sh);
    fs.writeFileSync(path.join(f.run, 'frozen'), `${f.base} test.txt`);
    const { br } = coder(f, { edit: (wt) => fs.writeFileSync(path.join(wt, 'test.txt'), 'gamed\n') });
    assert.match(review(f, br).out, /^FROZEN CHANGED: test\.txt$/m);
    fs.writeFileSync(path.join(f.r, 'test.txt'), 'gate fix\n');
    git(f.r, 'commit', '-qam', 'gate fix');
    assert.match(run(f, B.frozen, {}), /^FROZEN CHANGED: test\.txt$/m);
  });

  test(`${sh}: the final frozen check stops on another branch than the ledger's`, () => {
    const f = setup(sh);
    git(f.r, 'checkout', '-qb', 'feat/other');
    const out = run(f, B.frozen, {});
    assert.match(out, /^STOP: /m, out);
    assert.doesNotMatch(out, /frozen check done/);
  });

  test(`${sh}: transport commits and merges work under commit signing and merge.ff=only`, () => {
    const f = setup(sh);
    const p = coder(f, { n: 1, edit: (wt) => fs.writeFileSync(path.join(wt, 'p.txt'), 'p\n') });
    const q = coder(f, { n: 2, commit: false, edit: (wt) => fs.writeFileSync(path.join(wt, 'q.txt'), 'q\n') });
    land(f, p.br);
    git(f.r, 'config', 'commit.gpgsign', 'true');
    git(f.r, 'config', 'gpg.program', 'false');
    git(f.r, 'config', 'merge.ff', 'only');
    const { out, tip } = review(f, q.br);
    assert.ok(tip, out);
    assert.equal(show(f.r, `${tip}:q.txt`), 'q');
    assert.equal(show(f.r, `${tip}:p.txt`), 'p');
  });

  test(`${sh}: a merge that cannot start is not reported as a conflict`, () => {
    const f = setup(sh);
    const p = coder(f, { n: 1, edit: (wt) => fs.writeFileSync(path.join(wt, 'p.txt'), 'p\n') });
    const q = coder(f, { n: 2, edit: (wt) => fs.writeFileSync(path.join(wt, 'q.txt'), 'q\n') });
    land(f, p.br);
    fs.writeFileSync(path.join(git(q.wt, 'rev-parse', '--absolute-git-dir'), 'index.lock'), '');
    const { out } = review(f, q.br);
    assert.match(out, /^STOP: /m, out);
    assert.doesNotMatch(out, /conflict/, out);
  });

  test(`${sh}: a submodule change is caught when diff config ignores submodules`, () => {
    const f = setup(sh);
    git(f.r, 'config', 'diff.ignoreSubmodules', 'all');
    const { br } = coder(f, { edit: (wt) => { fs.mkdirSync(path.join(wt, 'sub')); git(wt, 'update-index', '--add', '--cacheinfo', `160000,${f.base},sub`); git(wt, 'commit', '-qm', 'sub', '--no-verify'); } });
    const { out, tip } = review(f, br);
    assert.match(out, /^SUBMODULE: /m, out);
    assert.match(run(f, B.integrate, { '<branch>': br, '<tip>': tip }), /^STOP: .*submodule/m);
  });

  test(`${sh}: the post-commit check compares trees, whatever diff config hides`, () => {
    const f = setup(sh);
    git(f.r, 'config', 'diff.ignoreSubmodules', 'all');
    const { br, wt } = coder(f, { edit: (w) => { fs.mkdirSync(path.join(w, 'sub')); git(w, 'update-index', '--add', '--cacheinfo', `160000,${f.base},sub`); git(w, 'commit', '-qm', 'sub', '--no-verify'); } });
    const tip = git(wt, 'rev-parse', 'HEAD');
    assert.match(run(f, B.post, { '<branch>': br, '<tip>': tip }), /DIFFERS/);
  });

  test(`${sh}: a path with a newline stops integration before anything is applied`, () => {
    const f = setup(sh);
    const { br } = coder(f, { edit: (wt) => fs.writeFileSync(path.join(wt, 'a\nb'), 'n\n') });
    const { out, tip } = review(f, br);
    assert.ok(tip, out);
    assert.match(run(f, B.integrate, { '<branch>': br, '<tip>': tip }), /^STOP: .*newline/m);
    assert.equal(git(f.r, 'status', '--porcelain', '--untracked-files=no'), '');
    assert.ok(!fs.existsSync(path.join(f.r, 'a\nb')), 'the patch was applied');
  });

  test(`${sh}: cleanup leaves another worker's offline worktree registered`, () => {
    const f = setup(sh);
    coder(f, { edit: (wt) => fs.writeFileSync(path.join(wt, 'x'), '1\n') });
    const other = path.join(f.d, 'other-wt');
    git(f.r, 'worktree', 'add', '-q', '-b', 'feat/other', other);
    fs.rmSync(other, { recursive: true, force: true });
    run(f, B.cleanup, { '<refs>': `refs/heads/delegate/${f.slug}/*` });
    assert.ok(git(f.r, 'worktree', 'list', '--porcelain').includes(`worktree ${other}`), 'cleanup pruned an unrelated worktree');
  });

  test(`${sh}: cleanup takes only the branches of its own run`, () => {
    const f = setup(sh);
    coder(f, { edit: (wt) => fs.writeFileSync(path.join(wt, 'x'), '1\n') });
    git(f.r, 'branch', 'feat/mine'); git(f.r, 'branch', 'delegate/other-run/c1-r1');
    const before = git(f.r, 'for-each-ref', '--format=%(refname)', 'refs/heads/');
    for (const refs of ['refs/heads/*', 'refs/heads/feat/*', 'refs/heads/delegate/*', 'refs/heads/delegate/other-run/*', `refs/heads/delegate/${f.slug}`, '']) {
      assert.match(run(f, B.cleanup, { '<refs>': refs }), /^STOP: .*not under this run's branches/m, refs);
    }
    assert.equal(git(f.r, 'for-each-ref', '--format=%(refname)', 'refs/heads/'), before);
  });

  test(`${sh}: a frozen baseline moves only past the manager's own extension`, () => {
    const f = setup(sh);
    fs.writeFileSync(path.join(f.r, 'test.txt'), 'extended\n');
    git(f.r, 'commit', '-qam', 'test: extend');
    const ext = git(f.r, 'rev-parse', 'HEAD');
    fs.writeFileSync(path.join(f.run, 'rebaseline-path'), 'test.txt\n');
    const out = run(f, B.rebaseline, { '<commit>': ext, '<base>': ext });
    assert.doesNotMatch(out, /STOP/, out);
    assert.equal(fs.readFileSync(path.join(f.run, 'frozen'), 'utf8'), `${ext} test.txt\n`);
    fs.writeFileSync(path.join(f.r, 'test.txt'), 'rewritten by a hook\n');
    git(f.r, 'commit', '-qam', 'chore: hook');
    fs.writeFileSync(path.join(f.r, 'test.txt'), 'extended again\n');
    git(f.r, 'commit', '-qam', 'test: extend again');
    const ext2 = git(f.r, 'rev-parse', 'HEAD');
    assert.match(run(f, B.rebaseline, { '<commit>': ext2, '<base>': ext2 }), /^STOP: /m);
    assert.equal(fs.readFileSync(path.join(f.run, 'frozen'), 'utf8'), `${ext} test.txt\n`);
  });

  test(`${sh}: the run directory is private and an exact delegate/<slug> branch blocks the slug`, () => {
    const f = setup(sh);
    assert.equal(fs.statSync(f.run).mode & 0o777, 0o700);
    const other = `t${crypto.randomBytes(5).toString('hex')}`;
    git(f.r, 'branch', `delegate/${other}`);
    assert.match(run(f, B.reserve, { '<slug>': other }), /^STOP: /m);
    assert.ok(!fs.existsSync(`/tmp/delegate-${other}`));
  });
  test(`${sh}: the post-commit check runs only on the manager's branch`, () => {
    const f = setup(sh);
    const { br } = coder(f, { edit: (wt) => fs.writeFileSync(path.join(wt, 'a.txt'), 'x\n') });
    const { tip } = review(f, br);
    git(f.r, 'checkout', '-q', '--detach', tip);
    assert.match(run(f, B.post, { '<branch>': br, '<tip>': tip }), /^STOP: /m);
    git(f.r, 'checkout', '-qb', 'feat/other');
    assert.match(run(f, B.post, { '<branch>': br, '<tip>': tip }), /^STOP: this is feat\/other/m);
    assert.doesNotMatch(fs.readFileSync(path.join(f.run, 'ledger'), 'utf8'), /integrated/);
  });

  test(`${sh}: the frozen rebaseline reads its path as data, matches it literally, and checks the branch`, () => {
    const f = setup(sh);
    const name = 'q"$HOME"[1].txt';
    const base = freeze(f, { [name]: 'v1\n' });
    fs.writeFileSync(path.join(f.run, 'rebaseline-path'), `${name}\n`);
    fs.writeFileSync(path.join(f.r, name), 'v2\n');
    git(f.r, 'commit', '-qam', 'test: extend');
    const ext = git(f.r, 'rev-parse', 'HEAD');
    git(f.r, 'checkout', '-qb', 'feat/other');
    assert.match(run(f, B.rebaseline, { '<commit>': ext, '<base>': ext }), /^STOP: this is feat\/other/m);
    git(f.r, 'checkout', '-q', 'feat/x');
    const out = run(f, B.rebaseline, { '<commit>': ext, '<base>': ext });
    assert.doesNotMatch(out, /STOP/, out);
    assert.equal(fs.readFileSync(path.join(f.run, 'frozen'), 'utf8'), `${ext} ${name}\n`);
    fs.writeFileSync(path.join(f.r, name), 'hook\n'); git(f.r, 'commit', '-qam', 'chore: hook');
    fs.writeFileSync(path.join(f.r, name), 'v3\n'); git(f.r, 'commit', '-qam', 'test: extend again');
    const ext2 = git(f.r, 'rev-parse', 'HEAD');
    assert.match(run(f, B.rebaseline, { '<commit>': ext2, '<base>': ext2 }), /^STOP: .*changed after its baseline/m);
    assert.ok(base);
  });

  test(`${sh}: frozen checks match a glob-like path literally`, () => {
    const f = setup(sh);
    const base = freeze(f, { 't*.txt': 'v1\n' });
    const { br } = coder(f, { base, edit: (wt) => fs.writeFileSync(path.join(wt, 'test.txt'), 'not frozen now\n') });
    const { out } = review(f, br);
    assert.match(out, /^tip: /m, out);
    assert.doesNotMatch(out, /FROZEN CHANGED/, 'the frozen path matched another file as a glob');
    fs.writeFileSync(path.join(f.r, 'test.txt'), 'gate fix\n'); git(f.r, 'commit', '-qam', 'gate fix');
    assert.doesNotMatch(run(f, B.frozen, {}), /FROZEN CHANGED/);
  });

  test(`${sh}: frozen paths keep their leading and trailing spaces`, () => {
    const f = setup(sh);
    const base = freeze(f, { ' sp ': 'v1\n' });
    const { br } = coder(f, { base, edit: (wt) => fs.writeFileSync(path.join(wt, ' sp '), 'gamed\n') });
    assert.match(review(f, br).out, /^FROZEN CHANGED: {2}sp $/m);
    fs.writeFileSync(path.join(f.r, ' sp '), 'gate fix\n'); git(f.r, 'commit', '-qam', 'gate fix');
    assert.match(run(f, B.frozen, {}), /^FROZEN CHANGED: {2}sp $/m);
  });

  test(`${sh}: a git status failure stops reservation and integration`, () => {
    const f = setup(sh);
    const { br } = coder(f, { edit: (wt) => fs.writeFileSync(path.join(wt, 'a.txt'), 'x\n') });
    const { tip } = review(f, br);
    fs.writeFileSync(path.join(f.r, '.git', 'index'), 'corrupt');
    const integ = run(f, B.integrate, { '<branch>': br, '<tip>': tip });
    assert.match(integ, /^STOP: /m, integ);
    assert.doesNotMatch(integ, /APPLIED/);
    const other = `t${crypto.randomBytes(5).toString('hex')}`;
    dirs.push(`/tmp/delegate-${other}`);
    assert.match(run(f, B.reserve, { '<slug>': other }), /^STOP: /m);
    assert.ok(!fs.existsSync(`/tmp/delegate-${other}`), 'reserved over a failed status');
  });

  test(`${sh}: diff.context=0 does not break the patch`, () => {
    const f = setup(sh);
    git(f.r, 'config', 'diff.context', '0');
    const { br } = coder(f, { edit: (wt) => fs.writeFileSync(path.join(wt, 'shared'), 'line1\nTWO\nline3\n') });
    const res = land(f, br);
    assert.match(res.post, /INTEGRATED/, JSON.stringify(res));
    assert.equal(show(f.r, 'HEAD:shared'), 'line1\nTWO\nline3');
  });

  test(`${sh}: the newline scan is byte-safe in a UTF-8 locale`, () => {
    const f = setup(sh);
    const name = Buffer.from([0xff, 0x0a, 0x62]);
    const { br } = coder(f, { edit: (wt) => {
      const blob = raw(wt, ['hash-object', '-w', '--stdin'], 'n\n');
      raw(wt, ['update-index', '-z', '--index-info'], Buffer.concat([Buffer.from(`100644 ${blob} 0\t`), name, Buffer.from([0])]));
      raw(wt, ['update-index', '-z', '--skip-worktree', '--stdin'], Buffer.concat([name, Buffer.from([0])]));
      git(wt, 'commit', '-qm', 'odd', '--no-verify');
    } });
    const { out, tip } = review(f, br);
    assert.ok(tip, out);
    const integ = run(f, B.integrate, { '<branch>': br, '<tip>': tip }, f.r, { LC_ALL: 'en_US.UTF-8' });
    assert.match(integ, /^STOP: .*newline/m, integ);
  });

  test(`${sh}: transport commits and merges skip every hook`, () => {
    const f = setup(sh);
    const p = coder(f, { n: 1, edit: (wt) => fs.writeFileSync(path.join(wt, 'p.txt'), 'p\n') });
    const q = coder(f, { n: 2, commit: false, edit: (wt) => fs.writeFileSync(path.join(wt, 'q.txt'), 'q\n') });
    land(f, p.br);
    hook(f, 'prepare-commit-msg', 'exit 1');
    const { out, tip } = review(f, q.br);
    assert.ok(tip, out);
    assert.equal(show(f.r, `${tip}:q.txt`), 'q');
    assert.equal(show(f.r, `${tip}:p.txt`), 'p');
  });
}
