import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';

const peers = fs.readFileSync(new URL('../skills/pr-review/PEERS.md', import.meta.url), 'utf8');

// The documented check, run as the shell runs it, so the doc and the test can't drift apart.
function verdictCheck() {
  const m = peers.match(/^grep -q -E '([^']+)' "\$f" \|\| echo "dead: no verdict line"$/m);
  assert.ok(m, 'PEERS.md has a verdict grep');
  return m[1];
}

function matches(line) {
  return spawnSync('grep', ['-q', '-E', verdictCheck()], { input: `${line}\n` }).status === 0;
}

test('the verdict check accepts a bare verdict and the rubric form with a basis', () => {
  for (const line of [
    'Verdict: PASS',
    '**Verdict:** FAIL',
    '## Verdict: PASS.',
    'Verdict: PASS — no blocking findings',
    'Verdict: FAIL - two P1s in the resolver',
    '**Verdict:** **FAIL** — see P1',
  ]) assert.ok(matches(line), line);
});

test('the verdict check rejects the unfilled template and near misses', () => {
  for (const line of [
    'Verdict: PASS | FAIL',
    'Verdict: PASS | FAIL — <basis in one line>',
    'Verdict: FAILED',
    'Verdict: PASSABLE',
    'Verdict: PASS -',
    'Verdict: PASS—glued',
  ]) assert.ok(!matches(line), line);
});

test('every launch line puts the exit sentinel on a line of its own', () => {
  const launches = peers.split('\n').filter((l) => l.includes('devkit-exit:') && l.includes('>> "<output-file>"'));
  assert.ok(launches.length >= 2, 'codex and agy launch lines');
  for (const l of launches) assert.match(l, /; printf '\\ndevkit-exit: %s\\n' "\$\?" >> "<output-file>"$/);
});

// A touched path comes from the PR, so a peer reads the copies pr-review made, never a path it pastes.
test('every launch line hands the peer the touched-file copies and pastes no touched path', () => {
  for (const name of ['codex', 'agy']) assert.match(peerBlocks(name)[0], /<files>/, name);
  assert.doesNotMatch(peers, /<path>/);
  assert.match(peers, /^\| `<files>` \|/m);
});

test('the rubric never puts a touched path inside double quotes in a command', () => {
  const rubric = fs.readFileSync(new URL('../skills/adversarial-reviewer/SKILL.md', import.meta.url), 'utf8');
  const section = rubric.slice(rubric.indexOf('## Reading touched files'), rubric.indexOf('## Procedure'));
  assert.doesNotMatch(section, /"[^"\n]*<path>[^"\n]*"/);
  assert.match(section, /<files>|index/);
});

// Launch lines and liveness checks, filled the way PEERS.md says: the preamble loads the
// checkout and commits from <run>/pr/, and those placeholders become variable references.
import os from 'node:os';
import path from 'node:path';
import { after } from 'node:test';
import { isolatedGitEnv } from './helpers/git-env.mjs';
import { gitIn } from './helpers/pr-fixture.mjs';

const isolated = isolatedGitEnv('peers-home-');
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'peers-')));
after(() => { fs.rmSync(tmp, { recursive: true, force: true }); isolated.cleanup(); });
const git = gitIn(isolated.env);
const shells = ['bash', 'zsh'].filter((sh) => spawnSync(sh, ['-c', 'true']).status === 0);
const BASE = 'b'.repeat(40);

function filler() {
  const section = peers.slice(peers.indexOf('## Placeholders'), peers.indexOf('## codex'));
  const preamble = section.match(/```bash\n([\s\S]*?)```/);
  assert.ok(preamble, 'PEERS.md has a preamble block');
  const vars = Object.fromEntries([...section.matchAll(/^\| `(<[\w-]+>)` \| `(\$\w+)`/gm)].map((m) => [m[1], m[2]]));
  assert.deepEqual(Object.keys(vars).sort(), ['<base>', '<head>', '<worktree>']);
  return (block, run, values) => {
    let s = preamble[1].replaceAll('<run>', run) + block;
    for (const [k, v] of Object.entries(vars)) s = s.replaceAll(k, v);
    for (const [k, v] of Object.entries(values)) s = s.replaceAll(k, v);
    return s;
  };
}

