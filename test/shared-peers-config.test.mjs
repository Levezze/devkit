// Resolver tests for the shared `peers` section of bin/devkit-config.mjs: one setting for reviews and
// consults together, which `review-peers` or `consult-peers` in the same file overrides for one of them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { MARKER, devkitConfigFixtures, write, body, source } from './helpers/devkit-config-fixtures.mjs';

const { sandbox, git, repo, run } = devkitConfigFixtures();
const BOTH = ['review-peers', 'consult-peers'];

function setup({ user, local, project } = {}) {
  const { root, home } = sandbox();
  const dir = repo(path.join(root, 'proj'));
  if (user) write(path.join(home, 'workflow.md'), user);
  if (local) write(path.join(dir, '.devkit', 'workflow.local.md'), `${MARKER}\n${local}`);
  if (project) write(path.join(dir, '.devkit', 'workflow.md'), project);
  return (...args) => run(dir, home, ...args);
}

test('peers sets reviews and consults together, and the source line names the shared section', () => {
  const cli = setup({ user: '## peers\nPeers: codex.\n' });
  for (const name of BOTH) {
    const r = cli(name);
    assert.equal(r.code, 0);
    assert.equal(body(r.out), 'Peers: codex.');
    assert.match(source(r.out), /workflow\.md \(user, peers\)$/);
    assert.equal(r.err, '');
  }
});

test('in one file, the section of one of them wins over peers, and the other keeps peers', () => {
  const cli = setup({ user: '## consult-peers\nPeers: claude.\n\n## peers\nPeers: codex.\n' });
  assert.equal(body(cli('consult-peers').out), 'Peers: claude.');
  assert.match(source(cli('consult-peers').out), /\(user\)$/);
  assert.equal(body(cli('review-peers').out), 'Peers: codex.');
});

test("a project's peers wins over both of the user's own sections", () => {
  const cli = setup({
    user: '## review-peers\nPeers: agy.\n\n## consult-peers\nPeers: agy.\n',
    local: '## peers\nPeers: codex.\n',
  });
  for (const name of BOTH) {
    assert.equal(body(cli(name).out), 'Peers: codex.');
    assert.match(source(cli(name).out), /\(local, peers\)$/);
  }
});

test('a project that sets only consults leaves its reviews on the general setting', () => {
  const cli = setup({ user: '## peers\nPeers: agy.\n', local: '## consult-peers\nPeers: codex.\n' });
  assert.equal(body(cli('consult-peers').out), 'Peers: codex.');
  assert.equal(body(cli('review-peers').out), 'Peers: agy.');
  assert.match(source(cli('review-peers').out), /\(user, peers\)$/);
});

test('peers: none switches both off; a section of its own turns one back on', () => {
  const cli = setup({ user: '## peers\nPeers: agy.\n', local: '## peers\nnone\n\n## review-peers\nPeers: codex.\n' });
  assert.equal(body(cli('consult-peers').out), 'none');
  assert.equal(body(cli('review-peers').out), 'Peers: codex.');
});

test('an empty section of its own falls to peers in the same file, with a warning', () => {
  const cli = setup({ user: '## review-peers\n\n## peers\nPeers: codex.\n' });
  const r = cli('review-peers');
  assert.equal(body(r.out), 'Peers: codex.');
  assert.match(r.err, /empty section "## review-peers"/);
});

test('peers is never read from the committed project file, and doctor says so', () => {
  const cli = setup({ user: '## peers\nPeers: codex.\n', project: '## peers\nnone\n' });
  for (const name of [...BOTH, 'peers']) assert.equal(body(cli(name).out), 'Peers: codex.');
  assert.match(cli('--doctor').out, /"## peers" ignored: machine-only section/);
});

test('peers changes no other section', () => {
  const cli = setup({ user: '## peers\nPeers: codex.\n' });
  for (const name of ['review-rules', 'links', 'docs']) assert.equal(source(cli(name).out), 'default');
});

test('doctor shows which settings come from peers', () => {
  const out = setup({ user: '## peers\nnone\n\n## consult-peers\nPeers: codex.\n' })('--doctor').out;
  assert.match(out, /^ {2}review-peers +user, peers {2}.*\(switched off\)$/m);
  assert.match(out, /^ {2}consult-peers +user {2}/m);
});

test('a project that sets only reviews leaves its consults on the general setting', () => {
  const cli = setup({ user: '## peers\nPeers: agy.\n', local: '## review-peers\nPeers: codex.\n' });
  assert.equal(body(cli('review-peers').out), 'Peers: codex.');
  assert.equal(body(cli('consult-peers').out), 'Peers: agy.');
  assert.match(source(cli('consult-peers').out), /\(user, peers\)$/);
});

