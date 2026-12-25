// /git-commit dispatches the git-master agent. Codex and Antigravity have no agent target, and a
// manual install can lack the agent, so the skill commits through a script with the same
// branch and staging checks. These tests run that script in a scratch repository.
// Run: node --test test/git-commit-fallback.test.mjs
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { HOSTILE, HOSTILE_FILE, IN_PROGRESS, gitIn, markInProgress } from './helpers/pr-fixture.mjs';
import { COMMIT, runSkillScript, shells } from './helpers/scripts.mjs';
import { batchMode, credentialRemote, lateMarker, psWorks, quietHelper, recordingSetsid, recordingSsh, stallingSsh, waitUntil, withoutProcessGroups } from './helpers/remote-fixture.mjs';

const skill = fs.readFileSync(new URL('../skills/git-commit/SKILL.md', import.meta.url), 'utf8');
const dirs = [];
after(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });

const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.invalid' };
for (const k of ['GIT_SSH', 'GIT_SSH_COMMAND', 'GIT_ASKPASS', 'SSH_ASKPASS', 'SSH_ASKPASS_REQUIRE']) delete env[k];
const git = gitIn(env);

// A repository on `branch` with two changed files, `a` and `other`.
function repo(branch = 'feat/x') {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'git-commit-')));
  dirs.push(d);
  const r = path.join(d, 'r');
  git(d, 'init', '-q', '-b', 'main', r);
  fs.writeFileSync(path.join(r, 'a'), '1\n');
  fs.writeFileSync(path.join(r, 'other'), '1\n');
  git(r, 'add', '-A'); git(r, 'commit', '-qm', 'init');
  if (branch !== 'main') git(r, 'checkout', '-qb', branch);
  fs.writeFileSync(path.join(r, 'a'), '2\n');
  fs.writeFileSync(path.join(r, 'other'), '2\n');
  return { d, r };
}

// `files` is a list of paths, or the list file's whole text.
function commit(sh, r, d, files, message = 'fix: change a\n', cwd = r, extraEnv = {}, named = []) {
  const list = path.join(d, 'list');
  const msg = path.join(d, 'msg');
  fs.writeFileSync(list, typeof files === 'string' ? files : files.map(f => `${f}\n`).join(''));
  fs.writeFileSync(msg, message);
  return runSkillScript(sh, COMMIT, [list, msg, ...named], { cwd, env: { ...env, ...extraEnv } });
}

const commits = (r) => Number(git(r, 'rev-list', '--count', 'HEAD'));
const committed = (r) => git(r, 'show', '-z', '--name-only', '--format=', 'HEAD').split('\0').map(s => s.trim()).filter(Boolean);

