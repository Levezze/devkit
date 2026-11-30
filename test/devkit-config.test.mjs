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
// Repository overrides from the caller (GIT_DIR, GIT_WORK_TREE, GIT_INDEX_FILE, ...) would
// redirect fixture commits into a real repo, so none are inherited.
const INHERITED = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
const GIT_ENV = {
  ...INHERITED,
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

test('links is a known section: resolved from the user layer, no doctor warning', () => {
  const { root, home } = sandbox();
  const dir = repo(path.join(root, 'proj'));
  write(path.join(home, 'workflow.md'), '## links\nshare: https://docs.example/<team-wiki>/\n');
  const r = run(dir, home, 'links');
  assert.equal(r.code, 0);
  assert.equal(body(r.out), 'share: https://docs.example/<team-wiki>/');
  assert.match(source(r.out), /\(user\)/);
  assert.doesNotMatch(run(dir, home, '--doctor').out + run(dir, home, '--doctor').err, /unknown section "## links"/);
});

test('links is machine-only: a committed project rule never overrides a personal one', () => {
  const { root, home } = sandbox();
  const dir = repo(path.join(root, 'proj'));
  write(path.join(home, 'workflow.md'), '## links\nprivate: https://docs.example/\n');
  write(path.join(dir, '.devkit', 'workflow.md'), '## links\nshare: https://docs.example/\n');
  const r = run(dir, home, 'links');
  assert.equal(body(r.out), 'private: https://docs.example/');
  assert.match(source(r.out), /\(user\)/);
});

test('links in the project layer alone resolves to the default, and doctor says it is ignored', () => {
  const { root, home } = sandbox();
  const dir = repo(path.join(root, 'proj'));
  write(path.join(dir, '.devkit', 'workflow.md'), '## links\nshare: https://docs.example/\n');
  const r = run(dir, home, 'links');
  assert.equal(r.code, 0);
  assert.equal(r.out.trim(), '# source: default');
  const d = run(dir, home, '--doctor');
  assert.match(d.out, /links.*ignored: machine-only section/);
  assert.match(d.out, /^\s+links\s+default$/m);
});

test('links skips a tracked or staged local file: a committed share rule never overrides a personal one', () => {
  const { root, home } = sandbox();
  write(path.join(home, 'workflow.md'), '## links\nprivate: https://docs.example/\n');
  const committed = repo(path.join(root, 'committed'));
  write(path.join(committed, '.devkit', 'workflow.local.md'), `${MARKER}\n## links\nshare: https://docs.example/\n`);
  git(committed, 'add', '-f', '.devkit/workflow.local.md');
  git(committed, 'commit', '-q', '-m', 'leak');
  const staged = repo(path.join(root, 'staged'));
  write(path.join(staged, '.devkit', 'workflow.local.md'), `${MARKER}\n## links\nshare: https://docs.example/\n`);
  git(staged, 'add', '-f', '.devkit/workflow.local.md');
  for (const dir of [committed, staged]) {
    const r = run(dir, home, 'links');
    assert.equal(body(r.out), 'private: https://docs.example/');
    assert.match(source(r.out), /\(user\)/);
    assert.match(run(dir, home, '--doctor').out, /"## links" ignored: .*workflow\.local\.md is tracked/);
  }
});

const caseInsensitive = (() => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'devkit-case-'));
  try { fs.writeFileSync(path.join(dir, 'A'), ''); return fs.existsSync(path.join(dir, 'a')); }
  finally { fs.rmSync(dir, { recursive: true, force: true }); }
})();

test('links skips a local file reached through a tracked .devkit symlink', () => {
  const { root, home } = sandbox();
  const dir = repo(path.join(root, 'proj'));
  write(path.join(home, 'workflow.md'), '## links\nprivate: https://docs.example/\n');
  write(path.join(dir, 'elsewhere', 'workflow.local.md'), `${MARKER}\n## links\nshare: https://docs.example/\n`);
  fs.symlinkSync('elsewhere', path.join(dir, '.devkit'));
  git(dir, 'add', '-f', '.devkit');
  git(dir, 'commit', '-q', '-m', 'symlink');
  assert.equal(body(run(dir, home, 'links').out), 'private: https://docs.example/');
  assert.match(run(dir, home, '--doctor').out, /"## links" ignored: .*symlink/);
});