function peerBlocks(name) {
  const section = peers.slice(peers.indexOf(`## ${name}`), name === 'codex' ? peers.indexOf('## agy') : peers.indexOf('## Why a run died'));
  return [...section.matchAll(/```bash\n([\s\S]*?)```/g)].map((m) => m[1]);
}

// A checkout with a hostile directory name holding the PR head, one commit past its parent. The
// stub CLIs record their arguments, their working directory and the commit it holds; with
// MOVE_LIVE set, the stub first moves the live checkout, as a branch switch mid-review would.
function world(sh, name) {
  const d = fs.mkdtempSync(path.join(tmp, `${sh}-${name}-`));
  const wt = path.join(d, 'wt$(touch${IFS}PWNED)');
  const run = path.join(d, 'run');
  git(d, 'init', '-q', '-b', 'main', wt);
  for (const c of ['one', 'two']) { fs.writeFileSync(path.join(wt, c), `${c}\n`); git(wt, 'add', '-A'); git(wt, 'commit', '-qm', c); }
  const head = git(wt, 'rev-parse', 'HEAD');
  fs.mkdirSync(path.join(run, 'pr'), { recursive: true });
  for (const [k, v] of Object.entries({ WT: wt, BASE_OID: BASE, HEAD_OID: head })) fs.writeFileSync(path.join(run, 'pr', k), `${v}\n`);
  fs.mkdirSync(path.join(d, 'bin'));
  for (const cli of ['codex', 'agy']) {
    fs.writeFileSync(path.join(d, 'bin', cli), `#!/bin/sh\n[ -z "$MOVE_LIVE" ] || git -C "$MOVE_LIVE" checkout -q --detach HEAD~1\nprintf '%s\\n' "$@" > "${d}/args"\npwd > "${d}/cwd"\ngit rev-parse HEAD > "${d}/seen"\nprintf 'workdir: %s\\ncodex\\nThe change looks fine.\\n' "$(pwd)"\n`, { mode: 0o755 });
  }
  const snapshot = path.join(run, `${name}-head`);
  const values = { '<output-file>': path.join(run, `${name}.md`), '<rubric>': path.join(run, 'rubric.md'), '<intent>': `${run}/intent.md,${run}/rules.md`, '<snapshot>': snapshot, '<files>': path.join(run, 'head/index') };
  const exec = (block, env = {}) => {
    const r = spawnSync(sh, ['-c', filler()(block, run, values)], { env: { ...isolated.env, ...env, PATH: `${d}/bin:${isolated.env.PATH}` }, encoding: 'utf8' });
    return `${r.stdout}${r.stderr}`;
  };
  // The snapshot as the codex launch line leaves it, for liveness checks run on a hand-written transcript.
  const snap = () => { if (!fs.existsSync(snapshot)) git(wt, 'worktree', 'add', '-q', '--detach', snapshot, head); return snapshot; };
  return { d, wt, run, head, snapshot, snap, out: values['<output-file>'], exec, pwned: () => fs.existsSync(path.join(d, 'PWNED')) || fs.existsSync(path.join(wt, 'PWNED')) };
}

