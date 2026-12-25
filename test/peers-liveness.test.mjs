import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';

const peers = fs.readFileSync(new URL('../skills/pr-review/PEERS.md', import.meta.url), 'utf8');

const script = (name) => fs.readFileSync(new URL(`../skills/pr-review/scripts/${name}.sh`, import.meta.url), 'utf8');

// The script's own check, run as the shell runs it, so the script and the test can't drift apart.
function verdictCheck() {
  const m = script('answer-live').match(/^grep -q -E '([^']+)' "\$f" \|\| echo "dead: no verdict line"$/m);
  assert.ok(m, 'answer-live.sh has a verdict grep');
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

test('claude is checked exactly as agy is', () => {
  assert.equal(peerBlocks('claude')[1], peerBlocks('agy')[1]);
});

test('claude is a fallback peer, skipped under Claude Code', () => {
  assert.match(peers, /fallback order:\*\* `codex`, then `agy`, then `claude`/);
  assert.match(peers, /`claude` under Claude Code/);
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
  const codex = script('codex-launch').replaceAll('"$O"', '"<output-file>"');
  const launches = `${codex}\n${peers}`.split('\n').filter((l) => l.includes('devkit-exit:') && l.includes('>> "<output-file>"'));
  assert.ok(launches.length >= 5, 'codex, and agy and claude with their resume lines');
  for (const l of launches) assert.match(l, /; printf '\\ndevkit-exit: %s\\n' "\$\?" >> "<output-file>"$/);
});

// A touched path comes from the PR, so a peer reads the copies pr-review made, never a path it pastes.
test('every launch line hands the peer the touched-file copies and pastes no touched path', () => {
  for (const name of ['codex', 'agy', 'claude']) assert.match(peerBlocks(name)[0], /<files>/, name);
  assert.doesNotMatch(peers, /<path>/);
  assert.match(peers, /^\| `<files>` \|/m);
});

test('the rubric never puts a touched path inside double quotes in a command', () => {
  const rubric = fs.readFileSync(new URL('../skills/adversarial-reviewer/SKILL.md', import.meta.url), 'utf8');
  const section = rubric.slice(rubric.indexOf('## Reading touched files'), rubric.indexOf('## Procedure'));
  assert.doesNotMatch(section, /"[^"\n]*<path>[^"\n]*"/);
  assert.match(section, /<files>|index/);
});

test('the rubric\'s standalone mode check lists from the repository root', () => {
  const rubric = fs.readFileSync(new URL('../skills/adversarial-reviewer/SKILL.md', import.meta.url), 'utf8');
  assert.match(rubric, /git ls-tree --full-tree <head> -- '<path>'/);
});

// An uncommitted diff is read from disk, so a symlink anywhere along the path, not only at its end,
// can lead outside the checkout.
test('the rubric\'s working-tree check refuses a symlink at the path or in any directory above it', () => {
  const rubric = fs.readFileSync(new URL('../skills/adversarial-reviewer/SKILL.md', import.meta.url), 'utf8');
  const m = rubric.match(/^p='<path>'; .*$/m);
  assert.ok(m, 'the rubric has the working-tree check');
  const d = fs.mkdtempSync(path.join(tmp, 'wtcheck-'));
  fs.mkdirSync(path.join(d, 'a/b'), { recursive: true });
  fs.writeFileSync(path.join(d, 'a/b/f.txt'), 'x\n');
  fs.mkdirSync(path.join(d, 'outside'));
  fs.writeFileSync(path.join(d, 'outside/f.txt'), 'secret\n');
  fs.symlinkSync(path.join(d, 'outside'), path.join(d, 'a/link'));
  fs.symlinkSync(path.join(d, 'outside/f.txt'), path.join(d, 'a/b/file-link.txt'));
  const ok = (p) => spawnSync('sh', ['-c', m[0].replaceAll('<path>', p)], { cwd: d, encoding: 'utf8' }).stdout === 'ok\n';
  assert.ok(ok('a/b/f.txt'));
  assert.ok(!ok('a/link/f.txt'), 'a symlinked directory');
  assert.ok(!ok('a/b/file-link.txt'), 'a symlinked file');
  assert.ok(!ok('a/b/missing.txt'), 'a missing file');
  assert.ok(!ok('a/b'), 'a directory');
});

