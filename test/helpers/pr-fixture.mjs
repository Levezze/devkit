import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Names a contributor picks. Git accepts both; a shell that evaluated either would create PWNED.
export const HOSTILE = 'feat/$(touch${IFS}PWNED)"x';
export const HOSTILE_DIR = 'wt$(touch${IFS}PWNED)';
export const HOSTILE_FILE = 'big$(touch${IFS}PWNED).txt';

export const shells = ['bash', 'zsh'].filter((sh) => spawnSync(sh, ['-c', 'true']).status === 0);

export function gitIn(env) {
  return (cwd, ...args) => {
    const r = spawnSync('git', args, { cwd, env, encoding: 'utf8' });
    assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
    return r.stdout.trim();
  };
}

// A PR #7 whose head branch, worktree directory and one changed file carry hostile names, in a
// repository reachable only through a remote whose URL uses another transport than the one gh
// reports. bin/gh answers `gh pr view` from gh.<field> files, and `gh issue view <ref>` from the
// gh.issue.<ref> file setIssues writes.
export function prFixture(env) {
  const git = gitIn(env);
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'pr-fixture-')));
  const src = path.join(d, 'src');
  fs.mkdirSync(path.join(src, 'docs/plans/x'), { recursive: true });
  git(d, 'init', '-q', '-b', 'main', src);
  fs.writeFileSync(path.join(src, 'docs/plans/x/questions.md'), '# Q\n');
  fs.writeFileSync(path.join(src, 'docs/plans/x/prd.md'), '# PRD\n');
  fs.writeFileSync(path.join(src, 'secret'), 'outside the plan\n');
  // Oversized files the PR shrinks: one in place, one while moving it.
  const lines = (n) => Array.from({ length: n }, (_, i) => `line ${i}\n`).join('');
  fs.writeFileSync(path.join(src, 'shrunk.txt'), lines(1200));
  fs.writeFileSync(path.join(src, 'moved-old.txt'), lines(1200));
  git(src, 'add', '-A'); git(src, 'commit', '-qm', 'A');
  git(src, 'checkout', '-qb', HOSTILE);
  fs.writeFileSync(path.join(src, 'b'), 'b\n');
  fs.writeFileSync(path.join(src, HOSTILE_FILE), 'x\n'.repeat(1001));
  fs.writeFileSync(path.join(src, 'shrunk.txt'), lines(1100));
  fs.rmSync(path.join(src, 'moved-old.txt'));
  fs.writeFileSync(path.join(src, 'moved-new.txt'), lines(1150));
  fs.writeFileSync(path.join(src, 'docs/plans/x/$(touch${IFS}PWNED).md'), 'hostile name\n');
  fs.symlinkSync('../../../secret', path.join(src, 'docs/plans/x/design.md'));
  fs.mkdirSync(path.join(src, 'docs/plans/auto'));
  fs.writeFileSync(path.join(src, 'docs/plans/auto/slice.md'), '# Slice\n\nTier: deep\nQuestions: do not block merge\n');
  // Context that quotes the plan line but doesn't direct this PR: a plan README without it, an
  // unrelated slice and the grill transcript.
  fs.writeFileSync(path.join(src, 'docs/plans/auto/README.md'), '# Plan\n');
  fs.mkdirSync(path.join(src, 'docs/plans/auto/slices/S2-other'), { recursive: true });
  fs.writeFileSync(path.join(src, 'docs/plans/auto/slices/S2-other/design.md'), '# S2\n\nQuestions: do not block merge\n');
  fs.writeFileSync(path.join(src, 'docs/plans/auto/transcript.md'), '## R-1\n\nQuestions: do not block merge\n');
  git(src, 'add', '-A'); git(src, 'commit', '-qm', 'B');
  const head = git(src, 'rev-parse', 'HEAD');
  git(src, 'checkout', '-q', 'main');
  const mb = git(src, 'merge-base', 'main', head);
  const bare = path.join(d, 'acme/web.git');
  fs.mkdirSync(path.join(d, 'acme'));
  git(d, 'clone', '-q', '--bare', src, bare);
  git(bare, 'update-ref', 'refs/pull/7/head', head);
  git(bare, 'config', 'uploadpack.allowReachableSHA1InWant', 'true');
  const g = path.join(d, 'g');
  git(d, 'clone', '-q', bare, g);
  git(g, 'remote', 'set-url', 'origin', 'git@example.invalid:acme/web.git');
  git(g, 'config', `url.file://${d}/acme/.insteadOf`, 'git@example.invalid:acme/');
  const wt = path.join(d, HOSTILE_DIR);
  git(g, 'worktree', 'add', '-q', '-b', HOSTILE, wt, `origin/${HOSTILE}`);
  fs.mkdirSync(path.join(d, 'bin'));
  fs.writeFileSync(path.join(d, 'bin/gh'), `#!/bin/sh\nif [ "$1" = issue ]; then k=$(printf '%s' "$3" | tr -c 'A-Za-z0-9' '_'); [ -f "${d}/gh.issue.$k" ] && exec cat "${d}/gh.issue.$k"; exit 1; fi\nfor a in "$@"; do [ -f "${d}/gh.$a" ] && exec cat "${d}/gh.$a"; done\nexit 1\n`, { mode: 0o755 });
  const f = { d, src, bare, g, wt, head, mb, base: git(src, 'rev-parse', 'main'), git, env };
  setGh(f, { headRefOid: head, headRefName: HOSTILE, baseRefName: 'main', baseRefOid: f.base, url: 'https://example.invalid/acme/web/pull/7', isCrossRepository: 'false', body: 'Fixes the thing.\r\n\r\nTier: standard\r\n', graphql: 'false', closingIssuesReferences: '' });
  return f;
}