for (const sh of shells) {
  test(`${sh}: on a feature branch it commits exactly the listed files`, () => {
    const { d, r } = repo();
    const out = commit(sh, r, d, ['a']);
    assert.doesNotMatch(out, /STOP|fatal/, out);
    assert.equal(commits(r), 2);
    assert.deepEqual(committed(r), ['a']);
    assert.equal(git(r, 'log', '-1', '--format=%s'), 'fix: change a');
    assert.equal(git(r, 'diff', '--name-only'), 'other', 'an unlisted change was swept in');
  });

  for (const branch of ['main', 'demo', 'production']) {
    test(`${sh}: on ${branch} it stops without committing`, () => {
      const { d, r } = repo(branch);
      const out = commit(sh, r, d, ['a']);
      assert.match(out, /^STOP: .*protected/m, out);
      assert.equal(commits(r), 1);
      assert.equal(git(r, 'diff', '--cached', '--name-only'), '', 'it staged on a protected branch');
    });
  }

  test(`${sh}: a protected branch takes the commit only when the user named that branch`, () => {
    for (const branch of ['main', 'trunk']) {
      const { d, r } = repo(branch);
      git(r, 'remote', 'add', 'origin', path.join(d, 'missing.git'));
      git(r, 'update-ref', 'refs/remotes/origin/trunk', 'HEAD');
      git(r, 'symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/trunk');
      assert.match(commit(sh, r, d, ['a'], undefined, r, {}, ['']), /^STOP: .*protected/m, branch);
      assert.match(commit(sh, r, d, ['a'], undefined, r, {}, ['production']), /^STOP: this is .*, not the branch the user named/m, branch);
      assert.equal(commits(r), 1);
      const out = commit(sh, r, d, ['a'], undefined, r, {}, [branch]);
      assert.doesNotMatch(out, /STOP|fatal/, out);
      assert.deepEqual([commits(r), committed(r)], [2, ['a']]);
    }
    const { d, r } = repo('feat/x');
    assert.match(commit(sh, r, d, ['a'], undefined, r, {}, ['main']), /^STOP: this is feat\/x, not the branch the user named \(main\)/m);
    assert.equal(commits(r), 1, 'it went onto a branch the user did not name');
  });

  test(`${sh}: on the remote's default branch under another name it stops`, () => {
    const { d, r } = repo('trunk');
    git(r, 'remote', 'add', 'origin', path.join(d, 'missing.git'));
    git(r, 'update-ref', 'refs/remotes/origin/trunk', 'HEAD');
    git(r, 'symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/trunk');
    const out = commit(sh, r, d, ['a']);
    assert.match(out, /^STOP: .*protected/m, out);
    assert.equal(commits(r), 1);
  });

  test(`${sh}: on a detached HEAD it stops`, () => {
    const { d, r } = repo();
    git(r, 'checkout', '-q', '--detach');
    const out = commit(sh, r, d, ['a']);
    assert.match(out, /^STOP: .*detached/m, out);
    assert.equal(commits(r), 1);
  });

  test(`${sh}: something else already staged stops it`, () => {
    const { d, r } = repo();
    git(r, 'add', 'other');
    const out = commit(sh, r, d, ['a']);
    assert.match(out, /^STOP: something else is already staged/m, out);
    assert.match(out, /^other$/m, out);
    assert.equal(commits(r), 1);
  });

  test(`${sh}: a message carrying an AI attribution stops it`, () => {
    for (const trailer of ['Co-Authored-By: Claude <noreply@anthropic.com>', '🤖 Generated with Claude Code', 'Co-authored-by: Codex <codex@openai.com>']) {
      const { d, r } = repo();
      const out = commit(sh, r, d, ['a'], `fix: change a\n\n${trailer}\n`);
      assert.match(out, /^STOP: .*attribution/m, out);
      assert.equal(commits(r), 1);
    }
  });

  test(`${sh}: a message that only mentions generation or a person commits`, () => {
    const { d, r } = repo();
    const out = commit(sh, r, d, ['a'], 'fix: regenerate fixtures\n\nSnapshots are generated by the main script; review notes are generated by the codex peer.\n\nCo-authored-by: Dana Maintainer <dana@example.invalid>\n');
    assert.doesNotMatch(out, /STOP/, out);
    assert.equal(commits(r), 2);
  });

  test(`${sh}: an empty list commits nothing`, () => {
    const { d, r } = repo();
    const out = commit(sh, r, d, []);
    assert.match(out, /^nothing to commit$/m, out);
    assert.equal(commits(r), 1);
  });

  test(`${sh}: on main it stops even when a tag is also named main`, () => {
    const { d, r } = repo('main');
    git(r, 'tag', 'main');
    const out = commit(sh, r, d, ['a']);
    assert.match(out, /^STOP: main is protected/m, out);
    assert.equal(commits(r), 1);
  });

  test(`${sh}: master is protected`, () => {
    const { d, r } = repo('master');
    const out = commit(sh, r, d, ['a']);
    assert.match(out, /^STOP: master is protected/m, out);
    assert.equal(commits(r), 1);
  });

  test(`${sh}: the remote's default is read from its full ref, even beside a local branch named origin/<it>`, () => {
    const { d, r } = repo('trunk');
    git(r, 'remote', 'add', 'origin', path.join(d, 'missing.git'));
    git(r, 'update-ref', 'refs/remotes/origin/trunk', 'HEAD');
    git(r, 'symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/trunk');
    git(r, 'branch', 'origin/trunk');
    const out = commit(sh, r, d, ['a']);
    assert.match(out, /^STOP: trunk is protected/m, out);
    assert.equal(commits(r), 1);
  });

  test(`${sh}: with origin but no origin/HEAD it asks the remote for its default branch`, () => {
    const { d, r } = repo('trunk');
    const bare = path.join(d, 'origin.git');
    git(d, 'init', '-q', '--bare', '-b', 'trunk', bare);
    git(r, 'remote', 'add', 'origin', bare);
    git(r, 'push', '-q', 'origin', 'HEAD:refs/heads/trunk');
    const out = commit(sh, r, d, ['a']);
    assert.match(out, /^STOP: trunk is protected/m, out);
    assert.equal(commits(r), 1);
  });

  test(`${sh}: with origin unreachable and no origin/HEAD it stops instead of guessing`, () => {
    const { d, r } = repo('trunk');
    git(r, 'remote', 'add', 'origin', path.join(d, 'missing.git'));
    const out = commit(sh, r, d, ['a']);
    assert.match(out, /^STOP: .*default branch/m, out);
    assert.equal(commits(r), 1);
  });

  test(`${sh}: attributions to any named tool stop it, in either form`, () => {
    for (const trailer of ['Co-Authored-By: Antigravity <agent@example.invalid>', 'Generated with Antigravity', 'Generated with Cursor', 'Generated by Anthropic', 'Generated by OpenAI', 'Generated by dependabot[bot]']) {
      const { d, r } = repo();
      const out = commit(sh, r, d, ['a'], `fix: change a\n\n${trailer}\n`);
      assert.match(out, /^STOP: .*attribution/m, `${trailer}: ${out}`);
      assert.equal(commits(r), 1);
    }
  });

  test(`${sh}: an empty message stops it before anything is staged`, () => {
    const { d, r } = repo();
    const out = commit(sh, r, d, ['a'], '');
    assert.match(out, /^STOP: .*message is empty/m, out);
    assert.equal(git(r, 'diff', '--cached', '--name-only'), '');
  });

  test(`${sh}: a failed commit leaves nothing staged, so a retry isn't blocked`, () => {
    const { d, r } = repo();
    fs.writeFileSync(path.join(r, '.git', 'hooks', 'pre-commit'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
    let out = commit(sh, r, d, ['a']);
    assert.equal(commits(r), 1, out);
    assert.equal(git(r, 'diff', '--cached', '--name-only'), '', 'the failed attempt left files staged');
    commit(sh, r, d, 'a');
    assert.equal(git(r, 'diff', '--cached', '--name-only'), '', 'a list with no newline at its end left its last file staged');
    fs.rmSync(path.join(r, '.git', 'hooks', 'pre-commit'));
    out = commit(sh, r, d, ['a']);
    assert.doesNotMatch(out, /STOP/, out);
    assert.equal(commits(r), 2);
  });

  test(`${sh}: a failed add leaves nothing staged either`, () => {
    const { d, r } = repo();
    fs.writeFileSync(path.join(r, '.gitignore'), 'ign\n');
    fs.writeFileSync(path.join(r, 'ign'), 'x\n');
    const out = commit(sh, r, d, ['a', 'ign']);
    assert.match(out, /^STOP: /m, out);
    assert.equal(commits(r), 1, out);
    assert.equal(git(r, 'diff', '--cached', '--name-only'), '', 'the failed add left files staged');
  });

  // Another git process holds the index lock: the read-only checks pass, the add itself fails,
  // whoever runs the tests, and nothing is left staged.
  test(`${sh}: a held index lock fails the add, and leaves nothing staged`, () => {
    const { d, r } = repo();
    const lock = path.join(r, '.git', 'index.lock');
    fs.writeFileSync(lock, '');
    const out = commit(sh, r, d, ['a', 'other']);
    fs.rmSync(lock);
    assert.match(out, /^STOP: git add or git commit failed, and so did unstaging the listed paths/m, out);
    assert.equal(commits(r), 1, out);
    assert.equal(git(r, 'diff', '--cached', '--name-only'), '', 'the failed add left files staged');
  });

  // An untracked nested checkout is listed as `nested/` by git itself, and adding it records a
  // gitlink without its files. A listed directory stops; a tracked submodule's new commit doesn't.
  test(`${sh}: a listed directory, such as an untracked nested checkout, stops it`, () => {
    const { d, r } = repo();
    git(r, 'init', '-q', 'nested');
    fs.writeFileSync(path.join(r, 'nested', 'f'), 'x\n');
    git(path.join(r, 'nested'), 'add', 'f'); git(path.join(r, 'nested'), 'commit', '-qm', 'n');
    // `nested/` is what git lists, so it passes the list check and the directory check stops it;
    // `nested` is not a listed record at all.
    for (const [p, stop] of [['nested/', /^STOP: .*are directories/m], ['nested', /^STOP: .*not changed files/m]]) {
      const out = commit(sh, r, d, [p]);
      assert.match(out, stop, `${p}: ${out}`);
      assert.equal(commits(r), 1);
      assert.equal(git(r, 'diff', '--cached', '--name-only'), '');
    }
  });

  // The listing names both the old file and the new folder's files; the old name is now a directory.
  test(`${sh}: a folder that replaced a file is committed through its files, after a failed attempt too, and the stop says so`, () => {
    const { d, r } = repo();
    fs.rmSync(path.join(r, 'a'));
    fs.mkdirSync(path.join(r, 'a'));
    fs.writeFileSync(path.join(r, 'a', 'index'), 'x\n');
    const stop = commit(sh, r, d, ['a', 'a/index']);
    assert.match(stop, /^STOP: .*are directories.*list their files instead, which for a folder that replaced a file also commits that file's deletion/m, stop);
    assert.equal(commits(r), 1);
    // Adding the new file takes the old one out of the index, and the list doesn't name that one.
    const hook = path.join(r, '.git', 'hooks', 'pre-commit');
    fs.writeFileSync(hook, '#!/bin/sh\nexit 1\n', { mode: 0o755 });
    for (const list of ['a/index\n', 'a/index']) {
      const failed = commit(sh, r, d, list);
      assert.match(failed, /^STOP: git add or git commit failed; the listed paths are unstaged again/m, failed);
      assert.equal(git(r, 'diff', '--cached', '--name-only', '--no-renames'), '', 'the failed attempt left the old file\'s deletion staged');
    }
    fs.rmSync(hook);
    const out = commit(sh, r, d, ['a/index']);
    assert.doesNotMatch(out, /STOP|fatal/, out);
    assert.equal(git(r, 'ls-tree', '-r', '--name-only', 'HEAD', '--', 'a'), 'a/index', 'the old file is still in the commit');
    assert.equal(git(r, 'status', '--porcelain', '--', 'a'), '');
  });

  test(`${sh}: a tracked submodule's new commit is still committed`, () => {
    const { d, r } = repo();
    git(r, 'init', '-q', 'sub');
    git(path.join(r, 'sub'), 'commit', '-q', '--allow-empty', '-m', 's1');
    git(r, 'add', 'sub'); git(r, 'commit', '-qm', 'add sub');
    git(path.join(r, 'sub'), 'commit', '-q', '--allow-empty', '-m', 's2');
    const out = commit(sh, r, d, ['sub']);
    assert.doesNotMatch(out, /STOP|fatal/, out);
    assert.deepEqual(committed(r), ['sub']);
  });

  // The remote is contacted only once every local check passes, never prompts, and gives up after
  // about ten seconds, falling back to the cached default branch.
  const sshStub = (d, body) => {
    const bin = path.join(d, 'sshbin');
    fs.mkdirSync(bin, { recursive: true });
    fs.writeFileSync(path.join(bin, 'ssh'), `#!/bin/sh\nprintf '%s\\n' "$*" >> "${d}/ssh.args"\n${body}\n`, { mode: 0o755 });
    return { PATH: `${bin}:${process.env.PATH}` };
  };
  const sshRemote = (r, cached = 'main') => {
    git(r, 'remote', 'add', 'origin', 'git@example.invalid:acme/web.git');
    git(r, 'update-ref', `refs/remotes/origin/${cached}`, 'HEAD');
    git(r, 'symbolic-ref', 'refs/remotes/origin/HEAD', `refs/remotes/origin/${cached}`);
  };

  test(`${sh}: a local stop never contacts the remote`, () => {
    for (const [branch, msg] of [['main', 'fix: x\n'], ['feat/x', '']]) {
      const { d, r } = repo(branch);
      sshRemote(r);
      const out = commit(sh, r, d, ['a'], msg, r, sshStub(d, 'exit 255'));
      assert.match(out, /^STOP: /m, out);
      assert.ok(!fs.existsSync(path.join(d, 'ssh.args')), `${branch}: it asked the remote before a local stop`);
    }
  });

  test(`${sh}: the remote is asked in batch mode, keeping the user's ssh command`, () => {
    const { d, r } = repo();
    sshRemote(r);
    git(r, 'config', 'core.sshCommand', 'ssh -o User=keep');
    const started = Date.now();
    const out = commit(sh, r, d, ['a'], undefined, r, sshStub(d, 'case "$*" in *BatchMode=yes*) exit 255 ;; esac\nsleep 30'));
    assert.doesNotMatch(out, /STOP/, out);
    assert.equal(commits(r), 2);
    assert.ok(Date.now() - started < 5000, 'it waited on a prompt');
    assert.doesNotMatch(out, /Terminated/, 'the watchdog it stopped was reported as a failure');
    const args = fs.readFileSync(path.join(d, 'ssh.args'), 'utf8');
    for (const opt of ['User=keep', 'BatchMode=yes', 'ConnectTimeout=10']) assert.ok(args.includes(opt), `${opt}: ${args}`);
  });

  // The stub ssh would write its marker at 12s: the whole transport has to end at the timeout,
  // not only git.
  test(`${sh}: a remote that never answers is given up on, transport and all, and the cached default stands`, { timeout: 30000 }, () => {
    const { d, r } = repo('trunk');
    sshRemote(r, 'trunk');
    git(r, 'checkout', '-qb', 'feat/y');
    const started = Date.now();
    const out = commit(sh, r, d, ['a'], undefined, r, { PATH: stallingSsh(d) });
    assert.doesNotMatch(out, /STOP|Terminated/, out);
    assert.equal(commits(r), 2);
    assert.ok(Date.now() - started < 15000, `it waited ${Date.now() - started}ms`);
    waitUntil(Date.now(), 3000);
    assert.ok(!fs.existsSync(lateMarker(d)), 'the stalled ssh outlived the timeout');
  });

  // With neither setsid nor perl there is no process group to end, so the watchdog lists the
  // call's processes and ends them, children before the call itself.
  test(`${sh}: with no way to start a process group, the listed transport still ends at the timeout`, { timeout: 30000, skip: !psWorks && 'ps is denied here' }, () => {
    const { d, r } = repo('trunk');
    sshRemote(r, 'trunk');
    git(r, 'checkout', '-qb', 'feat/y');
    const started = Date.now();
    const out = commit(sh, r, d, ['a'], undefined, r, { PATH: stallingSsh(d, withoutProcessGroups(d), { denyPs: false }) });
    assert.doesNotMatch(out, /STOP|Terminated/, out);
    assert.equal(commits(r), 2);
    assert.ok(Date.now() - started < 15000, `it waited ${Date.now() - started}ms`);
    waitUntil(Date.now(), 3000);
    assert.ok(!fs.existsSync(lateMarker(d)), 'the stalled ssh outlived the timeout');
  });

  // Where setsid exists the call runs under it, and its answer still comes back: the remote's new
  // default is protected.
  test(`${sh}: a call made through setsid still reads the remote's answer`, () => {
    const { d, r } = repo('trunk');
    const bare = path.join(d, 'origin.git');
    git(d, 'init', '-q', '--bare', '-b', 'main', bare);
    git(r, 'remote', 'add', 'origin', bare);
    git(r, 'push', '-q', 'origin', 'main', 'trunk');
    git(r, 'fetch', '-q', 'origin');
    git(r, 'remote', 'set-head', 'origin', 'main');
    git(bare, 'symbolic-ref', 'HEAD', 'refs/heads/trunk');
    const setsid = recordingSetsid(d, env.PATH);
    const out = commit(sh, r, d, ['a'], undefined, r, { PATH: setsid.PATH });
    assert.ok(setsid.ran(), 'setsid was not used');
    assert.match(out, /^STOP: trunk is protected/m, out);
  });

  // ssh keeps the first value an option gets, so batch mode goes ahead of the user's own options; a
  // command that isn't ssh (a wrapper) can't be given it, so the remote isn't asked and the cached
  // default decides.
  test(`${sh}: batch mode wins over the user's own BatchMode=no, and a wrapper command isn't run`, () => {
    let { d, r } = repo();
    sshRemote(r);
    const rec = recordingSsh(d);
    git(r, 'config', 'core.sshCommand', `${rec.ssh} -o BatchMode=no -o User=keep`);
    let out = commit(sh, r, d, ['a']);
    assert.doesNotMatch(out, /STOP/, out);
    assert.ok(rec.argv(), 'the remote was not asked');
    assert.ok(rec.argv().includes('User=keep'), rec.argv().join(' '));
    assert.equal(batchMode(rec.argv()), 'yes', rec.argv().join(' '));

    ({ d, r } = repo());
    sshRemote(r);
    const wrap = path.join(d, 'wrap');
    fs.writeFileSync(wrap, `#!/bin/sh\ntouch "${d}/wrap.ran"\nexit 255\n`, { mode: 0o755 });
    out = commit(sh, r, d, ['a'], undefined, r, { GIT_SSH_COMMAND: wrap });
    assert.doesNotMatch(out, /STOP/, out);
    assert.equal(commits(r), 2);
    assert.ok(!fs.existsSync(path.join(d, 'wrap.ran')), 'the wrapper ran without batch mode');
  });

  // No askpass runs, git's or ssh's: an HTTPS challenge or an SSH passphrase never opens a prompt.
  // A credential helper that answers quietly still does.
  test(`${sh}: the remote is asked without running askpass, and a quiet credential helper still answers`, () => {
    for (const url of ['cred::x', 'git@example.invalid:acme/web.git']) {
      const { d, r } = repo();
      sshRemote(r);
      git(r, 'remote', 'set-url', 'origin', url);
      const cred = credentialRemote(d);
      const out = commit(sh, r, d, ['a'], undefined, r, cred.env);
      assert.doesNotMatch(out, /STOP/, out);
      assert.equal(commits(r), 2);
      assert.ok(!cred.asked(), `${url}: askpass ran`);
    }
    const { d, r } = repo();
    sshRemote(r);
    git(r, 'remote', 'set-url', 'origin', 'cred::x');
    git(r, 'config', 'credential.helper', quietHelper);
    const cred = credentialRemote(d);
    commit(sh, r, d, ['a'], undefined, r, cred.env);
    assert.match(cred.answer(), /^password=from-helper$/m);
    assert.ok(!cred.asked(), 'askpass ran');
  });

  test(`${sh}: a pending merge stops it before staging, and keeps MERGE_HEAD`, () => {
    const { d, r } = repo();
    git(r, 'checkout', '-q', 'main');
    git(r, 'checkout', '-qb', 'side');
    git(r, 'commit', '-q', '--allow-empty', '-m', 'side');
    git(r, 'checkout', '-q', 'feat/x');
    git(r, 'stash', 'push', '-q', '-m', 'keep');
    git(r, 'merge', '-q', '--no-ff', '--no-commit', 'side');
    git(r, 'stash', 'pop', '-q');
    const out = commit(sh, r, d, ['a']);
    assert.match(out, /^STOP: .*in progress.*MERGE_HEAD/m, out);
    assert.equal(commits(r), 1);
    assert.ok(fs.existsSync(path.join(r, '.git', 'MERGE_HEAD')), 'MERGE_HEAD was cleared');
  });

  // The same half-done operations fix-pr-review's pre-commit check stops on.
  test(`${sh}: every operation in progress stops it before staging`, () => {
    for (const op of IN_PROGRESS) {
      const { d, r } = repo();
      markInProgress(path.join(r, '.git'), op, git(r, 'rev-parse', 'HEAD'));
      const out = commit(sh, r, d, ['a']);
      assert.match(out, new RegExp(`^STOP: a git operation is in progress \\(${op}\\)`, 'm'), `${op}: ${out}`);
      assert.equal(commits(r), 1);
    }
  });

  // A multi-commit cherry-pick paused on a conflict: once the resolution is committed with
  // `git commit`, CHERRY_PICK_HEAD is gone but the sequencer still holds the rest of the range.
  test(`${sh}: a paused multi-commit cherry-pick stops it, even after CHERRY_PICK_HEAD is gone`, () => {
    const { d, r } = repo();
    git(r, 'checkout', '-q', 'main');
    git(r, 'checkout', '-qb', 'side');
    for (const v of ['side1', 'side2']) {
      fs.writeFileSync(path.join(r, 'c'), `${v}\n`);
      git(r, 'add', 'c'); git(r, 'commit', '-qm', v);
    }
    git(r, 'checkout', '-q', 'feat/x');
    fs.writeFileSync(path.join(r, 'c'), 'mine\n');
    git(r, 'add', 'c'); git(r, 'commit', '-qm', 'mine');
    spawnSync('git', ['cherry-pick', 'main..side'], { cwd: r, env, encoding: 'utf8' });
    fs.writeFileSync(path.join(r, 'c'), 'resolved\n');
    git(r, 'add', 'c'); git(r, 'commit', '-qm', 'resolved');
    assert.ok(!fs.existsSync(path.join(r, '.git', 'CHERRY_PICK_HEAD')), 'precondition: CHERRY_PICK_HEAD is gone');
    assert.ok(fs.existsSync(path.join(r, '.git', 'sequencer')), 'precondition: the sequencer is still there');
    const before = commits(r);
    const out = commit(sh, r, d, ['a']);
    assert.match(out, /^STOP: .*in progress.*sequencer/m, out);
    assert.equal(commits(r), before);
  });

  // The remote switched its default branch to trunk; this clone's cached origin/HEAD still says main.
  test(`${sh}: a stale cached origin/HEAD doesn't leave the remote's new default unprotected`, () => {
    const { d, r } = repo('trunk');
    const bare = path.join(d, 'origin.git');
    git(d, 'init', '-q', '--bare', '-b', 'main', bare);
    git(r, 'remote', 'add', 'origin', bare);
    git(r, 'push', '-q', 'origin', 'main', 'trunk');
    git(r, 'fetch', '-q', 'origin');
    git(r, 'remote', 'set-head', 'origin', 'main');
    git(bare, 'symbolic-ref', 'HEAD', 'refs/heads/trunk');
    assert.equal(git(r, 'symbolic-ref', 'refs/remotes/origin/HEAD'), 'refs/remotes/origin/main', 'precondition: the cache is stale');
    const out = commit(sh, r, d, ['a']);
    assert.match(out, /^STOP: trunk is protected/m, out);
    assert.equal(commits(r), 1);
  });

  // The documented listing prints every untracked file as its own record, with its name unquoted.
  test(`${sh}: paths copied from the documented listing commit, a directory or quoted name is refused`, () => {
    const { d, r } = repo();
    fs.mkdirSync(path.join(r, 'new'));
    fs.writeFileSync(path.join(r, 'new', 'one'), '1\n');
    fs.writeFileSync(path.join(r, 'new', 'two'), '2\n');
    fs.writeFileSync(path.join(r, 'my file'), 'x\n');
    const listing = skill.match(/^1\. .*?`(git status [^`]*)`/m);
    assert.ok(listing, 'step 1 names the listing command');
    const res = spawnSync('sh', ['-c', listing[1]], { cwd: r, env, encoding: 'utf8' });
    const records = res.stdout.split('\n').filter(Boolean).map(l => l.slice(3));
    assert.ok(records.includes('my file') && records.includes('new/one') && records.includes('new/two'), res.stdout);
    assert.ok(!records.includes('new/'), res.stdout);

    for (const bad of [['new/'], ['"my file"']]) {
      const out = commit(sh, r, d, bad);
      assert.match(out, /^STOP: .*not changed files/m, `${bad}: ${out}`);
      assert.equal(commits(r), 1);
      assert.equal(git(r, 'diff', '--cached', '--name-only'), '');
    }
    const out = commit(sh, r, d, ['my file', 'new/one']);
    assert.doesNotMatch(out, /STOP|fatal/, out);
    assert.deepEqual(committed(r).sort(), ['my file', 'new/one']);
  });

  // A tracked file moved and its new name added with -N: the listing gives each path its own record
  // with a status, so both are listed and the commit removes the old one.
  test(`${sh}: an unstaged rename lists both paths, and the commit drops the old one`, () => {
    const { d, r } = repo();
    fs.writeFileSync(path.join(r, 'kept'), Array.from({ length: 20 }, (_, i) => `line ${i}\n`).join(''));
    git(r, 'add', 'kept'); git(r, 'commit', '-qm', 'kept');
    fs.renameSync(path.join(r, 'kept'), path.join(r, 'renamed'));
    git(r, 'add', '-N', 'renamed');
    const listing = skill.match(/^1\. .*?`(git status [^`]*)`/m);
    const res = spawnSync('sh', ['-c', listing[1]], { cwd: r, env, encoding: 'utf8' });
    const lines = res.stdout.split('\n').filter(Boolean);
    assert.ok(lines.includes(' D kept') && lines.includes(' A renamed'), res.stdout);
    const out = commit(sh, r, d, lines.filter(l => / (kept|renamed)$/.test(l)).map(l => l.slice(3)));
    assert.doesNotMatch(out, /STOP|fatal/, out);
    assert.deepEqual(git(r, 'ls-tree', '--name-only', 'HEAD').split('\n').sort(), ['a', 'other', 'renamed']);
  });

  // An intent-to-add entry passes the staged check (diff --cached doesn't show it), so it is index
  // state the cleanup after a failed commit must leave alone.
  test(`${sh}: a failed commit unstages only the listed paths`, () => {
    const { d, r } = repo();
    fs.writeFileSync(path.join(r, 'newf'), 'n\n');
    git(r, 'add', '-N', 'newf');
    fs.writeFileSync(path.join(r, '.git', 'hooks', 'pre-commit'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
    const out = commit(sh, r, d, ['a']);
    assert.match(out, /^STOP: git add or git commit failed/m, out);
    assert.equal(git(r, 'ls-files', 'newf'), 'newf', 'the cleanup reached past the listed paths');
    assert.equal(git(r, 'diff', '--cached', '--name-only'), '');
  });

  test(`${sh}: run from a subdirectory, it reads the list from the repository root`, () => {
    const { d, r } = repo();
    fs.mkdirSync(path.join(r, 'src', 'src'), { recursive: true });
    fs.writeFileSync(path.join(r, 'src', 'a'), '1\n');
    fs.writeFileSync(path.join(r, 'src', 'src', 'a'), '1\n');
    const out = commit(sh, r, d, ['src/a'], 'fix: change src/a\n', path.join(r, 'src'));
    assert.doesNotMatch(out, /STOP|fatal/, out);
    assert.deepEqual(committed(r), ['src/a']);
  });

  test(`${sh}: a newline path outside the current directory still stops it`, () => {
    const { d, r } = repo();
    fs.mkdirSync(path.join(r, 'src'));
    fs.writeFileSync(path.join(r, 'two\nlines'), 'x\n');
    const out = commit(sh, r, d, ['a'], 'fix: change a\n', path.join(r, 'src'));
    assert.match(out, /^STOP: .*newline/m, out);
  });

  test(`${sh}: a remote not named origin still protects its default branch`, () => {
    const { d, r } = repo('trunk');
    const bare = path.join(d, 'up.git');
    git(d, 'init', '-q', '--bare', '-b', 'trunk', bare);
    git(r, 'push', '-q', bare, 'HEAD:refs/heads/trunk');
    const c = path.join(d, 'c');
    git(d, 'clone', '-q', '-o', 'upstream', bare, c);
    fs.writeFileSync(path.join(c, 'a'), '3\n');
    const out = commit(sh, c, d, ['a'], 'fix: change a\n', c);
    assert.match(out, /^STOP: trunk is protected/m, out);
    assert.equal(commits(c), 1);
  });

  test(`${sh}: the branch's configured remote wins over origin, and one remote of any name is used`, () => {
    const { d, r } = repo('trunk');
    const bare = path.join(d, 'up.git');
    git(d, 'init', '-q', '--bare', '-b', 'trunk', bare);
    git(r, 'push', '-q', bare, 'HEAD:refs/heads/trunk');
    git(r, 'remote', 'add', 'upstream', bare);
    let out = commit(sh, r, d, ['a']);
    assert.match(out, /^STOP: trunk is protected/m, `one remote named upstream: ${out}`);
    git(r, 'remote', 'add', 'origin', path.join(d, 'missing.git'));
    git(r, 'config', 'branch.trunk.remote', 'upstream');
    out = commit(sh, r, d, ['a']);
    assert.match(out, /^STOP: trunk is protected/m, `configured upstream: ${out}`);
    assert.equal(commits(r), 1);
  });

  test(`${sh}: with several remotes and none configured for the branch, it falls back to origin`, () => {
    const { d, r } = repo('feat/y');
    const bare = path.join(d, 'o.git');
    git(d, 'init', '-q', '--bare', '-b', 'trunk', bare);
    git(r, 'push', '-q', bare, 'HEAD:refs/heads/trunk');
    git(r, 'remote', 'add', 'origin', bare);
    git(r, 'remote', 'add', 'fork', path.join(d, 'missing.git'));
    git(r, 'checkout', '-qb', 'trunk');
    const out = commit(sh, r, d, ['a']);
    assert.match(out, /^STOP: trunk is protected/m, out);
  });

  test(`${sh}: with several remotes, no origin and none configured for the branch, it stops`, () => {
    const { d, r } = repo();
    git(r, 'remote', 'add', 'one', path.join(d, 'one.git'));
    git(r, 'remote', 'add', 'two', path.join(d, 'two.git'));
    const out = commit(sh, r, d, ['a']);
    assert.match(out, /^STOP: .*default branch/m, out);
    assert.equal(commits(r), 1);
  });

  test(`${sh}: a repository with no remote commits as before`, () => {
    const { d, r } = repo('trunk');
    const out = commit(sh, r, d, ['a']);
    assert.doesNotMatch(out, /STOP/, out);
    assert.equal(commits(r), 2);
  });

  test(`${sh}: a deleted file is committed as a deletion`, () => {
    const { d, r } = repo();
    fs.rmSync(path.join(r, 'a'));
    const out = commit(sh, r, d, ['a']);
    assert.doesNotMatch(out, /STOP|fatal/, out);
    assert.deepEqual(committed(r), ['a']);
    assert.equal(git(r, 'ls-files', 'a'), '');
  });

  test(`${sh}: a changed path with a newline in its name stops it before staging`, () => {
    const { d, r } = repo();
    fs.writeFileSync(path.join(r, 'two\nlines'), 'x\n');
    fs.writeFileSync(path.join(r, 'two'), 'x\n');
    const out = commit(sh, r, d, ['two', 'lines']);
    assert.match(out, /^STOP: .*newline/m, out);
    assert.equal(commits(r), 1);
    assert.equal(git(r, 'diff', '--cached', '--name-only'), '');
  });

  // The newline scan fails closed: when the listing, the scan or the staged check can't run, it
  // stops before staging anything instead of reading an empty answer as "no newlines".
  const stub = (d, name, fails) => {
    const bin = path.join(d, 'bin');
    fs.mkdirSync(bin, { recursive: true });
    const real = spawnSync('sh', ['-c', `command -v ${name}`], { encoding: 'utf8' }).stdout.trim();
    fs.writeFileSync(path.join(bin, name), `#!/bin/sh\nfor a in "$@"; do [ "$a" = ${fails} ] && exit 1; done\nexec ${real} "$@"\n`, { mode: 0o755 });
    return { PATH: `${bin}:${process.env.PATH}` };
  };

  test(`${sh}: a failed listing of the changed paths stops it before staging`, () => {
    const { d, r } = repo();
    const out = commit(sh, r, d, ['a'], undefined, r, stub(d, 'git', 'ls-files'));
    assert.match(out, /^STOP: /m, out);
    assert.equal(commits(r), 1);
    assert.equal(git(r, 'diff', '--cached', '--name-only'), '');
  });

  test(`${sh}: a failed newline scan stops it before staging`, () => {
    const { d, r } = repo();
    const out = commit(sh, r, d, ['a'], undefined, r, stub(d, 'tr', '-cd'));
    assert.match(out, /^STOP: /m, out);
    assert.equal(commits(r), 1);
    assert.equal(git(r, 'diff', '--cached', '--name-only'), '');
  });

  test(`${sh}: an unreadable index stops it before staging`, () => {
    const { d, r } = repo();
    const out = commit(sh, r, d, ['a'], undefined, r, stub(d, 'git', '--cached'));
    assert.match(out, /^STOP: /m, out);
    assert.equal(commits(r), 1);
  });

  // The changed-path listing names files unrelated to the commit, so its scratch files live in an
  // owner-only directory, gone afterwards, whether the block commits or stops. A stub wc, called
  // mid-scan while they exist, records any that another user could read.
  for (const files of [['a'], ['missing-file']]) {
    test(`${sh}: scratch files stay private and are removed (${files[0]})`, () => {
      const { d, r } = repo();
      const tmp = path.join(d, 'tmp'); fs.mkdirSync(tmp);
      const bin = path.join(path.dirname(d), `${path.basename(d)}-bin`); fs.mkdirSync(bin); dirs.push(bin);
      const rec = path.join(bin, 'rec');
      const realWc = spawnSync('sh', ['-c', 'command -v wc'], { encoding: 'utf8' }).stdout.trim();
      fs.writeFileSync(path.join(bin, 'wc'), `#!/bin/sh\n{ find "${tmp}" -perm -004 ! -type d; find "${tmp}" -mindepth 1 -type d -perm -004; ls "${d}" | grep '^list\\.'; } >> "${rec}" 2>&1\nexec ${realWc} "$@"\n`, { mode: 0o755 });
      const list = path.join(d, 'list'); const msg = path.join(d, 'msg');
      fs.writeFileSync(list, files.map(f => `${f}\n`).join('')); fs.writeFileSync(msg, 'fix: change a\n');
      const res = spawnSync(sh, ['-c', `umask 022; exec ${sh} "$@"`, sh, COMMIT, list, msg], { cwd: r, env: { ...env, TMPDIR: tmp, PATH: `${bin}:${process.env.PATH}` }, encoding: 'utf8' });
      const out = `${res.stdout}${res.stderr}`;
      assert.ok(fs.existsSync(rec), `the scan never ran: ${out}`);
      assert.equal(fs.readFileSync(rec, 'utf8'), '', 'a scratch file was readable by others or sat beside the list');
      assert.deepEqual(fs.readdirSync(tmp), [], 'the scratch directory was left behind');
      assert.deepEqual(fs.readdirSync(d).filter(n => n.startsWith('list.')), []);
    });
  }

  // macOS's mktemp -d ignores TMPDIR, so the test above looks at an empty directory there. With a
  // mktemp that makes the scratch directory where the test looks, the files' modes are seen on
  // every platform: the caller's umask is 022, and they are still owner-only.
  const scratchRun = (mktempBody) => {
    const { d, r } = repo();
    const tmp = path.join(d, 'tmp'); fs.mkdirSync(tmp);
    const bin = path.join(path.dirname(d), `${path.basename(d)}-bin`); fs.mkdirSync(bin); dirs.push(bin);
    const rec = path.join(bin, 'rec');
    const real = (name) => spawnSync('sh', ['-c', `command -v ${name}`], { encoding: 'utf8' }).stdout.trim();
    fs.writeFileSync(path.join(bin, 'mktemp'), `#!/bin/sh\n[ "$1" = -d ] || exec ${real('mktemp')} "$@"\n${mktempBody(tmp)}\n`, { mode: 0o755 });
    fs.writeFileSync(path.join(bin, 'wc'), `#!/bin/sh\n{ ls "${tmp}/scratch" | sed 's/^/seen: /'; find "${tmp}" -perm -004 ! -type d; find "${tmp}" -perm -040 ! -type d; } >> "${rec}" 2>&1\nexec ${real('wc')} "$@"\n`, { mode: 0o755 });
    const list = path.join(d, 'list'); const msg = path.join(d, 'msg');
    fs.writeFileSync(list, 'a\n'); fs.writeFileSync(msg, 'fix: change a\n');
    const res = spawnSync(sh, ['-c', `umask 022; exec ${sh} "$@"`, sh, COMMIT, list, msg], { cwd: r, env: { ...env, PATH: `${bin}:${process.env.PATH}` }, encoding: 'utf8' });
    return { r, tmp, out: `${res.stdout}${res.stderr}`, rec: fs.existsSync(rec) ? fs.readFileSync(rec, 'utf8') : null };
  };

  test(`${sh}: scratch files are owner-only under a wider umask, wherever mktemp puts them`, () => {
    const s = scratchRun((tmp) => `mkdir -m 700 "${tmp}/scratch" && echo "${tmp}/scratch"`);
    assert.equal(commits(s.r), 2, s.out);
    assert.ok(s.rec !== null, `the scan never ran: ${s.out}`);
    const seen = s.rec.split('\n').filter((l) => l.startsWith('seen: '));
    assert.ok(seen.includes('seen: changed') && seen.includes('seen: staged'), `the scratch files weren't where the test looked: ${s.rec}`);
    assert.deepEqual(s.rec.split('\n').filter((l) => l && !l.startsWith('seen: ')), [], 'a scratch file was readable by group or others');
    assert.deepEqual(fs.readdirSync(s.tmp), [], 'the scratch directory was left behind');
  });

  test(`${sh}: a scratch directory it can't write to stops it, and is removed`, () => {
    const s = scratchRun((tmp) => `mkdir -m 500 "${tmp}/scratch" && echo "${tmp}/scratch"`);
    assert.match(s.out, /^STOP: cannot make a private scratch directory$/m, s.out);
    assert.equal(commits(s.r), 1, 'nothing is committed');
    assert.deepEqual(fs.readdirSync(s.tmp), [], 'the scratch directory was left behind');
  });

  test(`${sh}: hostile branch and file names are committed, never run`, () => {
    const { d, r } = repo(HOSTILE);
    fs.writeFileSync(path.join(r, HOSTILE_FILE), 'x\n');
    fs.writeFileSync(path.join(r, '"quoted'), 'x\n');
    const out = commit(sh, r, d, [HOSTILE_FILE, '"quoted']);
    assert.doesNotMatch(out, /STOP|fatal/, out);
    assert.deepEqual(committed(r).sort(), ['"quoted', HOSTILE_FILE].sort());
    assert.ok(!fs.existsSync(path.join(r, 'PWNED')) && !fs.existsSync(path.join(d, 'PWNED')));
  });
}

// Called through an installed skill's symlink, the script finds the shared functions beside it, and a
// copied skill finds the installed ones. With neither it stops, instead of reading a missing
// `bounded` as a remote that didn't answer.
test('a symlinked skill commits, a copied one only with the shared functions installed', () => {
  const linked = repo();
  fs.symlinkSync(path.dirname(path.dirname(COMMIT)), path.join(linked.d, 'git-commit'));
  const copied = repo();
  fs.mkdirSync(path.join(copied.d, 'a/b/scripts'), { recursive: true });
  fs.copyFileSync(COMMIT, path.join(copied.d, 'a/b/scripts/commit.sh'));
  const run = ({ d, r }, script) => {
    fs.writeFileSync(path.join(d, 'list'), 'a\n'); fs.writeFileSync(path.join(d, 'msg'), 'fix: change a\n');
    return runSkillScript('sh', script, [path.join(d, 'list'), path.join(d, 'msg')], { cwd: r, env: { ...env, HOME: path.join(d, 'home') } });
  };
  assert.doesNotMatch(run(linked, path.join(linked.d, 'git-commit/scripts/commit.sh')), /STOP/);
  assert.equal(commits(linked.r), 2);
  assert.match(run(copied, path.join(copied.d, 'a/b/scripts/commit.sh')), /^STOP: .*git\.sh is missing/);
  assert.equal(commits(copied.r), 1);
  fs.mkdirSync(path.join(copied.d, 'home/.config/devkit/share'), { recursive: true });
  fs.symlinkSync(path.join(path.dirname(COMMIT), '../../../share/shell'), path.join(copied.d, 'home/.config/devkit/share/shell'));
  assert.doesNotMatch(run(copied, path.join(copied.d, 'a/b/scripts/commit.sh')), /STOP/);
  assert.equal(commits(copied.r), 2);
});

test('the newline scan counts bytes in the C locale', () => {
  const block = fs.readFileSync(COMMIT, 'utf8');
  assert.match(block, /LC_ALL=C tr -cd '\\n'/);
  assert.match(block, /LC_ALL=C wc -c/);
});
