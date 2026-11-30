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

// Launch lines and liveness checks, filled the way PEERS.md says: the preamble loads the
// checkout and commits from <run>/pr/, and those placeholders become variable references.
import os from 'node:os';
import path from 'node:path';
import { after } from 'node:test';

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'peers-')));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const shells = ['bash', 'zsh'].filter((sh) => spawnSync(sh, ['-c', 'true']).status === 0);
const HEAD = 'a'.repeat(40);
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

function world(sh, name) {
  const d = fs.mkdtempSync(path.join(tmp, `${sh}-${name}-`));
  const wt = path.join(d, 'wt$(touch${IFS}PWNED)');
  const run = path.join(d, 'run');
  fs.mkdirSync(wt); fs.mkdirSync(path.join(run, 'pr'), { recursive: true });
  for (const [k, v] of Object.entries({ WT: wt, BASE_OID: BASE, HEAD_OID: HEAD })) fs.writeFileSync(path.join(run, 'pr', k), `${v}\n`);
  fs.mkdirSync(path.join(d, 'bin'));
  for (const cli of ['codex', 'agy']) {
    fs.writeFileSync(path.join(d, 'bin', cli), `#!/bin/sh\nprintf '%s\\n' "$@" > "${d}/args"\npwd > "${d}/cwd"\n`, { mode: 0o755 });
  }
  const values = { '<output-file>': path.join(run, `${name}.md`), '<rubric>': path.join(run, 'rubric.md'), '<intent>': `${run}/intent.md,${run}/rules.md` };
  const exec = (block) => {
    const r = spawnSync(sh, ['-c', filler()(block, run, values)], { env: { ...process.env, PATH: `${d}/bin:${process.env.PATH}` }, encoding: 'utf8' });
    return `${r.stdout}${r.stderr}`;
  };
  return { d, wt, run, out: values['<output-file>'], exec, pwned: () => fs.existsSync(path.join(d, 'PWNED')) || fs.existsSync(path.join(wt, 'PWNED')) };
}

for (const sh of shells) {
  test(`${sh}: the codex launch line takes a hostile checkout path as data`, () => {
    const w = world(sh, 'codex');
    const [launch] = peerBlocks('codex');
    w.exec(launch);
    const args = fs.readFileSync(path.join(w.d, 'args'), 'utf8').split('\n');
    assert.equal(args[args.indexOf('-C') + 1], w.wt);
    assert.equal(args[args.indexOf('--base') + 1], BASE);
    assert.equal(fs.readFileSync(path.join(w.d, 'cwd'), 'utf8').trim(), w.wt);
    assert.ok(!w.pwned(), 'the checkout path ran as shell');
  });

  test(`${sh}: the agy launch line takes a hostile checkout path as data`, () => {
    const w = world(sh, 'agy');
    const [launch] = peerBlocks('agy');
    w.exec(launch);
    assert.match(fs.readFileSync(path.join(w.d, 'args'), 'utf8'), new RegExp(`against ${BASE}`));
    assert.ok(!w.pwned(), 'the checkout path ran as shell');
  });

  test(`${sh}: codex liveness reads the final message after the last codex line and the workdir`, () => {
    const w = world(sh, 'codex');
    const check = peerBlocks('codex')[1];
    const transcript = (wd, tail) => fs.writeFileSync(w.out, `workdir: ${wd}\ncodex\nearlier message\ncodex\n${tail}\ndevkit-exit: 0\n`);
    transcript(w.wt, '\nThe change looks fine. [P2] x');
    assert.equal(w.exec(check), '');
    transcript(w.wt, '\n');
    assert.match(w.exec(check), /dead: no final message after the last codex line/);
    transcript(w.d, 'review');
    assert.match(w.exec(check), /dead: wrong or missing workdir/);
    assert.ok(!w.pwned());
  });

  test(`${sh}: codex liveness counts an interrupted review as dead`, () => {
    const w = world(sh, 'codex');
    const check = peerBlocks('codex')[1];
    fs.writeFileSync(w.out, `workdir: ${w.wt}\ncodex\n\nReview was interrupted. Please re-run.\ndevkit-exit: 0\n`);
    assert.match(w.exec(check), /dead: interrupted/);
  });

  for (const name of ['codex', 'agy']) {
    test(`${sh}: ${name} liveness counts a nonzero exit as dead, whatever the transcript says`, () => {
      const w = world(sh, name);
      const check = peerBlocks(name)[1];
      const body = name === 'codex' ? `workdir: ${w.wt}\ncodex\nThe change looks fine.\n` : `Reviewed HEAD: ${HEAD}\nVerdict: PASS\n`;
      fs.writeFileSync(w.out, `${body}devkit-exit: 0\n`);
      assert.equal(w.exec(check), '', 'the same transcript with exit 0 is live');
      fs.writeFileSync(w.out, `${body}devkit-exit: 1\n`);
      assert.match(w.exec(check), /dead: devkit-exit: 1/);
    });
  }

  test(`${sh}: agy liveness reads the first Reviewed HEAD line`, () => {
    const w = world(sh, 'agy');
    const check = peerBlocks('agy')[1];
    fs.writeFileSync(w.out, `**Reviewed HEAD:** ${HEAD}\nbody\nReviewed HEAD: ${BASE}\nVerdict: PASS\ndevkit-exit: 0\n`);
    assert.equal(w.exec(check), '');
    fs.writeFileSync(w.out, `Reviewed HEAD: ${BASE}\nVerdict: PASS\ndevkit-exit: 0\n`);
    assert.match(w.exec(check), /dead: Reviewed HEAD is not/);
  });
}