for (const sh of shells) {
  test(`${sh}: the codex launch line reviews a snapshot of the head and takes a hostile checkout path as data`, () => {
    const w = world(sh, 'codex');
    const [launch] = peerBlocks('codex');
    w.exec(launch);
    const args = fs.readFileSync(path.join(w.d, 'args'), 'utf8').split('\n');
    assert.equal(args[args.indexOf('-C') + 1], w.snapshot);
    assert.equal(args[args.indexOf('--base') + 1], BASE);
    assert.equal(fs.readFileSync(path.join(w.d, 'cwd'), 'utf8').trim(), w.snapshot);
    assert.ok(!w.pwned(), 'the checkout path ran as shell');
  });

  // The checkout under review is shared: a branch switch there during the review must not change
  // what codex reads, and the check afterwards counts the run and removes the snapshot.
  test(`${sh}: codex reads the head even when the live checkout moves mid-review`, () => {
    const w = world(sh, 'codex');
    const [launch, check] = peerBlocks('codex');
    w.exec(launch, { MOVE_LIVE: w.wt });
    assert.notEqual(git(w.wt, 'rev-parse', 'HEAD'), w.head, 'the live checkout moved');
    assert.equal(fs.readFileSync(path.join(w.d, 'seen'), 'utf8').trim(), w.head);
    assert.equal(w.exec(check), '');
    assert.ok(!fs.existsSync(w.snapshot), 'the check removes the snapshot');
    assert.doesNotMatch(git(w.wt, 'worktree', 'list', '--porcelain'), /codex-head/);
  });

  test(`${sh}: a codex launch that cannot make its snapshot is a dead run`, () => {
    const w = world(sh, 'codex');
    const [launch, check] = peerBlocks('codex');
    fs.writeFileSync(w.snapshot, 'in the way\n');
    w.exec(launch);
    assert.ok(!fs.existsSync(path.join(w.d, 'args')), 'codex never ran');
    assert.match(w.exec(check), /dead: devkit-exit: [1-9]/);
  });

  test(`${sh}: codex liveness reads the final message after the last codex line and the workdir`, () => {
    const w = world(sh, 'codex');
    const check = peerBlocks('codex')[1];
    const transcript = (wd, tail) => fs.writeFileSync(w.out, `workdir: ${wd}\ncodex\nearlier message\ncodex\n${tail}\ndevkit-exit: 0\n`);
    transcript(w.snap(), '\nThe change looks fine. [P2] x');
    assert.equal(w.exec(check), '');
    transcript(w.snap(), '\n');
    assert.match(w.exec(check), /dead: no final message after the last codex line/);
    transcript(w.wt, 'review');
    w.snap();
    assert.match(w.exec(check), /dead: wrong or missing workdir/);
    assert.ok(!w.pwned());
  });

  test(`${sh}: codex liveness counts a snapshot that left the head as dead`, () => {
    const w = world(sh, 'codex');
    const check = peerBlocks('codex')[1];
    fs.writeFileSync(w.out, `workdir: ${w.snap()}\ncodex\nThe change looks fine.\ndevkit-exit: 0\n`);
    git(w.snapshot, 'checkout', '-q', '--detach', 'HEAD~1');
    assert.match(w.exec(check), /dead: the snapshot is not at /);
  });

  test(`${sh}: codex liveness counts an interrupted review as dead`, () => {
    const w = world(sh, 'codex');
    const check = peerBlocks('codex')[1];
    fs.writeFileSync(w.out, `workdir: ${w.snap()}\ncodex\n\nReview was interrupted. Please re-run.\ndevkit-exit: 0\n`);
    assert.match(w.exec(check), /dead: interrupted/);
  });

  for (const name of ['codex', 'agy']) {
    test(`${sh}: ${name} liveness counts a nonzero exit as dead, whatever the transcript says`, () => {
      const w = world(sh, name);
      const check = peerBlocks(name)[1];
      const body = () => (name === 'codex' ? `workdir: ${w.snap()}\ncodex\nThe change looks fine.\n` : `Reviewed HEAD: ${w.head}\nVerdict: PASS\n`);
      fs.writeFileSync(w.out, `${body()}devkit-exit: 0\n`);
      assert.equal(w.exec(check), '', 'the same transcript with exit 0 is live');
      fs.writeFileSync(w.out, `${body()}devkit-exit: 1\n`);
      assert.match(w.exec(check), /dead: devkit-exit: 1/);
    });
  }

  test(`${sh}: the agy launch line takes a hostile checkout path as data`, () => {
    const w = world(sh, 'agy');
    const [launch] = peerBlocks('agy');
    w.exec(launch);
    assert.match(fs.readFileSync(path.join(w.d, 'args'), 'utf8'), new RegExp(`against ${BASE}`));
    assert.ok(!w.pwned(), 'the checkout path ran as shell');
  });

  test(`${sh}: agy liveness reads the first Reviewed HEAD line`, () => {
    const w = world(sh, 'agy');
    const check = peerBlocks('agy')[1];
    fs.writeFileSync(w.out, `**Reviewed HEAD:** ${w.head}\nbody\nReviewed HEAD: ${BASE}\nVerdict: PASS\ndevkit-exit: 0\n`);
    assert.equal(w.exec(check), '');
    fs.writeFileSync(w.out, `Reviewed HEAD: ${BASE}\nVerdict: PASS\ndevkit-exit: 0\n`);
    assert.match(w.exec(check), /dead: Reviewed HEAD is not/);
  });
}
