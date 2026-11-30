// Behaviour tests for bin/devkit-config.mjs, the run-time config resolver skills call.
// Run: node --test test/*.test.mjs
//
// Every test drives the real CLI in a throwaway directory with real git repos,
// because what skills depend on is the CLI's contract: which section it prints,
// from which file, with which exit code.
import { test, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const CLI = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'devkit-config.mjs');
const MARKER = '<!-- devkit:local — never commit -->';

// Fixtures and the CLI run with an isolated git config, so the developer's global
// excludes, hooks or commit signing can't change what a test observes.
const ISOLATED = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'devkit-config-home-')));
const GIT_ENV = {
  ...process.env,
  HOME: ISOLATED,
  XDG_CONFIG_HOME: path.join(ISOLATED, '.config'),
  GIT_CONFIG_GLOBAL: path.join(ISOLATED, 'gitconfig'),
  GIT_CONFIG_NOSYSTEM: '1',
};
fs.writeFileSync(GIT_ENV.GIT_CONFIG_GLOBAL, '');
after(() => fs.rmSync(ISOLATED, { recursive: true, force: true }));

const sandboxes = [];
afterEach(() => {
  while (sandboxes.length) fs.rmSync(sandboxes.pop(), { recursive: true, force: true });
});

function sandbox() {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'devkit-config-')));
  sandboxes.push(root);
  const home = path.join(root, 'home-config');
  fs.mkdirSync(home);
  return { root, home };
}