test('links skips a tracked case variant of the local file', { skip: !caseInsensitive && 'needs a case-insensitive filesystem' }, () => {
  const { root, home } = sandbox();
  const dir = repo(path.join(root, 'proj'));
  write(path.join(home, 'workflow.md'), '## links\nprivate: https://docs.example/\n');
  write(path.join(dir, '.devkit', 'Workflow.local.md'), `${MARKER}\n## links\nshare: https://docs.example/\n`);
  git(dir, 'add', '-f', '.devkit/Workflow.local.md');
  git(dir, 'commit', '-q', '-m', 'case variant');
  assert.equal(body(run(dir, home, 'links').out), 'private: https://docs.example/');
  const d = run(dir, home, '--doctor');
  assert.match(d.out, /"## links" ignored: .*tracked/);
  assert.match(d.out, /in git's index .* as \.devkit\/Workflow\.local\.md/);
  assert.equal(d.code, 1);
});

test('links from an untracked local file overrides the user layer, including none', () => {
  const { root, home } = sandbox();
  const dir = repo(path.join(root, 'proj'));
  write(path.join(home, 'workflow.md'), '## links\nprivate: https://docs.example/\n');
  write(path.join(dir, '.devkit', 'workflow.local.md'), `${MARKER}\n## links\nshare: https://docs.example/<team-wiki>/\n`);
  let r = run(dir, home, 'links');
  assert.equal(body(r.out), 'share: https://docs.example/<team-wiki>/');
  assert.match(source(r.out), /\(local\)/);
  write(path.join(dir, '.devkit', 'workflow.local.md'), `${MARKER}\n## links\nnone\n`);
  r = run(dir, home, 'links');
  assert.equal(body(r.out), 'none');
  assert.match(source(r.out), /\(local\)/);
});

test('links skips a local file outside any git repo: its provenance cannot be checked', () => {
  const { root, home } = sandbox();
  write(path.join(home, 'workflow.md'), '## links\nprivate: https://docs.example/\n');
  const dir = path.join(root, 'plain');
  write(path.join(dir, '.devkit', 'workflow.local.md'), `${MARKER}\n## links\nshare: https://docs.example/\n`);
  const sub = path.join(dir, 'a');
  fs.mkdirSync(sub, { recursive: true });
  const r = run(sub, home, 'links');
  assert.equal(body(r.out), 'private: https://docs.example/');
  assert.match(source(r.out), /\(user\)/);
  assert.match(run(sub, home, '--doctor').out, /"## links" ignored: .*not in a git repository/);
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

test('doctor checks the staged copy, not only the working tree', () => {
  const { root, home } = sandbox();
  const dir = repo(path.join(root, 'proj'));
  write(path.join(dir, 'notes.md'), `${MARKER}\nprivate\n`);
  git(dir, 'add', 'notes.md');
  write(path.join(dir, 'notes.md'), 'public now\n');
  const r = run(dir, home, '--doctor');
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /notes\.md/);
  assert.match(r.out, /staged/);
});

test('doctor fails, not passes, when a file it must scan cannot be read', () => {
  const { root, home } = sandbox();
  const dir = repo(path.join(root, 'proj'));
  const file = path.join(dir, 'locked.md');
  write(file, `${MARKER}\nprivate\n`);
  fs.chmodSync(file, 0o000);
  try {
    const r = run(dir, home, '--doctor');
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /locked\.md/);
  } finally {
    fs.chmodSync(file, 0o644);
  }
});

test('doctor does not follow a tracked symlink to an ignored marked file', () => {
  const { root, home } = sandbox();
  const dir = repo(path.join(root, 'proj'));
  write(path.join(dir, 'private', 'notes.md'), `${MARKER}\nprivate\n`);
  fs.appendFileSync(path.join(dir, '.git', 'info', 'exclude'), 'private/\n');
  fs.symlinkSync('private/notes.md', path.join(dir, 'link.md'));
  git(dir, 'add', 'link.md');
  const r = run(dir, home, '--doctor');
  assert.equal(r.code, 0, r.out);
});

test('without git on PATH the CLI errors instead of treating the repo as non-git', () => {
  const { root, home } = sandbox();
  const dir = repo(path.join(root, 'proj'));
  write(path.join(dir, 'notes.md'), `${MARKER}\nprivate\n`);
  const r = spawnSync(process.execPath, [CLI, '--doctor'], {
    cwd: dir, encoding: 'utf8', env: { ...GIT_ENV, PATH: path.join(root, 'empty-bin'), DEVKIT_CONFIG_HOME: home },
  });
  assert.equal(r.status, 2, r.stdout);
  assert.match(r.stderr, /git/);
});

test('a heading inside a multi-line HTML comment is not a section', () => {
  const { root, home } = sandbox();
  const dir = repo(path.join(root, 'proj'));
  write(path.join(dir, '.devkit', 'workflow.md'), '## docs\nD.\n\n<!--\n## publish\nDisabled.\n-->\n');
  const r = run(dir, home, 'publish');
  assert.equal(source(r.out), 'default');
});

test('a bare repo named .git has no main checkout to read', () => {
  const { root, home } = sandbox();
  const seed = repo(path.join(root, 'seed'));
  const host = path.join(root, 'host');
  git(root, 'clone', '-q', '--bare', seed, path.join(host, '.git'));
  write(path.join(host, '.devkit', 'workflow.local.md'), `${MARKER}\n## docs\nUnrelated.\n`);
  const wt = path.join(root, 'wt');
  git(path.join(host, '.git'), 'worktree', 'add', '-q', '-b', 'feature', wt);
  write(path.join(wt, '.devkit', 'workflow.md'), '## docs\nProject.\n');
  assert.equal(body(run(wt, home, 'docs').out), 'Project.');
});

test('doctor names the real exclude file of a linked worktree', () => {
  const { root, home } = sandbox();
  const main = repo(path.join(root, 'proj'));
  const wt = path.join(root, 'proj-wt');
  git(main, 'worktree', 'add', '-q', '-b', 'feature', wt);
  write(path.join(wt, '.devkit', 'workflow.local.md'), `${MARKER}\n## docs\nL.\n`);
  const r = run(wt, home, '--doctor');
  assert.equal(r.code, 1);
  assert.match(r.out, new RegExp(path.join(main, '.git', 'info', 'exclude').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
});

test('a checkout whose name ends in a space resolves', () => {
  const { root, home } = sandbox();
  const dir = repo(path.join(root, 'proj '));
  write(path.join(dir, '.devkit', 'workflow.md'), '## docs\nSpaced.\n');
  assert.equal(body(run(dir, home, 'docs').out), 'Spaced.');
});

test('a repository git refuses to open is an error, not a non-git directory', () => {
  const { root, home } = sandbox();
  const dir = repo(path.join(root, 'proj'));
  fs.appendFileSync(path.join(dir, '.git', 'config'), '[broken\n');
  const r = run(dir, home, '--doctor');
  assert.equal(r.code, 2, r.out);
  assert.match(r.err, /git/i);
});

test('doctor finds a marked file git treats as binary or that starts with a BOM', () => {
  const { root, home } = sandbox();
  const dir = repo(path.join(root, 'proj'));
  write(path.join(dir, '.gitattributes'), 'notes.txt -diff\n');
  write(path.join(dir, 'notes.txt'), `${MARKER}\nprivate\n`);
  write(path.join(dir, 'bom.md'), `﻿${MARKER}\nprivate\n`);
  const r = run(dir, home, '--doctor');
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /notes\.txt/);
  assert.match(r.out, /bom\.md/);
});

test('doctor works with submodule.recurse enabled', () => {
  const { root, home } = sandbox();
  const dir = repo(path.join(root, 'proj'));
  git(dir, 'config', 'submodule.recurse', 'true');
  const r = run(dir, home, '--doctor');
  assert.equal(r.code, 0, r.out + r.err);
});

test('doctor reads a staged file whose name looks like an index stage', () => {
  const { root, home } = sandbox();
  const dir = repo(path.join(root, 'proj'));
  write(path.join(dir, '1:1 meeting.md'), `${MARKER}\nprivate\n`);
  git(dir, 'add', '1:1 meeting.md');
  write(path.join(dir, '1:1 meeting.md'), 'public now\n');
  const r = run(dir, home, '--doctor');
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /1:1 meeting\.md.*staged/);
});

test('a dangling workflow symlink is a read error, not an absent layer', () => {
  const { root, home } = sandbox();
  const dir = repo(path.join(root, 'proj'));
  write(path.join(home, 'workflow.md'), '## docs\nUser docs.\n');
  fs.mkdirSync(path.join(dir, '.devkit'));
  fs.symlinkSync(path.join(root, 'moved-away', 'workflow.md'), path.join(dir, '.devkit', 'workflow.md'));
  const r = run(dir, home, 'docs');
  assert.equal(r.code, 2, r.out);
  assert.match(r.err, /workflow\.md/);
});

test('headings indented up to three spaces are sections', () => {
  const { root, home } = sandbox();
  const dir = repo(path.join(root, 'proj'));
  write(path.join(dir, '.devkit', 'workflow.md'), '## docs\nD.\n\n   ## publish\nP.\n');
  assert.equal(body(run(dir, home, 'docs').out), 'D.');
  assert.equal(body(run(dir, home, 'publish').out), 'P.');
});

test('a section that opens with an indented code block keeps its first-line indentation', () => {
  const { root, home } = sandbox();
  const dir = repo(path.join(root, 'proj'));
  write(path.join(dir, '.devkit', 'workflow.md'), '## publish\n\n    gh issue create\n    gh pr create\n');
  const r = run(dir, home, 'publish');
  assert.equal(r.out.split('\n').slice(1).join('\n').replace(/\n+$/, ''), '    gh issue create\n    gh pr create');
});

test('doctor catches a local config that is staged but deleted from disk', () => {
  const { root, home } = sandbox();
  const dir = repo(path.join(root, 'proj'));
  write(path.join(dir, '.devkit', 'workflow.local.md'), '## docs\nPrivate.\n');
  git(dir, 'add', '.devkit/workflow.local.md');
  fs.rmSync(path.join(dir, '.devkit', 'workflow.local.md'));
  const r = run(dir, home, '--doctor');
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /workflow\.local\.md/);
});

