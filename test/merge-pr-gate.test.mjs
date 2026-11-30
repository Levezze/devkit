import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const skill = fs.readFileSync(new URL('../skills/merge-pr/SKILL.md', import.meta.url), 'utf8');
const review = fs.readFileSync(process.env.PR_REVIEW_SKILL || new URL('../skills/pr-review/SKILL.md', import.meta.url), 'utf8');

// The documented gate block, run as an agent runs it: one shell call with <N> and <final.md> filled in.
function gateScript(finalMd) {
  const section = skill.slice(skill.indexOf('**Review passed on this head.**'), skill.indexOf('4. **Local production-build gate'));
  const blocks = [...section.matchAll(/```bash\n([\s\S]*?)```/g)];
  assert.equal(blocks.length, 1, 'the gate is one block');
  return blocks[0][1].replace(/^ {3}/gm, '').replaceAll('<N>', '7').replaceAll('<final.md>', finalMd);
}

const HOSTILE = 'feat/$(touch${IFS}PWNED)"x';
const env = {
  ...process.env,
  GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.com',
  GIT_TERMINAL_PROMPT: '0', GIT_CONFIG_NOSYSTEM: '1',
};

function git(cwd, ...args) {
  const r = spawnSync('git', args, { cwd, env, encoding: 'utf8' });
  assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout.trim();
}

function fixture() {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'merge-gate-')));
  const src = path.join(d, 'src');
  fs.mkdirSync(path.join(src, 'docs/plans/x'), { recursive: true });
  git(d, 'init', '-q', '-b', 'main', src);
  fs.writeFileSync(path.join(src, 'docs/plans/x/questions.md'), '# Q\n');
  git(src, 'add', '-A'); git(src, 'commit', '-qm', 'A');
  git(src, 'checkout', '-qb', HOSTILE);
  fs.writeFileSync(path.join(src, 'b'), 'b\n');
  git(src, 'add', '-A'); git(src, 'commit', '-qm', 'B');
  const head = git(src, 'rev-parse', 'HEAD');
  git(src, 'checkout', '-q', 'main');
  const mb = git(src, 'merge-base', 'main', head);
  // The PR's repository is reachable only through a remote whose URL uses another transport
  // than the one gh reports, so the gate passes only if it fetches through that remote.
  fs.mkdirSync(path.join(d, 'acme'));
  git(d, 'clone', '-q', '--bare', src, path.join(d, 'acme/web.git'));
  git(path.join(d, 'acme/web.git'), 'update-ref', 'refs/pull/7/head', head);
  git(path.join(d, 'acme/web.git'), 'config', 'uploadpack.allowReachableSHA1InWant', 'true');
  const g = path.join(d, 'g');
  git(d, 'clone', '-q', path.join(d, 'acme/web.git'), g);
  git(g, 'remote', 'set-url', 'origin', 'git@example.invalid:acme/web.git');
  git(g, 'config', `url.file://${d}/acme/.insteadOf`, 'git@example.invalid:acme/');
  git(g, 'worktree', 'add', '-q', '-b', HOSTILE, path.join(d, 'wt'), `origin/${HOSTILE}`);
  const values = { headRefOid: head, headRefName: HOSTILE, baseRefName: 'main', baseRefOid: git(src, 'rev-parse', 'main'), url: 'https://example.invalid/acme/web/pull/7', isCrossRepository: 'false' };
  fs.mkdirSync(path.join(d, 'bin'));
  for (const [k, v] of Object.entries(values)) fs.writeFileSync(path.join(d, `gh.${k}`), `${v}\n`);
  fs.writeFileSync(path.join(d, 'bin/gh'), `#!/bin/sh\nfor a in "$@"; do [ -f "${d}/gh.$a" ] && exec cat "${d}/gh.$a"; done\nexit 1\n`, { mode: 0o755 });
  const finalMd = path.join(d, 'final.md');
  fs.writeFileSync(finalMd, `PR #7 — Review\n\nVerdict: PASS\n\nReviewed head: ${head}\n\nBase: main @ ${mb}\n\nQuestions file: none\n`);
  return { d, g, wt: path.join(d, 'wt'), head, finalMd };
}

const shells = ['bash', 'zsh'].filter((sh) => spawnSync(sh, ['-c', 'true']).status === 0);

function runGate(f, sh) {
  const script = path.join(f.d, 'gate.sh');
  fs.writeFileSync(script, gateScript(f.finalMd));
  const r = spawnSync(sh, [script], { cwd: f.g, env: { ...env, PATH: `${f.d}/bin:${env.PATH}` }, encoding: 'utf8' });
  return `${r.stdout}${r.stderr}`;
}

function pwned(f) {
  return ['', 'g', 'wt'].some((p) => fs.existsSync(path.join(f.d, p, 'PWNED')));
}

for (const sh of shells) {
  test(`${sh}: a hostile branch name is data, and the PR repo is fetched through its matching remote`, () => {
    const f = fixture();
    const out = runGate(f, sh);
    assert.match(out, new RegExp(`accepted head: ${f.head}`), out);
    assert.doesNotMatch(out, /STOP/, out);
    assert.ok(!pwned(f), 'the branch name ran as shell');
  });

  test(`${sh}: a checkout found only by its hostile branch name is still checked`, () => {
    const f = fixture();
    fs.appendFileSync(path.join(f.wt, 'docs/plans/x/questions.md'), '\n## From pr-review — PR #7, 2026-11-30\n- q\n');
    git(f.wt, 'commit', '-qam', 'local questions'); // HEAD is now neither the PR head nor the reviewed head
    const out = runGate(f, sh);
    assert.match(out, /STOP: unlanded review questions in .*\/wt/, out);
    assert.doesNotMatch(out, /accepted head/, out);
    assert.ok(!pwned(f), 'the branch name ran as shell');
  });
}

// pr-review step 0, run as one call with <pr>, <run> and <worktree> filled in.
function setupScript(run, wt) {
  const section = review.slice(review.indexOf('0. **Set up.**'), review.indexOf('1. **Intent sources.**'));
  const block = section.match(/```bash\n([\s\S]*?)```/)[1];
  return block.replace(/^ {3}/gm, '').replaceAll('<pr>', '7').replaceAll('<run>', run).replaceAll('<worktree>', wt);
}

for (const sh of shells) {
  test(`${sh}: pr-review step 0 keeps a hostile branch name as data and saves it for later blocks`, () => {
    const f = fixture();
    const run = path.join(f.d, 'run');
    fs.mkdirSync(run);
    const script = path.join(f.d, 'setup.sh');
    fs.writeFileSync(script, setupScript(run, f.wt));
    const r = spawnSync(sh, [script], { cwd: f.wt, env: { ...env, PATH: `${f.d}/bin:${env.PATH}` }, encoding: 'utf8' });
    const out = `${r.stdout}${r.stderr}`;
    assert.doesNotMatch(out, /STOP/, out);
    assert.equal(fs.readFileSync(path.join(run, 'pr/HEAD_REF'), 'utf8'), `${HOSTILE}\n`);
    assert.equal(fs.readFileSync(path.join(run, 'pr/HEAD_OID'), 'utf8'), `${f.head}\n`);
    assert.ok(!pwned(f), 'the branch name ran as shell');
  });
}