function write(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

function git(cwd, ...args) {
  return execFileSync('git', args, { cwd, env: GIT_ENV, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

function repo(dir, ...initArgs) {
  fs.mkdirSync(dir, { recursive: true });
  git(dir, 'init', '-q', '-b', 'main', ...initArgs);
  git(dir, 'config', 'user.email', 'test@example.com');
  git(dir, 'config', 'user.name', 'test');
  write(path.join(dir, 'README.md'), 'x\n');
  git(dir, 'add', '.');
  git(dir, 'commit', '-q', '-m', 'init');
  return dir;
}

function run(cwd, home, ...args) {
  return runCli(CLI, cwd, home, ...args);
}

function runCli(cli, cwd, home, ...args) {
  const r = spawnSync(process.execPath, [cli, ...args], {
    cwd,
    encoding: 'utf8',
    env: { ...GIT_ENV, DEVKIT_CONFIG_HOME: home },
  });
  return { code: r.status, out: r.stdout, err: r.stderr };
}

function body(out) {
  return out.split('\n').filter(l => !l.startsWith('# source:')).join('\n').trim();
}

function source(out) {
  const line = out.split('\n').find(l => l.startsWith('# source:'));
  return line && line.slice('# source:'.length).trim();
}

test('nothing configured: prints the default marker and exits 0', () => {
  const { root, home } = sandbox();
  const dir = repo(path.join(root, 'proj'));
  const r = run(dir, home, 'publish');
  assert.equal(r.code, 0);
  assert.equal(source(r.out), 'default');
  assert.equal(body(r.out), '');
});

test('user file supplies a section, with its path as the source', () => {
  const { root, home } = sandbox();
  const dir = repo(path.join(root, 'proj'));
  write(path.join(home, 'workflow.md'), '# Mine\n\n## publish\nOpen GitHub issues.\n');
  const r = run(dir, home, 'publish');
  assert.equal(r.code, 0);
  assert.equal(body(r.out), 'Open GitHub issues.');
  assert.match(source(r.out), new RegExp(`${path.join(home, 'workflow.md')}.*\\(user\\)`));
});

test('project replaces the user section wholesale; other sections still come from the user', () => {
  const { root, home } = sandbox();
  const dir = repo(path.join(root, 'proj'));
  write(path.join(home, 'workflow.md'), '## publish\nUser publish.\nSecond user line.\n\n## tracking\nUser tracking.\n');
  write(path.join(dir, '.devkit', 'workflow.md'), '## publish\nProject publish.\n');
  const publish = run(dir, home, 'publish');
  assert.equal(body(publish.out), 'Project publish.');
  assert.doesNotMatch(publish.out, /User publish|Second user line/);
  assert.match(source(publish.out), /\(project\)/);
  const tracking = run(dir, home, 'tracking');
  assert.equal(body(tracking.out), 'User tracking.');
  assert.match(source(tracking.out), /\(user\)/);
});

test('local file beats the project file', () => {
  const { root, home } = sandbox();
  const dir = repo(path.join(root, 'proj'));
  write(path.join(dir, '.devkit', 'workflow.md'), '## docs\nProject docs.\n');
  write(path.join(dir, '.devkit', 'workflow.local.md'), `${MARKER}\n## docs\nLocal docs.\n`);
  const r = run(dir, home, 'docs');
  assert.equal(body(r.out), 'Local docs.');
  assert.match(source(r.out), /\(local\)/);
});

test('a section whose body is none stops the fall-through', () => {
  const { root, home } = sandbox();
  const dir = repo(path.join(root, 'proj'));
  write(path.join(home, 'workflow.md'), '## tracking\nUse the hosted tracker.\n');
  write(path.join(dir, '.devkit', 'workflow.md'), '## tracking\nnone\n');
  const r = run(dir, home, 'tracking');
  assert.equal(r.code, 0);
  assert.equal(body(r.out), 'none');
  assert.match(source(r.out), /\(project\)/);
});

test('an empty section falls through and warns', () => {
  const { root, home } = sandbox();
  const dir = repo(path.join(root, 'proj'));
  write(path.join(home, 'workflow.md'), '## docs\nUser docs.\n');
  write(path.join(dir, '.devkit', 'workflow.md'), '## docs\n\n## publish\nP.\n');
  const r = run(dir, home, 'docs');
  assert.equal(body(r.out), 'User docs.');
  assert.match(r.err, /empty/i);
});

test('a linked worktree finds the main checkout\'s local file; its own local file wins', () => {
  const { root, home } = sandbox();
  const main = repo(path.join(root, 'proj'));
  write(path.join(main, '.devkit', 'workflow.local.md'), `${MARKER}\n## docs\nMain local.\n\n## publish\nMain local publish.\n`);
  const wt = path.join(root, 'proj-wt');
  git(main, 'worktree', 'add', '-q', '-b', 'feature', wt);
  const fromWt = run(wt, home, 'docs');
  assert.equal(body(fromWt.out), 'Main local.');
  assert.match(source(fromWt.out), /\(local, main checkout\)/);
  write(path.join(wt, '.devkit', 'workflow.local.md'), `${MARKER}\n## docs\nWorktree local.\n`);
  assert.equal(body(run(wt, home, 'docs').out), 'Worktree local.');
  assert.equal(body(run(wt, home, 'publish').out), 'Main local publish.');
});

test('works from a subdirectory of the project', () => {
  const { root, home } = sandbox();
  const dir = repo(path.join(root, 'proj'));
  write(path.join(dir, '.devkit', 'workflow.md'), '## docs\nProject docs.\n');
  const sub = path.join(dir, 'src', 'deep');
  fs.mkdirSync(sub, { recursive: true });
  assert.equal(body(run(sub, home, 'docs').out), 'Project docs.');
});

test('a symlinked project file is followed', () => {
  const { root, home } = sandbox();
  const shared = path.join(root, 'shared-docs', 'workflow.md');
  write(shared, '## docs\nShared docs repo.\n');
  const dir = repo(path.join(root, 'proj'));
  fs.mkdirSync(path.join(dir, '.devkit'));
  fs.symlinkSync(shared, path.join(dir, '.devkit', 'workflow.md'));
  assert.equal(body(run(dir, home, 'docs').out), 'Shared docs repo.');
});

test('outside any git repo, the nearest ancestor with .devkit/ is the project', () => {
  const { root, home } = sandbox();
  const dir = path.join(root, 'plain');
  write(path.join(dir, '.devkit', 'workflow.md'), '## docs\nPlain docs.\n');
  const sub = path.join(dir, 'a', 'b');
  fs.mkdirSync(sub, { recursive: true });
  assert.equal(body(run(sub, home, 'docs').out), 'Plain docs.');
});

test('unknown section argument exits 2', () => {
  const { root, home } = sandbox();
  const dir = repo(path.join(root, 'proj'));
  const r = run(dir, home, 'tracker');
  assert.equal(r.code, 2);
  assert.match(r.err, /unknown section/i);
  assert.match(r.err, /tracking/);
});

test('no arguments exits 2 with usage', () => {
  const { root, home } = sandbox();
  const r = run(repo(path.join(root, 'proj')), home);
  assert.equal(r.code, 2);
  assert.match(r.err, /usage/i);
});

test('a misspelled heading in a file warns on stderr and is not used', () => {
  const { root, home } = sandbox();
  const dir = repo(path.join(root, 'proj'));
  write(path.join(dir, '.devkit', 'workflow.md'), '## tracker\nTypo section.\n\n## docs\nD.\n');
  const r = run(dir, home, 'tracking');
  assert.equal(r.code, 0);
  assert.equal(source(r.out), 'default');
  assert.match(r.err, /tracker/);
  assert.match(r.err, /workflow\.md/);
});

test('headings inside fenced code blocks are content, not sections', () => {
  const { root, home } = sandbox();
  const dir = repo(path.join(root, 'proj'));
  write(path.join(dir, '.devkit', 'workflow.md'),
    '## publish\nTemplate:\n```markdown\n## docs\nnot a section\n```\nEnd.\n\n## docs\nReal docs.\n');
  assert.equal(body(run(dir, home, 'docs').out), 'Real docs.');
  const publish = body(run(dir, home, 'publish').out);
  assert.match(publish, /## docs\nnot a section/);
  assert.match(publish, /End\.$/);
});

test('sub-headings stay inside their section; the local marker never reaches output', () => {
  const { root, home } = sandbox();
  const dir = repo(path.join(root, 'proj'));
  write(path.join(dir, '.devkit', 'workflow.local.md'), `${MARKER}\n## review-peers\n### codex\nrun it\n### agy\nrun that\n`);
  const r = run(dir, home, 'review-peers');
  assert.equal(body(r.out), '### codex\nrun it\n### agy\nrun that');
  assert.doesNotMatch(r.out, /devkit:local/);
});

test('a duplicated heading warns and the first one wins', () => {
  const { root, home } = sandbox();
  const dir = repo(path.join(root, 'proj'));
  write(path.join(dir, '.devkit', 'workflow.md'), '## docs\nFirst.\n\n## docs\nSecond.\n');
  const r = run(dir, home, 'docs');
  assert.equal(body(r.out), 'First.');
  assert.match(r.err, /duplicate/i);
});

test('doctor fails when a local file is not git-ignored, passes once it is excluded', () => {
  const { root, home } = sandbox();
  const dir = repo(path.join(root, 'proj'));
  write(path.join(dir, '.devkit', 'workflow.local.md'), `${MARKER}\n## docs\nL.\n`);
  const bad = run(dir, home, '--doctor');
  assert.equal(bad.code, 1);
  assert.match(bad.out + bad.err, /not ignored/i);
  fs.appendFileSync(path.join(dir, '.git', 'info', 'exclude'), '.devkit/workflow.local.md\n');
  const good = run(dir, home, '--doctor');
  assert.equal(good.code, 0, good.out + good.err);
});

test('doctor fails on any marked file that is not ignored, wherever it lives', () => {
  const { root, home } = sandbox();
  const dir = repo(path.join(root, 'proj'));
  write(path.join(dir, 'docs', 'notes.md'), `${MARKER}\nprivate\n`);
  const r = run(dir, home, '--doctor');
  assert.equal(r.code, 1);
  assert.match(r.out + r.err, /docs\/notes\.md/);
});

test('doctor warns when a local file lacks the marker but does not fail for it', () => {
  const { root, home } = sandbox();
  const dir = repo(path.join(root, 'proj'));
  write(path.join(dir, '.devkit', 'workflow.local.md'), '## docs\nL.\n');
  fs.appendFileSync(path.join(dir, '.git', 'info', 'exclude'), '.devkit/workflow.local.md\n');
  const r = run(dir, home, '--doctor');
  assert.equal(r.code, 0);
  assert.match(r.out + r.err, /marker/i);
});

test('doctor reports where every section resolves from', () => {
  const { root, home } = sandbox();
  const dir = repo(path.join(root, 'proj'));
  write(path.join(home, 'workflow.md'), '## review-peers\nP.\n');
  write(path.join(dir, '.devkit', 'workflow.md'), '## docs\nD.\n');
  const r = run(dir, home, '--doctor');
  assert.equal(r.code, 0);
  assert.match(r.out, /docs\s+.*project/);
  assert.match(r.out, /review-peers\s+.*user/);
  assert.match(r.out, /publish\s+.*default/);
});

test('doctor fails on a marked project config that git would commit', () => {
  const { root, home } = sandbox();
  const dir = repo(path.join(root, 'proj'));
  write(path.join(dir, '.devkit', 'workflow.md'), `${MARKER}\n## docs\nPrivate docs.\n`);
  const r = run(dir, home, '--doctor');
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /\.devkit\/workflow\.md is marked/);
});

test('doctor finds a marked file whose name git would quote', () => {
  const { root, home } = sandbox();
  const dir = repo(path.join(root, 'proj'));
  write(path.join(dir, 'notes', 'résumé\tdraft.md'), `${MARKER}\nprivate\n`);
  const r = run(dir, home, '--doctor');
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /résumé/);
});

test('the CLI runs from a checkout path that contains a space', () => {
  const { root, home } = sandbox();
  const cli = path.join(root, 'dev kit', 'bin', 'devkit-config.mjs');
  write(cli, fs.readFileSync(CLI, 'utf8'));
  const dir = repo(path.join(root, 'proj'));
  write(path.join(dir, '.devkit', 'workflow.md'), '## docs\nSpaced.\n');
  const r = runCli(cli, dir, home, 'docs');
  assert.equal(r.code, 0, r.err);
  assert.equal(body(r.out), 'Spaced.');
});

test('a longer fence is not closed by a shorter one inside it', () => {
  const { root, home } = sandbox();
  const dir = repo(path.join(root, 'proj'));
  write(path.join(dir, '.devkit', 'workflow.md'),
    '## publish\nExample:\n````markdown\n```\n## docs\nexample only\n````\n\n## docs\nReal docs.\n');
  assert.equal(body(run(dir, home, 'docs').out), 'Real docs.');
  assert.match(body(run(dir, home, 'publish').out), /## docs\nexample only\n````$/);
});

test('a resolved section ignores an unreadable lower layer', () => {
  const { root, home } = sandbox();
  const dir = repo(path.join(root, 'proj'));
  fs.mkdirSync(path.join(home, 'workflow.md'));
  write(path.join(dir, '.devkit', 'workflow.md'), '## tracking\nnone\n');
  const r = run(dir, home, 'tracking');
  assert.equal(r.code, 0, r.err);
  assert.equal(body(r.out), 'none');
  assert.equal(run(dir, home, 'docs').code, 2, 'an unresolved section still reports the read error');
});

// git itself cannot name the main checkout of a --separate-git-dir repo from a linked
// worktree (`git worktree list` reports the git dir), so the resolver must say so.
test('a linked worktree of a separate-git-dir repo warns that the main checkout is unknown', () => {
  const { root, home } = sandbox();
  const main = repo(path.join(root, 'proj'), '--separate-git-dir', path.join(root, 'proj.git'));
  write(path.join(main, '.devkit', 'workflow.local.md'), `${MARKER}\n## docs\nMain local.\n`);
  const wt = path.join(root, 'proj-wt');
  git(main, 'worktree', 'add', '-q', '-b', 'feature', wt);
  const r = run(wt, home, 'docs');
  assert.equal(r.code, 0);
  assert.match(r.err, /main checkout/i);
  assert.match(r.err, /workflow\.local\.md/);
});

test('a line of inline code in backticks does not open a fence', () => {
  const { root, home } = sandbox();
  const dir = repo(path.join(root, 'proj'));
  write(path.join(dir, '.devkit', 'workflow.md'), '## publish\n```gh issue create``` per slice.\n\n## docs\nReal docs.\n');
  assert.equal(body(run(dir, home, 'docs').out), 'Real docs.');
});

test('a marker line inside fenced code is content and is kept', () => {
  const { root, home } = sandbox();
  const dir = repo(path.join(root, 'proj'));
  write(path.join(dir, '.devkit', 'workflow.md'), `## docs\nStart local files with:\n\`\`\`\n${MARKER}\n\`\`\`\n`);
  assert.match(body(run(dir, home, 'docs').out), /devkit:local/);
});

test('doctor tells you to untrack a committed local file', () => {
  const { root, home } = sandbox();
  const dir = repo(path.join(root, 'proj'));
  write(path.join(dir, '.devkit', 'workflow.local.md'), `${MARKER}\n## docs\nL.\n`);
  git(dir, 'add', '.devkit/workflow.local.md');
  git(dir, 'commit', '-q', '-m', 'oops');
  fs.appendFileSync(path.join(dir, '.git', 'info', 'exclude'), '.devkit/workflow.local.md\n');
  const r = run(dir, home, '--doctor');
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /git rm --cached/);
});