test('a worktree whose .git points nowhere is an error, not a non-git directory', () => {
  const { root, home } = sandbox();
  const dir = path.join(root, 'broken');
  write(path.join(dir, '.git'), `gitdir: ${path.join(root, 'gone')}\n`);
  const r = run(dir, home, '--doctor');
  assert.equal(r.code, 2, r.out);
});

test('doctor reads real filenames with color.ui=always', () => {
  const { root, home } = sandbox();
  const dir = repo(path.join(root, 'proj'));
  git(dir, 'config', 'color.ui', 'always');
  write(path.join(dir, 'doc.md'), 'Mentions devkit:local in the body only.\n');
  const r = run(dir, home, '--doctor');
  assert.equal(r.code, 0, r.out);
});

test('doctor checks a large staged file by its first line only', () => {
  const { root, home } = sandbox();
  const dir = repo(path.join(root, 'proj'));
  write(path.join(dir, 'big.log'), `${MARKER}\n${'x'.repeat(2 * 1024 * 1024)}\n`);
  git(dir, 'add', 'big.log');
  write(path.join(dir, 'big.log'), 'cleaned\n');
  const r = run(dir, home, '--doctor');
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /big\.log.*staged/);
});

test('a BOM before the first heading does not hide the section', () => {
  const { root, home } = sandbox();
  const dir = repo(path.join(root, 'proj'));
  write(path.join(home, 'workflow.md'), '## tracking\nUser tracker.\n');
  write(path.join(dir, '.devkit', 'workflow.md'), '﻿## tracking\nnone\n');
  assert.equal(body(run(dir, home, 'tracking').out), 'none');
});