test("a linked worktree uses the main checkout's peers, and its own file wins section by section", () => {
  const { root, home } = sandbox();
  const main = repo(path.join(root, 'proj'));
  write(path.join(home, 'workflow.md'), '## review-peers\nPeers: claude.\n');
  write(path.join(main, '.devkit', 'workflow.local.md'), `${MARKER}\n## peers\nPeers: codex.\n`);
  const wt = path.join(root, 'proj-wt');
  git(main, 'worktree', 'add', '-q', '-b', 'feature', wt);
  for (const name of BOTH) {
    const r = run(wt, home, name);
    assert.equal(body(r.out), 'Peers: codex.');
    assert.match(source(r.out), /\(local, main checkout, peers\)$/);
  }
  const own = path.join(wt, '.devkit', 'workflow.local.md');
  write(own, `${MARKER}\n## consult-peers\nPeers: agy.\n`);
  assert.equal(body(run(wt, home, 'consult-peers').out), 'Peers: agy.');
  assert.equal(body(run(wt, home, 'review-peers').out), 'Peers: codex.');
  write(path.join(main, '.devkit', 'workflow.local.md'), `${MARKER}\n## review-peers\nPeers: codex.\n`);
  write(own, `${MARKER}\n## peers\nPeers: agy.\n`);
  assert.equal(body(run(wt, home, 'review-peers').out), 'Peers: agy.');
});

test('peers is not read from a project file at --project-ref, a tracked local file or a folder outside git', () => {
  const { root, home } = sandbox();
  write(path.join(home, 'workflow.md'), '## peers\nPeers: codex.\n');
  const dir = repo(path.join(root, 'proj'));
  write(path.join(dir, '.devkit', 'workflow.md'), '## peers\nnone\n');
  git(dir, 'add', '.');
  git(dir, 'commit', '-q', '-m', 'peers off');
  for (const name of BOTH) {
    const r = run(dir, home, name, '--project-ref', 'main');
    assert.equal(r.code, 0, r.err);
    assert.equal(body(r.out), 'Peers: codex.');
  }
  write(path.join(dir, '.devkit', 'workflow.local.md'), `${MARKER}\n## peers\nnone\n`);
  git(dir, 'add', '-f', '.devkit/workflow.local.md');
  const plain = path.join(root, 'plain');
  write(path.join(plain, '.devkit', 'workflow.local.md'), `${MARKER}\n## peers\nnone\n`);
  for (const [where, why] of [[dir, /tracked by git.*skipped/i], [plain, /not in a git repository.*skipped/i]]) {
    for (const name of BOTH) {
      const r = run(where, home, name);
      assert.equal(body(r.out), 'Peers: codex.');
      assert.match(r.err, why);
    }
  }
});

test('an empty peers section falls through to the next file, with a warning', () => {
  const cli = setup({ user: '## peers\nPeers: codex.\n', local: '## peers\n\n' });
  for (const name of BOTH) {
    const r = cli(name);
    assert.equal(body(r.out), 'Peers: codex.');
    assert.match(r.err, /empty section "## peers"/);
  }
});

test('doctor warns about a peers section that both others in the same file replace', () => {
  const three = '## peers\nPeers: codex.\n\n## review-peers\nPeers: agy.\n\n## consult-peers\nPeers: agy.\n';
  const unused = /"## peers" is never used: "## review-peers" and "## consult-peers" in the same file win over it/;
  assert.match(setup({ user: three })('--doctor').out, unused);
  const used = '## peers\nPeers: codex.\n\n## review-peers\nPeers: agy.\n';
  assert.doesNotMatch(setup({ user: used, local: '## consult-peers\nPeers: agy.\n' })('--doctor').out, /never used/);
  assert.doesNotMatch(setup({ user: '## peers\nPeers: codex.\n', project: three })('--doctor').out, /never used/);
});

test('peers is named wherever the sections are listed, and both skills say what it leaves to PEERS.md', () => {
  const read = rel => fs.readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
  for (const f of ['README.md', 'share/workflow-setup.md', 'skills/setup-project/SKILL.md', 'skills/setup-devkit/SKILL.md']) assert.match(read(f), /`peers`/, f);
  assert.match(read('claude/devkit-workflow.md'), /\(docs, [^)]*\bpeers, review-peers\b[^)]*\)/);
  assert.match(read('workflow.example.md'), /^## peers$/m);
  assert.match(read('share/workflow-setup.md'), /^### peers: /m);
  assert.match(read('skills/pr-review/SKILL.md'), /A source ending in `peers\)` is shared with consults: what it leaves unsaid comes from `PEERS\.md`/);
  assert.match(read('skills/pr-review/PEERS.md'), /A `peers` section .* replaces only what it says/);
  assert.match(read('skills/consult-peers/PEERS.md'), /What a configured section leaves unsaid comes from here/);
});