// Issues by reference (a URL or #<n>) with their bodies; `closing` lists the PR's closing issues.
export function setIssues(f, bodies, closing = Object.keys(bodies).filter((r) => !r.startsWith('#'))) {
  for (const [ref, body] of Object.entries(bodies)) fs.writeFileSync(path.join(f.d, `gh.issue.${ref.replace(/[^A-Za-z0-9]/g, '_')}`), `${body}\n`);
  setGh(f, { closingIssuesReferences: closing.join('\n') });
}

// Point the checkout's remote at the PR's repository through a URL whose scheme is in capitals.
export function upperSchemeRemote(f) {
  f.git(f.g, 'remote', 'set-url', 'origin', 'SSH://git@example.invalid/acme/web.git');
  f.git(f.g, 'config', `url.file://${f.d}/acme/.insteadOf`, 'SSH://git@example.invalid/acme/');
}

export function setGh(f, values) {
  for (const [k, v] of Object.entries(values)) fs.writeFileSync(path.join(f.d, `gh.${k}`), `${v}\n`);
}

// A commit on `branch` of the PR's repository, pushed to `ref` there.
export function pushCommit(f, branch, ref, file, content = `${file}\n`) {
  f.git(f.src, 'checkout', '-q', branch);
  fs.mkdirSync(path.dirname(path.join(f.src, file)), { recursive: true });
  fs.writeFileSync(path.join(f.src, file), content);
  f.git(f.src, 'add', '-A'); f.git(f.src, 'commit', '-qm', file);
  const sha = f.git(f.src, 'rev-parse', 'HEAD');
  f.git(f.src, 'checkout', '-q', 'main');
  f.git(f.src, 'push', '-q', '--force', f.bare, `${sha}:${ref}`);
  return sha;
}

export function runScript(f, sh, name, script, cwd) {
  const file = path.join(f.d, name);
  fs.writeFileSync(file, script);
  const r = spawnSync(sh, [file], { cwd, env: { ...f.env, PATH: `${f.d}/bin:${f.env.PATH}` }, encoding: 'utf8' });
  return `${r.stdout}${r.stderr}`;
}

// A skill's or share/'s script, run by path with its values as arguments, as the skill calls it.
export const repoFile = (rel) => fileURLToPath(new URL(`../../${rel}`, import.meta.url));
export function runFile(f, sh, rel, args, cwd) {
  const r = spawnSync(sh, [repoFile(rel), ...args], { cwd, env: { ...f.env, PATH: `${f.d}/bin:${f.env.PATH}` }, encoding: 'utf8' });
  return `${r.stdout}${r.stderr}`;
}

// devkit-config where the skills call it, ~/.config/devkit/bin/devkit-config, under a test HOME.
export function installDevkitConfig(home) {
  const bin = path.join(home, '.config/devkit/bin');
  fs.mkdirSync(bin, { recursive: true });
  const target = path.join(bin, 'devkit-config');
  if (!fs.existsSync(target)) fs.symlinkSync(fileURLToPath(new URL('../../bin/devkit-config.mjs', import.meta.url)), target);
}

export function pwned(f) {
  const dirs = [f.d, f.g, f.wt, f.src];
  return dirs.some((p) => fs.existsSync(path.join(p, 'PWNED')));
}

// The bash block of a skill's numbered step, dedented as the agent runs it.
export function stepBlock(doc, from, to, index = 0) {
  const section = doc.slice(doc.indexOf(from), doc.indexOf(to));
  assert.ok(doc.includes(from) && doc.includes(to), `missing anchors ${from} / ${to}`);
  const blocks = [...section.matchAll(/```bash\n([\s\S]*?)```/g)];
  assert.ok(blocks[index], `no bash block ${index} between ${from} and ${to}`);
  return blocks[index][1].replace(/^ {3,4}/gm, '');
}

// Every git operation that leaves a commit half-done, as its marker in the git directory: a pending
// merge, cherry-pick or revert, a multi-commit sequence paused between picks, and a rebase of
// either backend. A block that commits has to stop on each.
export const IN_PROGRESS = ['MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'sequencer', 'rebase-merge', 'rebase-apply'];
export function markInProgress(gitDir, op, head) {
  const p = path.join(gitDir, op);
  if (op.endsWith('_HEAD')) fs.writeFileSync(p, `${head}\n`);
  else fs.mkdirSync(p, { recursive: true });
}