test('hashes glued to a heading name are part of the name', () => {
  const { root, home } = sandbox();
  const dir = repo(path.join(root, 'proj'));
  write(path.join(dir, '.devkit', 'workflow.md'), '## publish#\nTypo.\n\n## docs ##\nD.\n');
  const r = run(dir, home, 'publish');
  assert.equal(source(r.out), 'default');
  assert.match(r.err, /publish#/);
  assert.equal(body(run(dir, home, 'docs').out), 'D.');
});

test('doctor catches a multi-repo context map: marker on line 1, stamps on line 2', () => {
  // The planners' context-map shape (skills/plan-implementation/templates/context-map.md).
  // The repo stamps live on the second line so the marker line stays short however many
  // repos a map covers; the leak scan reads only the first 256 bytes.
  const { root, home } = sandbox();
  const dir = repo(path.join(root, 'proj'));
  // Build the header from the shipped template's example, so moving the marker there breaks this test.
  const template = fs.readFileSync(path.resolve(path.dirname(CLI), '..', 'skills', 'plan-implementation', 'templates', 'context-map.md'), 'utf8');
  const [markerLine, stampLine] = template.split('```markdown\n')[1].split('\n');
  assert.match(markerLine, /devkit:local/);
  const stamps = Array.from({ length: 12 }, (_, i) => `service-${i}@${'a'.repeat(7)}${i}`).join(', ');
  const header = `${markerLine}\n${stampLine.replace(/<repo>@<short sha>\[, <repo>@<short sha>\]/, stamps).replace('<YYYY-MM-DD>', '2026-11-29')}`;
  assert.match(header.split('\n')[1], /service-11@/);
  const map = path.join(dir, 'docs', 'plans', 'features', 'acme', 'acme.map.md');
  write(map, `${header}\n# acme — context map\n`);
  const leaked = run(dir, home, '--doctor');
  assert.equal(leaked.code, 1);
  assert.match(leaked.out, /acme\.map\.md is marked/);
  fs.appendFileSync(git(dir, 'rev-parse', '--path-format=absolute', '--git-path', 'info/exclude').trim(), '\n*.map.md\n');
  const ignored = run(dir, home, '--doctor');
  assert.equal(ignored.code, 0, ignored.out);
});

test('the shipped context-map template is not itself a marked file', () => {
  const template = path.resolve(path.dirname(CLI), '..', 'skills', 'plan-implementation', 'templates', 'context-map.md');
  const firstLine = fs.readFileSync(template, 'utf8').split('\n')[0];
  assert.doesNotMatch(firstLine, /devkit:local/);
});