test('the custom peer example reviews the pinned head, not the live HEAD', () => {
  const setup = fs.readFileSync(new URL('../share/workflow-setup.md', import.meta.url), 'utf8');
  assert.doesNotMatch(setup, /\.\.\.HEAD/);
  assert.match(setup, /<base>\.\.\.<head>/);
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
const SKILL_DIR = path.resolve(import.meta.dirname, '../skills/pr-review');
const SESSION = '11111111-2222-4333-8444-555555555555';
const NAME = '[review]-pr-review-7-20261207-aBc123';
const skill = fs.readFileSync(new URL('../skills/pr-review/SKILL.md', import.meta.url), 'utf8');
const reReview = fs.readFileSync(new URL('../skills/pr-review/re-review.md', import.meta.url), 'utf8');
const peerSessions = reReview.slice(reReview.indexOf('## Peer sessions'));
const peerResults = skill.slice(skill.indexOf('**Peer results.**'), skill.indexOf('10. **Questions.**'));
const argsOf = (w) => fs.readFileSync(path.join(w.d, 'args'), 'utf8').split('\n');

function filler() {
  const section = peers.slice(peers.indexOf('## Placeholders'), peers.indexOf('## codex'));
  const preamble = section.match(/```bash\n([\s\S]*?)```/);
  assert.ok(preamble, 'PEERS.md has a preamble block');
  const vars = Object.fromEntries([...section.matchAll(/^\| `(<[\w-]+>)` \| `(\$\w+)`/gm)].map((m) => [m[1], m[2]]));
  assert.deepEqual(Object.keys(vars).sort(), ['<base>', '<head>', '<worktree>']);
  return (block, run, values) => {
    let s = (preamble[1] + block).replaceAll('<run>', run).replaceAll('<skill>', SKILL_DIR);
    for (const [k, v] of Object.entries(vars)) s = s.replaceAll(k, v);
    for (const [k, v] of Object.entries(values)) s = s.replaceAll(k, v);
    return s;
  };
}

function peerBlocks(name) {
  const start = peers.indexOf(`\n## ${name}\n`);
  assert.ok(start >= 0, `PEERS.md has a ## ${name} section`);
  const end = peers.indexOf('\n## ', start + 1);
  const section = peers.slice(start, end < 0 ? undefined : end);
  return [...section.matchAll(/```bash\n([\s\S]*?)```/g)].map((m) => m[1]);
}

// A checkout with a hostile directory name holding the PR head, one commit past its parent. The
// stub CLIs record their arguments, their working directory and the commit it holds; with
// MOVE_LIVE set, the stub first moves the live checkout, as a branch switch mid-review would.
function world(sh, name, { linked = false } = {}) {
  const d = fs.mkdtempSync(path.join(tmp, `${sh}-${name}-`));
  const wt = path.join(d, 'wt$(touch${IFS}PWNED)');
  const run = path.join(d, 'run');
  git(d, 'init', '-q', '-b', 'main', wt);
  for (const c of ['one', 'two']) { fs.writeFileSync(path.join(wt, c), `${c}\n`); git(wt, 'add', '-A'); git(wt, 'commit', '-qm', c); }
  const head = git(wt, 'rev-parse', 'HEAD');
  fs.mkdirSync(path.join(run, 'pr'), { recursive: true });
  for (const [k, v] of Object.entries({ WT: wt, BASE_OID: BASE, HEAD_OID: head })) fs.writeFileSync(path.join(run, 'pr', k), `${v}\n`);
  fs.mkdirSync(path.join(d, 'bin'));
  for (const cli of ['codex', 'agy', 'claude']) {
    fs.writeFileSync(path.join(d, 'bin', cli), `#!/bin/sh\n[ -z "$MOVE_LIVE" ] || git -C "$MOVE_LIVE" checkout -q --detach HEAD~1\nprintf '%s\\n' "$@" > "${d}/args"\npwd > "${d}/cwd"\ngit rev-parse HEAD > "${d}/seen"\nprintf 'workdir: %s\\ncodex\\nThe change looks fine.\\n' "$(pwd -P)"\n`, { mode: 0o755 });
  }
  // codex prints its workdir canonicalised; a snapshot reached through a symlink (macOS /tmp) differs.
  if (linked) fs.symlinkSync(run, path.join(d, 'runlink'));
  const snapshot = path.join(linked ? path.join(d, 'runlink') : run, `${name}-head`);
  const values = { '<output-file>': path.join(run, `${name}.md`), '<rubric>': path.join(run, 'rubric.md'), '<intent>': `${run}/intent.md,${run}/rules.md`, '<snapshot>': snapshot, '<files>': path.join(run, 'head/index'), '<session>': SESSION, '<name>': NAME };
  const spawn = (block, env = {}, cwd = undefined) => spawnSync(sh, ['-c', filler()(block, run, values)], { cwd, env: { ...isolated.env, ...env, PATH: `${d}/bin:${isolated.env.PATH}` }, encoding: 'utf8' });
  const exec = (block, env = {}, cwd = undefined) => { const r = spawn(block, env, cwd); return `${r.stdout}${r.stderr}`; };
  // The snapshot as the codex launch line leaves it, for liveness checks run on a hand-written transcript.
  // Like a launch, it drops the previous run's liveness record.
  const snap = () => {
    fs.rmSync(`${values['<output-file>']}.live`, { force: true });
    if (!fs.existsSync(snapshot)) git(wt, 'worktree', 'add', '-q', '--detach', snapshot, head);
    return snapshot;
  };
  return { d, wt, run, head, snapshot, snap, out: values['<output-file>'], exec, spawn, pwned: () => fs.existsSync(path.join(d, 'PWNED')) || fs.existsSync(path.join(wt, 'PWNED')) };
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

  test(`${sh}: a model given to the codex launch goes before review, and none is named without one`, () => {
    const w = world(sh, 'codex');
    const [launch] = peerBlocks('codex');
    w.exec(launch);
    assert.ok(!argsOf(w).includes('-m'));
    fs.rmSync(w.snapshot, { recursive: true, force: true });
    git(w.wt, 'worktree', 'prune');
    w.exec(launch.trimEnd() + ' "gpt x"');
    const args = argsOf(w);
    assert.equal(args[args.indexOf('-m') + 1], 'gpt x');
    assert.ok(args.indexOf('-m') < args.indexOf('review'));
  });

  // On a re-review codex's native range is the delta: it diffs against the range's start, which
  // step 4 left in <run>/pr/PREV_HEAD.
  test(`${sh}: on a re-review the codex launch line diffs against the previous head, unless the range holds a merge`, () => {
    const [launch] = peerBlocks('codex');
    const baseOf = (w) => { const args = argsOf(w); return args[args.indexOf('--base') + 1]; };
    const w = world(sh, 'codex');
    const prev = git(w.wt, 'rev-parse', 'HEAD~1');
    fs.writeFileSync(path.join(w.run, 'pr/PREV_HEAD'), `${prev}\n`);
    w.exec(launch);
    assert.equal(baseOf(w), prev, 'the range since the previous review');

    const hostile = world(sh, 'codex');
    fs.writeFileSync(path.join(hostile.run, 'pr/PREV_HEAD'), '$(touch PWNED)\n');
    hostile.exec(launch);
    assert.equal(baseOf(hostile), BASE, 'not a commit id: the PR\'s base');
    assert.ok(!hostile.pwned());

    const gone = world(sh, 'codex');
    fs.writeFileSync(path.join(gone.run, 'pr/PREV_HEAD'), `${'e'.repeat(40)}\n`);
    gone.exec(launch);
    assert.equal(baseOf(gone), BASE, 'an id that names no commit here: the PR\'s base');

    // A merge inside the range: the native diff would carry the merged side's changes too.
    const m = world(sh, 'codex');
    git(m.wt, 'checkout', '-q', '-b', 'side', 'HEAD~1');
    fs.writeFileSync(path.join(m.wt, 'three'), 'three\n'); git(m.wt, 'add', '-A'); git(m.wt, 'commit', '-qm', 'three');
    git(m.wt, 'checkout', '-q', 'main');
    git(m.wt, 'merge', '-q', '--no-ff', '--no-edit', 'side');
    fs.writeFileSync(path.join(m.run, 'pr/HEAD_OID'), `${git(m.wt, 'rev-parse', 'HEAD')}\n`);
    fs.writeFileSync(path.join(m.run, 'pr/PREV_HEAD'), `${m.head}\n`);
    m.exec(launch);
    assert.equal(baseOf(m), BASE, 'the full PR range, which the rubric paragraph narrows to delta.diff');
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
    assert.ok(!fs.existsSync(w.snapshot), 'a dead run removes the snapshot too');
  });

  // A post-checkout hook can come from the PR head itself (a worktree-relative core.hooksPath), so
  // making the snapshot must not run one. The repo config here overrides the test's global
  // hooksPath=/dev/null, as a real repository's would.
  test(`${sh}: making the codex snapshot runs no checkout hook`, () => {
    const w = world(sh, 'codex');
    const hooks = path.join(w.d, 'hooks');
    fs.mkdirSync(hooks);
    fs.writeFileSync(path.join(hooks, 'post-checkout'), `#!/bin/sh\ntouch "${w.d}/HOOKED"\n`, { mode: 0o755 });
    git(w.wt, 'config', 'core.hooksPath', hooks);
    git(w.wt, 'checkout', '-q', '--detach', 'HEAD');
    assert.ok(fs.existsSync(path.join(w.d, 'HOOKED')), 'the hook is live in this repository');
    fs.rmSync(path.join(w.d, 'HOOKED'));
    w.exec(peerBlocks('codex')[0]);
    assert.ok(fs.existsSync(path.join(w.d, 'args')), 'codex ran');
    assert.ok(!fs.existsSync(path.join(w.d, 'HOOKED')), 'a checkout hook ran on the snapshot');
  });

  const liveTranscript = (w) => fs.writeFileSync(w.out, `workdir: ${w.snap()}\ncodex\nThe change looks fine.\ndevkit-exit: 0\n`);
  const removed = (w) => {
    assert.ok(!fs.existsSync(w.snapshot), 'the check removes the snapshot');
    assert.doesNotMatch(git(w.wt, 'worktree', 'list', '--porcelain'), /codex-head/);
  };

  test(`${sh}: codex liveness counts a snapshot with a new file in it as dead, and removes it`, () => {
    const w = world(sh, 'codex');
    liveTranscript(w);
    fs.writeFileSync(path.join(w.snapshot, 'new'), 'x\n');
    assert.match(w.exec(peerBlocks('codex')[1]), /dead: the snapshot was changed/);
    removed(w);
  });

  // git status failing prints nothing on stdout, which must not read as a clean snapshot.
  test(`${sh}: codex liveness counts a snapshot git can't read the status of as dead`, () => {
    const w = world(sh, 'codex');
    liveTranscript(w);
    fs.writeFileSync(path.join(git(w.snapshot, 'rev-parse', '--path-format=absolute', '--git-dir'), 'index'), 'not an index\n');
    assert.equal(git(w.snapshot, 'rev-parse', 'HEAD'), w.head, 'HEAD still reads');
    assert.match(w.exec(peerBlocks('codex')[1]), /dead: cannot read the snapshot's status/);
  });

  // The checkout under review can be removed while codex works; the snapshot still goes.
  test(`${sh}: codex liveness removes the snapshot without the checkout under review`, () => {
    const w = world(sh, 'codex');
    liveTranscript(w);
    fs.writeFileSync(path.join(w.run, 'pr/WT'), `${path.join(w.d, 'gone')}\n`);
    assert.equal(w.exec(peerBlocks('codex')[1]), '');
    removed(w);
  });

  test(`${sh}: a snapshot codex liveness can't remove is a note on stderr, never stdout`, () => {
    const w = world(sh, 'codex');
    liveTranscript(w);
    git(w.wt, 'worktree', 'lock', w.snapshot);
    const r = w.spawn(peerBlocks('codex')[1]);
    assert.equal(r.stdout, '', 'a live run prints nothing on stdout');
    assert.match(r.stderr, /note: could not remove the snapshot/);
    git(w.wt, 'worktree', 'unlock', w.snapshot);
  });

  // A smudge or clean filter's helper can come from the PR head, so no filter may run while the
  // snapshot is made or checked.
  test(`${sh}: making and checking the codex snapshot runs no checkout filter`, () => {
    const w = world(sh, 'codex');
    fs.writeFileSync(path.join(w.wt, '.gitattributes'), '* filter=evil\n');
    git(w.wt, 'add', '-A'); git(w.wt, 'commit', '-qm', 'attrs');
    const head = git(w.wt, 'rev-parse', 'HEAD');
    fs.writeFileSync(path.join(w.run, 'pr/HEAD_OID'), `${head}\n`);
    git(w.wt, 'config', 'filter.evil.smudge', `touch "${w.d}/FILTERED"; cat`);
    git(w.wt, 'config', 'filter.evil.clean', `touch "${w.d}/FILTERED"; cat`);
    const [launch, check] = peerBlocks('codex');
    w.exec(launch);
    assert.ok(fs.existsSync(path.join(w.d, 'args')), 'codex ran');
    assert.ok(!fs.existsSync(path.join(w.d, 'FILTERED')), 'a filter ran while making the snapshot');
    fs.utimesSync(path.join(w.snapshot, 'one'), new Date(), new Date(Date.now() + 5000));
    assert.equal(w.exec(check), '');
    assert.ok(!fs.existsSync(path.join(w.d, 'FILTERED')), 'a filter ran while checking the snapshot');
  });

  // $GIT_DIR/info/attributes is shared by every worktree of the repository and no flag turns it
  // off, so a filter it selects would run on the PR's files while the snapshot is made or checked.
  const infoAttributes = (w) => {
    const file = git(w.wt, 'rev-parse', '--path-format=absolute', '--git-path', 'info/attributes');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    git(w.wt, 'config', 'filter.evil.smudge', `touch "${w.d}/FILTERED"; cat`);
    git(w.wt, 'config', 'filter.evil.clean', `touch "${w.d}/FILTERED"; cat`);
    fs.writeFileSync(file, '[attr]innocent filter=evil\n* innocent\n');
    return file;
  };

  // git's own attribute lookup decides, under the attribute sources the checkout uses: a path whose
  // filter attribute is set or names a driver refuses codex. A comment, a path that merely says
  // "filter", an unset or unspecified filter, or a quoted pattern leaves codex free to run.
  const nofilter = path.join(SKILL_DIR, 'scripts/nofilter.sh');
  test(`${sh}: info/attributes refuses codex only when git finds a filter on a snapshot path`, () => {
    for (const name of ['codex-launch', 'codex-live']) assert.match(script(name), /bash "\$HERE\/nofilter\.sh"/, `${name} asks it`);
    const d = fs.mkdtempSync(path.join(tmp, 'attrs-'));
    const repo = path.join(d, 'r');
    git(d, 'init', '-q', repo);
    for (const name of ['x.bin', 'a filter b', 'src/filters/y.js', 'c.txt']) {
      fs.mkdirSync(path.dirname(path.join(repo, name)), { recursive: true });
      fs.writeFileSync(path.join(repo, name), `${name}\n`);
    }
    git(repo, 'add', '-A'); git(repo, 'commit', '-qm', 'files');
    const file = git(repo, 'rev-parse', '--path-format=absolute', '--git-path', 'info/attributes');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const run = (tree = 'HEAD', dir = repo) => spawnSync(sh, [nofilter, dir, tree], { env: isolated.env }).status === 0;
    const ok = (text) => { fs.writeFileSync(file, text); return run(); };
    for (const text of ['# a filter would run here\n', 'src/filters/** linguist-generated\n', '* -filter\n', '* !filter\n', '*.txt text eol=lf\n', '\n', '"a filter b" text\n', '[attr]innocent filter=evil\n', '* Filter=evil\n']) assert.ok(ok(text), JSON.stringify(text));
    for (const text of ['* filter\n', '*.bin filter=lfs diff=lfs\n', '[attr]innocent filter=evil\n* innocent\n', '*.bin -text filter=evil\r\n', '# fine\n*.bin   filter=lfs\n', '*.bin\rfilter=evil\n', '"a filter b" filter=evil\n']) assert.ok(!ok(text), JSON.stringify(text));
    fs.rmSync(file);
    assert.ok(run(), 'no info/attributes');
    // git paths are bytes: a name that isn't UTF-8 must not break the lookup under a UTF-8 locale.
    // The filesystem may refuse such a name, so the tree is built directly.
    const blob = spawnSync('git', ['-C', repo, 'hash-object', '-w', '--stdin'], { input: 'x\n', env: isolated.env, encoding: 'utf8' }).stdout.trim();
    const entry = Buffer.concat([Buffer.from(`100644 blob ${blob}\t`), Buffer.from([0xff]), Buffer.from('.txt\0')]);
    const tree = spawnSync('git', ['-C', repo, 'mktree', '-z'], { input: entry, env: isolated.env, encoding: 'utf8' }).stdout.trim();
    assert.match(tree, /^[0-9a-f]{40}$/);
    assert.ok(spawnSync(sh, [nofilter, repo, tree], { env: { ...isolated.env, LC_ALL: 'en_US.UTF-8' } }).status === 0, 'a non-UTF-8 path name under a UTF-8 locale');
    assert.ok(!run('no-such-tree'), 'a lookup that fails refuses');
    assert.ok(!run('HEAD', path.join(d, 'not-a-repo')), 'a lookup outside a repository refuses');
  });

  // `filter=unset` names a driver called "unset", and git prints the same word for it as for `-filter`;
  // likewise "unspecified". The words can't be told apart, so such a driver refuses codex outright.
  test(`${sh}: a filter driver named unset or unspecified refuses codex`, () => {
    for (const name of ['unset', 'unspecified']) {
      const d = fs.mkdtempSync(path.join(tmp, 'driver-'));
      const repo = path.join(d, 'r');
      git(d, 'init', '-q', repo);
      fs.writeFileSync(path.join(repo, 'x.bin'), 'x\n');
      git(repo, 'add', '-A'); git(repo, 'commit', '-qm', 'files');
      const file = git(repo, 'rev-parse', '--path-format=absolute', '--git-path', 'info/attributes');
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const run = () => spawnSync(sh, [nofilter, repo, 'HEAD'], { env: isolated.env }).status === 0;
      fs.writeFileSync(file, `* filter=${name}\n`);
      assert.ok(run(), `filter=${name} with no such driver runs nothing`);
      // The driver is real: a checkout under these attributes runs it.
      const ran = path.join(d, 'RAN');
      git(repo, 'config', `filter.${name}.smudge`, `sh -c 'touch "${ran}"; cat'`);
      git(repo, 'worktree', 'add', '-q', '--detach', path.join(d, 'wt'), 'HEAD');
      assert.ok(fs.existsSync(ran), `a driver named ${name} runs on checkout`);
      assert.ok(!run(), `a driver named ${name} is configured and selected`);
      fs.rmSync(file);
      assert.ok(!run(), `a driver named ${name} is configured: no attribute listing can rule it out`);
      git(repo, 'config', '--unset', `filter.${name}.smudge`);
      assert.ok(run(), 'no such driver again');
      // The driver can live in any configuration git reads for the checkout, under any spelling
      // of the section name; only the driver's own name is case-sensitive.
      const globalFile = isolated.env.GIT_CONFIG_GLOBAL;
      const before = fs.readFileSync(globalFile, 'utf8');
      try {
        fs.writeFileSync(globalFile, `${before}[FILTER "${name}"]\n\tClean = cat\n`);
        assert.ok(!run(), `a driver named ${name} in the user's configuration`);
        fs.writeFileSync(globalFile, `${before}[filter "${name.toUpperCase()}"]\n\tclean = cat\n`);
        assert.ok(run(), `a driver named ${name.toUpperCase()} is another driver, and git prints its name as written`);
        fs.writeFileSync(file, `* filter=${name.toUpperCase()}\n`);
        assert.ok(!run(), `a selected driver named ${name.toUpperCase()} is refused by its own name`);
        fs.rmSync(file);
      } finally { fs.writeFileSync(globalFile, before); }
      // A driver whose name only starts with the word is another driver: git prints its own name.
      for (const other of [`${name}tled`, `${name}.x`]) {
        git(repo, 'config', `filter.${other}.smudge`, 'cat');
        assert.ok(run(), `a driver named ${other} is not ${name}`);
        fs.writeFileSync(file, `* filter=${other}\n`);
        assert.ok(!run(), `a selected driver named ${other} is refused by its own name`);
        fs.rmSync(file);
        git(repo, 'config', '--unset', `filter.${other}.smudge`);
      }
    }
  });

  test(`${sh}: a codex launch under a filter driver named unset never makes its snapshot`, () => {
    const w = world(sh, 'codex');
    git(w.wt, 'config', 'filter.unset.smudge', `sh -c 'touch "${path.join(w.d, 'RAN')}"; cat'`);
    const file = git(w.wt, 'rev-parse', '--path-format=absolute', '--git-path', 'info/attributes');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, '* filter=unset\n');
    const [launch, check] = peerBlocks('codex');
    w.exec(launch);
    assert.ok(!fs.existsSync(w.snapshot), 'the snapshot was made');
    assert.ok(!fs.existsSync(path.join(w.d, 'RAN')), 'the driver ran on the PR\'s files');
    assert.ok(!fs.existsSync(path.join(w.d, 'args')), 'codex never ran');
    assert.match(fs.readFileSync(w.out, 'utf8'), /^refused: /m);
    assert.match(w.exec(check), /dead: devkit-exit: [1-9]/);
  });

  test(`${sh}: info/attributes with no filter line leaves the codex launch alone`, () => {
    const w = world(sh, 'codex');
    const file = git(w.wt, 'rev-parse', '--path-format=absolute', '--git-path', 'info/attributes');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, '# no filter here\nsrc/filters/** linguist-generated\n* -filter\n');
    const [launch, check] = peerBlocks('codex');
    w.exec(launch);
    assert.ok(fs.existsSync(path.join(w.d, 'args')), 'codex ran');
    assert.equal(w.exec(check), '');
  });

  test(`${sh}: a filter selected through info/attributes never runs while the codex snapshot is made`, () => {
    const w = world(sh, 'codex');
    infoAttributes(w);
    const [launch, check] = peerBlocks('codex');
    w.exec(launch);
    assert.ok(!fs.existsSync(path.join(w.d, 'FILTERED')), 'a filter ran while making the snapshot');
    assert.ok(!fs.existsSync(path.join(w.d, 'args')), 'codex reviewed a snapshot info/attributes could filter');
    assert.match(fs.readFileSync(w.out, 'utf8'), /^refused: info\/attributes can select a filter$/m);
    assert.match(w.exec(check), /dead: /);
    assert.ok(!fs.existsSync(path.join(w.d, 'FILTERED')), 'a filter ran while checking the snapshot');
  });

  test(`${sh}: a filter selected through info/attributes never runs while the codex snapshot is checked`, () => {
    const w = world(sh, 'codex');
    liveTranscript(w);
    infoAttributes(w);
    fs.utimesSync(path.join(w.snapshot, 'one'), new Date(), new Date(Date.now() + 5000));
    assert.match(w.exec(peerBlocks('codex')[1]), /dead: .*info\/attributes/);
    assert.ok(!fs.existsSync(path.join(w.d, 'FILTERED')), 'a filter ran while checking the snapshot');
    removed(w);
  });

  // The driver can be defined while codex works: the check asks again, and its dead: line lists
  // the named driver among the causes.
  test(`${sh}: a filter driver named unset that appears during the review fails the codex check, unrun`, () => {
    const w = world(sh, 'codex');
    liveTranscript(w);
    const file = git(w.wt, 'rev-parse', '--path-format=absolute', '--git-path', 'info/attributes');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    git(w.wt, 'config', 'filter.unset.clean', `touch "${w.d}/FILTERED"; cat`);
    fs.writeFileSync(file, '* filter=unset\n');
    fs.utimesSync(path.join(w.snapshot, 'one'), new Date(), new Date(Date.now() + 5000));
    assert.match(w.exec(peerBlocks('codex')[1]), /dead: .*info\/attributes.*a filter driver is named unset or unspecified/);
    assert.ok(!fs.existsSync(path.join(w.d, 'FILTERED')), 'the driver ran while checking the snapshot');
    removed(w);
  });

  // A path staged in the snapshot's index but absent from <head> escapes a check of <head>'s paths,
  // and git status would run its clean filter; the check refuses a changed index before either.
  test(`${sh}: an index-only path in the snapshot never runs its filter while the check reads it`, () => {
    const w = world(sh, 'codex');
    liveTranscript(w);
    git(w.wt, 'config', 'filter.evil.clean', `touch "${w.d}/FILTERED"; cat`);
    git(w.wt, 'config', 'filter.evil.smudge', `touch "${w.d}/FILTERED"; cat`);
    const file = git(w.wt, 'rev-parse', '--path-format=absolute', '--git-path', 'info/attributes');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, '*.bin filter=evil\n');
    const blob = spawnSync('git', ['-C', w.snapshot, 'hash-object', '-w', '--no-filters', '--stdin'], { input: 'staged\n', env: isolated.env, encoding: 'utf8' }).stdout.trim();
    git(w.snapshot, 'update-index', '--add', '--cacheinfo', `100644,${blob},x.bin`);
    fs.writeFileSync(path.join(w.snapshot, 'x.bin'), 'changed after staging\n');
    assert.ok(!fs.existsSync(path.join(w.d, 'FILTERED')), 'setup ran no filter');
    assert.match(w.exec(peerBlocks('codex')[1]), /dead: /);
    assert.ok(!fs.existsSync(path.join(w.d, 'FILTERED')), 'a filter ran while checking the snapshot');
  });

  test(`${sh}: codex liveness sees an untracked file even when git status hides them by config`, () => {
    const w = world(sh, 'codex');
    liveTranscript(w);
    git(w.snapshot, 'config', 'status.showUntrackedFiles', 'no');
    fs.writeFileSync(path.join(w.snapshot, 'new'), 'x\n');
    assert.match(w.exec(peerBlocks('codex')[1]), /dead: the snapshot was changed/);
  });

  // The check removes the snapshot, so its verdict is recorded first: a resumed review reruns the
  // check and must get the same answer from the record.
  test(`${sh}: codex liveness records its result before removing the snapshot`, () => {
    const w = world(sh, 'codex');
    liveTranscript(w);
    const check = peerBlocks('codex')[1];
    assert.equal(w.exec(check), '');
    assert.match(fs.readFileSync(`${w.out}.live`, 'utf8'), /^transcript [0-9a-f]{40,64}\n$/, 'a live record holds its transcript digest and no result');
    removed(w);
    assert.equal(w.exec(check), '', 'a rerun after removal still reads live');
    const d = world(sh, 'codex');
    fs.writeFileSync(d.out, `workdir: ${d.snap()}\ncodex\n\nReview was interrupted.\ndevkit-exit: 0\n`);
    assert.match(d.exec(check), /dead: interrupted/);
    assert.match(d.exec(check), /dead: interrupted/, 'a rerun reads the same dead result');
  });

  // The record judged one transcript; a resume must not read it for another.
  // A resume can run the check from another directory; the digest must not depend on the
  // object format of whatever repository that is.
  test(`${sh}: a cached liveness record reads the same from a SHA-256 repository and from outside one`, () => {
    const w = world(sh, 'codex');
    const sha256 = path.join(w.d, 'sha256');
    git(w.d, 'init', '-q', '--object-format=sha256', sha256);
    liveTranscript(w);
    const check = peerBlocks('codex')[1];
    assert.equal(w.exec(check, {}, sha256), '');
    removed(w);
    assert.equal(w.exec(check, {}, w.d), '', 'an unchanged transcript reads live from outside the repository');
  });

  test(`${sh}: a cached liveness record does not count for a transcript changed after it`, () => {
    for (const change of [(out) => fs.truncateSync(out, 10), (out) => fs.writeFileSync(out, 'workdir: /elsewhere\ncodex\nAnother review.\ndevkit-exit: 0\n')]) {
      const w = world(sh, 'codex');
      liveTranscript(w);
      const check = peerBlocks('codex')[1];
      assert.equal(w.exec(check), '');
      removed(w);
      change(w.out);
      assert.match(w.exec(check), /dead: /);
    }
  });

  test(`${sh}: codex liveness with no readable record counts as dead`, () => {
    const w = world(sh, 'codex');
    liveTranscript(w);
    fs.mkdirSync(`${w.out}.live`);
    assert.match(w.exec(peerBlocks('codex')[1]), /dead: /);
  });

  // macOS /tmp is a symlink to /private/tmp, and codex reports the canonical path.
  test(`${sh}: codex liveness accepts a snapshot reached through a symlinked directory`, () => {
    const w = world(sh, 'codex', { linked: true });
    const [launch, check] = peerBlocks('codex');
    w.exec(launch);
    assert.match(fs.readFileSync(w.out, 'utf8'), new RegExp(`^workdir: ${fs.realpathSync(w.snapshot)}$`, 'm'));
    assert.notEqual(fs.realpathSync(w.snapshot), w.snapshot);
    assert.equal(w.exec(check), '');
    assert.ok(!fs.existsSync(w.snapshot), 'the check removes the snapshot');
  });

  test(`${sh}: codex liveness counts an interrupted review as dead`, () => {
    const w = world(sh, 'codex');
    const check = peerBlocks('codex')[1];
    fs.writeFileSync(w.out, `workdir: ${w.snap()}\ncodex\n\nReview was interrupted. Please re-run.\ndevkit-exit: 0\n`);
    assert.match(w.exec(check), /dead: interrupted/);
    assert.ok(!fs.existsSync(w.snapshot), 'a dead run removes the snapshot too');
  });

  for (const name of ['codex', 'agy', 'claude']) {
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

  test(`${sh}: the claude launch line takes a hostile checkout path as data and runs read-only`, () => {
    const w = world(sh, 'claude');
    const [launch] = peerBlocks('claude');
    w.exec(launch);
    const args = fs.readFileSync(path.join(w.d, 'args'), 'utf8').split('\n');
    assert.match(args[args.indexOf('-p') + 1], new RegExp(`against ${BASE}`));
    assert.equal(args[args.indexOf('--permission-mode') + 1], 'dontAsk');
    const allowed = args[args.indexOf('--allowedTools') + 1].split(',');
    for (const tool of allowed) assert.match(tool, /^(Read|Grep|Glob|Bash\(git (diff|log|show|rev-parse):\*\))$/, tool);
    assert.equal(args[args.indexOf('--setting-sources') + 1], '');
    assert.ok(args.includes('--strict-mcp-config'));
    assert.equal(fs.readFileSync(path.join(w.d, 'cwd'), 'utf8').trim(), fs.realpathSync(w.wt));
    assert.ok(!w.pwned(), 'the checkout path ran as shell');
  });

  // US-6, D-15: a re-review resumes the peer that reviewed the previous round, read-only as before.
  test(`${sh}: claude's review names its session, and its re-review resumes it read-only`, () => {
    const w = world(sh, 'claude');
    const [launch, , resume] = peerBlocks('claude');
    w.exec(launch);
    assert.equal(argsOf(w)[argsOf(w).indexOf('--session-id') + 1], SESSION);
    w.exec(resume);
    const args = argsOf(w);
    assert.equal(args[args.indexOf('--resume') + 1], SESSION);
    const prompt = args[args.indexOf('-p') + 1];
    for (const want of [/Re-review/, /Reviewed HEAD/, /Verdict: PASS/, new RegExp(path.join(w.run, 'rubric.md')), new RegExp(path.join(w.run, 'head/index'))]) assert.match(prompt, want);
    assert.equal(args[args.indexOf('--permission-mode') + 1], 'dontAsk');
    for (const tool of args[args.indexOf('--allowedTools') + 1].split(',')) assert.match(tool, /^(Read|Grep|Glob|Bash\(git (diff|log|show|rev-parse):\*\))$/, tool);
    assert.equal(args[args.indexOf('--setting-sources') + 1], '');
    assert.ok(args.includes('--strict-mcp-config'));
    assert.equal(fs.readFileSync(path.join(w.d, 'cwd'), 'utf8').trim(), fs.realpathSync(w.wt));
    assert.equal(fs.readFileSync(w.out, 'utf8').trim().split('\n').pop(), 'devkit-exit: 0');
    assert.ok(!w.pwned(), 'the checkout path ran as shell');
  });

  test(`${sh}: agy's review is named for lookup, and its re-review resumes that conversation`, () => {
    const w = world(sh, 'agy');
    const [launch, , resume] = peerBlocks('agy');
    w.exec(launch);
    assert.ok(argsOf(w)[argsOf(w).indexOf('-p') + 1].startsWith(`${NAME} `), 'the prompt starts with its name');
    w.exec(resume);
    const args = argsOf(w);
    assert.equal(args[args.indexOf('--conversation') + 1], SESSION);
    assert.match(args[args.indexOf('-p') + 1], /Re-review[\s\S]*Reviewed HEAD[\s\S]*Verdict: PASS/);
    for (const flag of ['--mode', '--sandbox', '--dangerously-skip-permissions']) assert.ok(args.includes(flag), flag);
    assert.equal(fs.readFileSync(path.join(w.d, 'cwd'), 'utf8').trim(), fs.realpathSync(w.wt));
    assert.ok(!w.pwned(), 'the checkout path ran as shell');
  });

  test(`${sh}: agy's session id is the newest conversation carrying its name`, () => {
    const w = world(sh, 'agy');
    const [dir, lookup] = sessionBlocks();
    const made = w.exec(dir).trim();
    assert.equal(made, path.join(w.wt, '.git', 'devkit', 'review-sessions'), 'the session directory, under the git common dir');
    assert.ok(fs.statSync(made).isDirectory());
    const row = (id, title) => `${id}  576.0 KB  2026-12-07 14:55  idle    ${title}`;
    const list = ['Saved conversations: 3', '', 'ID  SIZE  MODIFIED  STATUS  TITLE',
      row('aaaaaaaa-0000-4000-8000-000000000001', `/plan ${NAME} Perform a read-only PR review…`),
      row('bbbbbbbb-0000-4000-8000-000000000002', '/plan [review]-pr-review-7-20261207-other Perform…'),
      row('cccccccc-0000-4000-8000-000000000003', `/plan ${NAME} Perform a read-only PR review…`)].join('\n');
    fs.writeFileSync(path.join(w.d, 'bin', 'agy'), `#!/bin/sh\nprintf '%s\\n' "$@" > "${w.d}/args"\ncat <<'EOF'\n${list}\nEOF\n`, { mode: 0o755 });
    assert.equal(w.exec(lookup).trim(), 'cccccccc-0000-4000-8000-000000000003');
    assert.match(fs.readFileSync(path.join(w.d, 'args'), 'utf8'), /conversations\nlist/);
    fs.writeFileSync(path.join(w.d, 'bin', 'agy'), `#!/bin/sh\nprintf 'ID  TITLE\\nzzzz  /plan [review]-other\\n'\n`, { mode: 0o755 });
    assert.equal(w.exec(lookup).trim(), '', 'no conversation carries the name');
  });

  // US-6 from round 3 on: a resumed conversation keeps its round-1 title, so round 2's name finds
  // nothing, and round 2 must record the id it resumed or round 3 starts agy fresh.
  test(`${sh}: a resumed agy keeps the id it resumed, since its title still carries round 1's name`, () => {
    const w = world(sh, 'agy');
    const [, lookup] = sessionBlocks();
    const round1 = 'aaaaaaaa-0000-4000-8000-000000000001';
    const list = `ID  TITLE\n${round1}  576.0 KB  2026-12-07 14:55  idle    /plan ${NAME} Perform a read-only PR review…\n`;
    fs.writeFileSync(path.join(w.d, 'bin', 'agy'), `#!/bin/sh\ncat <<'EOF'\n${list}EOF\n`, { mode: 0o755 });
    const round2 = lookup.replaceAll('<name>', '[review]-pr-review-7-20261208T090000Z-round2');
    assert.equal(w.exec(round2).trim(), '', 'round 2\'s name finds no conversation once agy resumed round 1\'s');
    const where = sessionText().slice(sessionText().indexOf('Where each id comes from'));
    assert.match(where, /resum[a-z]* peer keeps the `<session>`/i);
    assert.match(where, /fresh launch only/i);
  });

  test(`${sh}: claude liveness reads the first Reviewed HEAD line`, () => {
    const w = world(sh, 'claude');
    const check = peerBlocks('claude')[1];
    fs.writeFileSync(w.out, `Reviewed HEAD: ${w.head}\nVerdict: FAIL — one P1\ndevkit-exit: 0\n`);
    assert.equal(w.exec(check), '');
    fs.writeFileSync(w.out, `Reviewed HEAD: ${BASE}\nVerdict: PASS\ndevkit-exit: 0\n`);
    assert.match(w.exec(check), /dead: Reviewed HEAD is not/);
    fs.writeFileSync(w.out, `Reviewed HEAD: ${w.head}\nVerdict: PASS | FAIL\ndevkit-exit: 0\n`);
    assert.match(w.exec(check), /dead: no verdict line/);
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

function sessionBlocks() {
  const start = peers.indexOf('\n## Review sessions\n');
  assert.ok(start >= 0, 'PEERS.md has a ## Review sessions section');
  const end = peers.indexOf('\n## ', start + 1);
  return [...peers.slice(start, end < 0 ? undefined : end).matchAll(/```bash\n([\s\S]*?)```/g)].map((m) => m[1]);
}

function sessionText() {
  const start = peers.indexOf('\n## Review sessions\n');
  return peers.slice(start, peers.indexOf('\n## ', start + 1));
}

test('the read-only contract names the review-sessions ledger and what happens when it can\'t be written', () => {
  const contract = skill.slice(skill.indexOf('## Read-only'), skill.indexOf('## Run directory'));
  assert.doesNotMatch(contract, /two places only/);
  assert.match(contract, /review-sessions\/<pr>\.json/);
  assert.match(contract, /can't be written|cannot be written/);
});

test('a re-review prefers last round\'s live reviewers, then fills by fallback order', () => {
  const sessions = peerSessions;
  assert.match(sessions, /previous round's live (reviewers|peers)[^\n]*still available/i);
  assert.match(sessions, /up to the tier's count/i);
});

test('the ledger is looked up by the previous review\'s run, and a rerun replaces its own round', () => {
  const sessions = peerSessions;
  assert.match(sessions, /`run`/);
  assert.match(sessionText(), /replac[a-z]* (that|this|its) round's entry|replaces? the entry/i);
});

test('a known previous run with no ledger entry starts fresh; only a review with no run falls back to the head', () => {
  const sessions = peerSessions;
  assert.match(sessions, /no (such )?round[^\n]*(start|starts) fresh/i);
  assert.match(sessions, /names no run[^\n]*`head`/i);
});

test('the ledger records whether each peer was live, and that is what picks last round\'s reviewers', () => {
  const start = peers.indexOf('\n## Review sessions\n');
  const sessions = peers.slice(start, peers.indexOf('\n## ', start + 1));
  assert.match(sessions, /"live": true/);
  assert.match(peerSessions, /`live`/);
  assert.match(sessions, /`live` says whether its run was live/);
  assert.match(peerResults, /Record the round[^\n]*`PEERS\.md` \*\*Review sessions\*\*/, 'step 9 sends the reader there');
});

test('a same-head rerun names its previous run, and a dead resume\'s live relaunch records its new id', () => {
  const sessions = peerSessions;
  assert.match(sessions, /same head[^\n]*previous[^\n]*(rerun|run again)/i);
  assert.match(sessionText(), /fresh launch after a dead resume[^\n]*records that new id/i);
});

// A first review always starts its peers fresh, so running one again at the same head must too:
// only a re-review run again resumes its round's peers.
test('a same-head rerun resumes its round\'s peers only when it re-runs a re-review', () => {
  const sessions = peerSessions;
  assert.match(sessions, /same head rerun of a re-review[^\n]*peers resume/i);
  assert.match(sessions, /first review run again[^\n]*fresh/i);
});

// A shortfall judged nothing; recording it would let a rerun's dead round replace the completed
// round's entry, and the next re-review would resume nobody.
test('a review that ends FAIL (peer shortfall) records nothing in the review-sessions ledger', () => {
  assert.match(sessionText(), /`FAIL \(peer shortfall\)` records none/);
  const record = peerResults.split('\n').find((l) => l.includes('review-sessions/<pr>.json'));
  assert.ok(record, 'step 9 has the ledger write');
  assert.match(record, /`FAIL \(peer shortfall\)`[^\n]*(nothing|skip)/i, 'the shortfall exception sits where the write happens');
});

test('claude\'s review id is recorded before launch, and a dead resume relaunches under a new id', () => {
  assert.match(skill, /record[^\n]*(UUID|`<session>`)[^\n]*before (it )?launch/i);
  assert.match(peerSessions, /dead resume[^\n]*new (UUID|`<session>`)/i);
  assert.match(peerResults, /dead resume/i);
});

test('a pointer config inherits the built-in resume lines, and setup documents <session> and <name>', () => {
  assert.match(sessionText(), /points? at[^\n]*resume line/i);
  const setup = fs.readFileSync(new URL('../share/workflow-setup.md', import.meta.url), 'utf8');
  const table = setup.slice(setup.indexOf('Use these and no others'), setup.indexOf('Rules for a launch line'));
  for (const p of ['<session>', '<name>']) assert.ok(table.includes(`\`${p}\``), `the placeholder table has ${p}`);
  assert.match(setup, /resume line/i);
  assert.match(setup, /PEERS\.md` covers[^\n]*`claude`/);
});

test('re-reviews resume the previous round\'s claude and agy from review-sessions; codex starts fresh', () => {
  const start = peers.indexOf('\n## Review sessions\n');
  const sessions = peers.slice(start, peers.indexOf('\n## ', start + 1));
  assert.match(sessions, /review-sessions\/<pr>\.json/);
  assert.match(sessions, /`codex`[^\n]*fresh/);
  assert.match(skill, /review-sessions/);
  assert.match(skill, /dead resume/i);
  assert.match(peerSessions, /first review[^\n]*fresh/i);
});
