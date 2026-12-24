import { spawnSync } from 'node:child_process';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { isolatedGitEnv } from './helpers/git-env.mjs';
import { prFixture, runScript, pwned, shells, stepBlock, setGh, setIssues, upperSchemeRemote, installDevkitConfig, HOSTILE, HOSTILE_FILE } from './helpers/pr-fixture.mjs';

const review = fs.readFileSync(process.env.PR_REVIEW_SKILL || new URL('../skills/pr-review/SKILL.md', import.meta.url), 'utf8');

const isolated = isolatedGitEnv('pr-review-home-');
installDevkitConfig(isolated.home);
const fixtures = [];
after(() => { isolated.cleanup(); for (const f of fixtures) fs.rmSync(f.d, { recursive: true, force: true }); });

function fixture() {
  const f = prFixture(isolated.env);
  fixtures.push(f);
  f.run = path.join(f.d, 'run');
  fs.mkdirSync(f.run);
  return f;
}

// Blocks are run as documented: <pr> and <run> are the only values pasted in, and both are the
// agent's own (a number, and a directory it created).
const fill = (block, f) => block.replaceAll('<pr>', '7').replaceAll('<run>', f.run);
const setup = (f, sh, cwd) => runScript(f, sh, 'setup.sh', fill(stepBlock(review, '0. **Set up.**', '1. **Intent sources.**'), f), cwd);
const saved = (f, name) => fs.readFileSync(path.join(f.run, 'pr', name), 'utf8');

for (const sh of shells) {
  test(`${sh}: step 0 run inside a hostile worktree directory saves its values as data`, () => {
    const f = fixture();
    const out = setup(f, sh, f.wt);
    assert.doesNotMatch(out, /STOP/, out);
    assert.equal(saved(f, 'WT'), `${f.wt}\n`);
    assert.equal(saved(f, 'HEAD_OID'), `${f.head}\n`);
    assert.equal(saved(f, 'MERGE_BASE'), `${f.mb}\n`);
    assert.ok(!pwned(f), 'the worktree path or branch name ran as shell');
  });

  test(`${sh}: step 0 run from another checkout finds the worktree holding the PR head`, () => {
    const f = fixture();
    const out = setup(f, sh, f.g);
    assert.doesNotMatch(out, /STOP/, out);
    assert.equal(saved(f, 'WT'), `${f.wt}\n`);
    assert.ok(!pwned(f));
  });

  test(`${sh}: step 0 fetches the base through a remote whose URL scheme is in capitals`, () => {
    const f = fixture();
    upperSchemeRemote(f);
    const out = setup(f, sh, f.wt);
    assert.doesNotMatch(out, /STOP/, out);
  });

  test(`${sh}: step 0 stops on a tracked local edit`, () => {
    const f = fixture();
    fs.appendFileSync(path.join(f.wt, 'b'), 'local\n');
    assert.match(setup(f, sh, f.wt), /STOP: local edit: .*b/);
  });

  // The personal config file is normally untracked, so only a PR that tracks it can show an edit
  // to it, and then the edit is to a file the reviewers read.
  test(`${sh}: step 0 stops on an edit to workflow.local.md when the PR tracks it`, () => {
    const f = fixture();
    fs.mkdirSync(path.join(f.wt, '.devkit'));
    fs.writeFileSync(path.join(f.wt, '.devkit/workflow.local.md'), '## docs\nnone\n');
    f.git(f.wt, 'add', '.devkit/workflow.local.md'); f.git(f.wt, 'commit', '-qm', 'track it');
    setGh(f, { headRefOid: f.git(f.wt, 'rev-parse', 'HEAD') });
    fs.appendFileSync(path.join(f.wt, '.devkit/workflow.local.md'), 'edited\n');
    assert.match(setup(f, sh, f.wt), /STOP: local edit: .*workflow\.local\.md/);
  });

  test(`${sh}: step 0 ignores an untracked workflow.local.md`, () => {
    const f = fixture();
    fs.mkdirSync(path.join(f.wt, '.devkit'));
    fs.writeFileSync(path.join(f.wt, '.devkit/workflow.local.md'), '## docs\nnone\n');
    assert.doesNotMatch(setup(f, sh, f.wt), /STOP/);
  });

  // A staged copy sits in the index, so devkit-config skips the local layer: the reviewers would
  // read other rules than the ones on disk.
  test(`${sh}: step 0 stops on a staged workflow.local.md the PR doesn't track`, () => {
    const f = fixture();
    fs.mkdirSync(path.join(f.wt, '.devkit'));
    fs.writeFileSync(path.join(f.wt, '.devkit/workflow.local.md'), '## docs\nnone\n');
    f.git(f.wt, 'add', '-f', '.devkit/workflow.local.md');
    assert.match(setup(f, sh, f.wt), /STOP: local edit: .*workflow\.local\.md/);
  });

  // The policy inputs are read once; the reviewers and the hash use those same bytes.
  test(`${sh}: step 0 saves the policy inputs once and hashes them from any directory`, () => {
    const f = fixture();
    assert.doesNotMatch(setup(f, sh, f.wt), /STOP/);
    setGh(f, { body: 'Fixes the thing.\n\n- **Tier:** Standard.\n> tier: deep\n+ Tier: light\n1. Tier: deep\n2) **Tier:** standard\n**Slice:** docs/plans/A/slices/S1/slice.md\r\n- design: docs/plans/A/slices/S1/Design.md \n**Design:** _x\nDesign:_y\n_Design:_z\n**Design:**_w\nQuestions file: docs/plans/A/questions.md\nPart of #9\nPart of https://example.invalid/wiki/slice-1\n- part of the change is a refactor\n' });
    // acme/web is the PR's base repository: its issues are read, another repository's never are.
    setIssues(f, { 'https://example.invalid/acme/plans/issues/5': 'private', 'https://example.invalid/acme/web/issues/5': 'five', 'https://example.invalid/acme/web/issues/9': 'nine' }, ['https://example.invalid/acme/plans/issues/5', 'https://example.invalid/acme/web/issues/5']);
    const digest = (body) => spawnSync('git', ['hash-object', '--no-filters', '--stdin'], { input: `${body}\n`, env: { ...process.env, GIT_DIR: '/dev/null' }, encoding: 'utf8' }).stdout.trim();
    const capture = fill(stepBlock(review, '0. **Set up.**', '1. **Intent sources.**', 1), f);
    const out = runScript(f, sh, 'capture.sh', capture, f.d);
    assert.doesNotMatch(out, /STOP/, out);
    assert.equal(saved(f, 'tiers'), 'standard\ndeep\nlight\ndeep\nstandard\n');
    assert.equal(saved(f, 'selectors'), `slice: docs/plans/A/slices/S1/slice.md\ndesign: docs/plans/A/slices/S1/Design.md\ndesign: _x\ndesign: _y\ndesign: z\ndesign: _w\nquestions file: docs/plans/A/questions.md\npart of: #9\npart of: https://example.invalid/wiki/slice-1\nissue: https://example.invalid/acme/plans/issues/5\nissue: https://example.invalid/acme/web/issues/5\nissue body: https://example.invalid/acme/plans/issues/5 not read\nissue body: https://example.invalid/acme/web/issues/5 ${digest('five')}\nissue body: #9 ${digest('nine')}\nissue body: https://example.invalid/wiki/slice-1 not read\n`, 'keys normalised, values kept as written, issues by URL and sorted, only base-repository issue bodies read');
    assert.deepEqual(['issue-1', 'issue-2', 'issue-3', 'issue-4'].map((n) => fs.existsSync(path.join(f.run, 'pr', n)) && saved(f, n)), [false, 'five\n', 'nine\n', false], 'only base-repository issues are saved for step 1');
    assert.equal(saved(f, 'refs'), 'https://example.invalid/acme/plans/issues/5\nhttps://example.invalid/acme/web/issues/5\n#9\nhttps://example.invalid/wiki/slice-1\n', 'refs lists the closing issues, then the Part of references, in the order issue-<k> is numbered by');
    const policy = saved(f, 'POLICY');
    assert.match(policy, /^[0-9a-f]{40,64}\n$/);
    runScript(f, sh, 'capture.sh', capture, f.wt);
    assert.equal(saved(f, 'POLICY'), policy, 'the hash does not depend on the directory it runs in');
  });

  test(`${sh}: step 4 stops on a touched file whose name holds a newline, and indexes nothing for it`, () => {
    const f = fixture();
    assert.doesNotMatch(setup(f, sh, f.wt), /STOP/);
    fs.writeFileSync(path.join(f.wt, 'two\nlines.txt'), 'x\n');
    f.git(f.wt, 'add', '-A'); f.git(f.wt, 'commit', '-qm', 'nl');
    fs.writeFileSync(path.join(f.run, 'pr/HEAD_OID'), `${f.git(f.wt, 'rev-parse', 'HEAD')}\n`);
    fs.writeFileSync(path.join(f.run, 'pr/changed'), 'b\0two\nlines.txt\0');
    const out = runScript(f, sh, 'files.sh', fill(stepBlock(review, '4. **Peers.**', '5. **Read the diff in full**'), f), f.wt);
    assert.match(out, /STOP: .*newline/, out);
    const index = fs.readFileSync(path.join(f.run, 'head/index'), 'utf8');
    for (const line of index.split('\n').filter(Boolean)) assert.match(line, new RegExp(`^${f.run}/head/file-\\d+\t`), index);
    assert.doesNotMatch(index, /lines\.txt/, index);
  });

  test(`${sh}: step 4 stops when a touched regular file can't be copied`, () => {
    const f = fixture();
    assert.doesNotMatch(setup(f, sh, f.wt), /STOP/);
    const oid = f.git(f.wt, 'rev-parse', `${f.head}:b`);
    const obj = path.join(f.g, '.git/objects', oid.slice(0, 2), oid.slice(2));
    assert.ok(fs.existsSync(obj), 'the blob is a loose object');
    fs.rmSync(obj);
    const out = runScript(f, sh, 'files.sh', fill(stepBlock(review, '4. **Peers.**', '5. **Read the diff in full**'), f), f.wt);
    assert.match(out, /STOP: cannot copy a touched file/, out);
  });

  test(`${sh}: step 0 stops when no checkout holds the PR head`, () => {
    const f = fixture();
    f.git(f.wt, 'checkout', '-q', '--detach', f.mb);
    assert.match(setup(f, sh, f.wt), /STOP: HEAD is not the PR head/);
  });

  test(`${sh}: step 1 copies plan files from the PR head as regular blobs only`, () => {
    const f = fixture();
    assert.doesNotMatch(setup(f, sh, f.wt), /STOP/);
    fs.writeFileSync(path.join(f.run, 'pr/PLAN'), 'docs/plans/x\n');
    // The checkout's copy differs from the head: only the head's blob may be read.
    fs.writeFileSync(path.join(f.wt, 'docs/plans/x/prd.md'), '# edited in the checkout\n');
    const out = runScript(f, sh, 'plan.sh', fill(stepBlock(review, '1. **Intent sources.**', '2. **Project rules.**'), f), f.wt);
    const index = fs.readFileSync(path.join(f.run, 'intent/index'), 'utf8');
    const copies = Object.fromEntries(index.trim().split('\n').map((l) => l.split('\t').reverse()));
    assert.deepEqual(Object.keys(copies).sort(), ['docs/plans/x/$(touch${IFS}PWNED).md', 'docs/plans/x/prd.md', 'docs/plans/x/questions.md'], index);
    assert.equal(fs.readFileSync(copies['docs/plans/x/prd.md'], 'utf8'), '# PRD\n');
    for (const copy of Object.values(copies)) assert.ok(copy.startsWith(path.join(f.run, 'intent/')) && !/[$`"\\]/.test(copy), copy);
    assert.match(out, /skipped \(mode 120000\): docs\/plans\/x\/design\.md/, out);
    assert.doesNotMatch(out, /no-block override/, out);
    assert.ok(!pwned(f));
  });

  test(`${sh}: step 1 reports a plan line that switches off question blocking`, () => {
    const f = fixture();
    assert.doesNotMatch(setup(f, sh, f.wt), /STOP/);
    fs.writeFileSync(path.join(f.run, 'pr/PLAN'), 'docs/plans/auto\n');
    fs.writeFileSync(path.join(f.run, 'pr/DIRECTIVES'), 'docs/plans/auto/README.md\ndocs/plans/auto/slice.md\n');
    const out = runScript(f, sh, 'plan.sh', fill(stepBlock(review, '1. **Intent sources.**', '2. **Project rules.**'), f), f.wt);
    assert.match(out, /^no-block override: plan line in docs\/plans\/auto\/slice\.md$/m, out);
    assert.equal(out.match(/no-block override/g).length, 1, out);
  });

  // Only the plan's directive and the active slice's doc can switch blocking off; other slices
  // and the transcript are context, and may quote the line.
  for (const [what, directives] of [['the directive files are named', 'docs/plans/auto/README.md\n'], ['no directive file is named', null]]) {
    test(`${sh}: step 1 ignores the plan line in another slice or the transcript when ${what}`, () => {
      const f = fixture();
      assert.doesNotMatch(setup(f, sh, f.wt), /STOP/);
      fs.writeFileSync(path.join(f.run, 'pr/PLAN'), 'docs/plans/auto/README.md\ndocs/plans/auto/slices\ndocs/plans/auto/transcript.md\n');
      if (directives) fs.writeFileSync(path.join(f.run, 'pr/DIRECTIVES'), directives);
      const out = runScript(f, sh, 'plan.sh', fill(stepBlock(review, '1. **Intent sources.**', '2. **Project rules.**'), f), f.wt);
      const index = fs.readFileSync(path.join(f.run, 'intent/index'), 'utf8');
      assert.match(index, /\tdocs\/plans\/auto\/transcript\.md\n/, index);
      assert.match(index, /\tdocs\/plans\/auto\/slices\/S2-other\/design\.md\n/, index);
      assert.doesNotMatch(out, /no-block override|plan line ignored/, out);
    });
  }

  test(`${sh}: step 0 saves whether the PR comes from a fork`, () => {
    const f = fixture();
    assert.doesNotMatch(setup(f, sh, f.wt), /STOP/);
    assert.equal(saved(f, 'CROSS'), 'false\n');
  });

  // A fork's author writes the plan in their own branch, so its plan line can't switch off the
  // block; only the user's --no-question-block can.
  for (const [cross, why] of [['true', 'a fork PR'], [null, 'a PR gh cannot classify']]) {
    test(`${sh}: step 1 ignores the plan line on ${why}`, () => {
      const f = fixture();
      if (cross) setGh(f, { isCrossRepository: cross });
      else fs.rmSync(path.join(f.d, 'gh.isCrossRepository'));
      assert.doesNotMatch(setup(f, sh, f.wt), /STOP/);
      fs.writeFileSync(path.join(f.run, 'pr/PLAN'), 'docs/plans/auto\n');
      fs.writeFileSync(path.join(f.run, 'pr/DIRECTIVES'), 'docs/plans/auto/slice.md\n');
      const out = runScript(f, sh, 'plan.sh', fill(stepBlock(review, '1. **Intent sources.**', '2. **Project rules.**'), f), f.wt);
      assert.doesNotMatch(out, /^no-block override/m, out);
      assert.match(out, /^plan line ignored \(not a same-repository PR\): docs\/plans\/auto\/slice\.md$/m, out);
    });
  }

  const planBlock = () => stepBlock(review, '1. **Intent sources.**', '2. **Project rules.**');
  // A plan file name holding a newline and a tab could forge a second index line that maps a file
  // outside the copies to a directive path. The block refuses such a name and checks the plan line
  // in the copy it just made, never in a path re-read from the index.
  test(`${sh}: step 1 refuses a plan file name that would forge an index line`, () => {
    const f = fixture();
    assert.doesNotMatch(setup(f, sh, f.wt), /STOP/);
    const target = path.join(f.d, 'outside.md');
    fs.writeFileSync(target, 'Questions: do not block merge\n');
    const forged = path.join(f.wt, 'docs/plans/x', `a\n${target}\tdocs/plans/x/README.md`);
    fs.mkdirSync(path.dirname(forged), { recursive: true });
    fs.writeFileSync(forged, 'forged\n');
    f.git(f.wt, 'add', '-A'); f.git(f.wt, 'commit', '-qm', 'forge');
    fs.writeFileSync(path.join(f.run, 'pr/HEAD_OID'), `${f.git(f.wt, 'rev-parse', 'HEAD')}\n`);
    fs.writeFileSync(path.join(f.run, 'pr/PLAN'), 'docs/plans/x\n');
    fs.writeFileSync(path.join(f.run, 'pr/DIRECTIVES'), 'docs/plans/x/README.md\n');
    const out = runScript(f, sh, 'plan.sh', fill(planBlock(), f), f.wt);
    assert.match(out, /STOP: .*newline/, out);
    assert.doesNotMatch(out, /no-block override/, out);
    const index = fs.readFileSync(path.join(f.run, 'intent/index'), 'utf8');
    for (const line of index.split('\n').filter(Boolean)) assert.ok(line.startsWith(`${f.run}/intent/plan-`), index);
    assert.ok(!pwned(f));
  });

  test(`${sh}: step 1 stops when a plan file can't be copied`, () => {
    const f = fixture();
    assert.doesNotMatch(setup(f, sh, f.wt), /STOP/);
    const oid = f.git(f.wt, 'rev-parse', `${f.head}:docs/plans/x/prd.md`);
    fs.rmSync(path.join(f.g, '.git/objects', oid.slice(0, 2), oid.slice(2)));
    fs.writeFileSync(path.join(f.run, 'pr/PLAN'), 'docs/plans/x\n');
    assert.match(runScript(f, sh, 'plan.sh', fill(planBlock(), f), f.wt), /STOP: cannot copy a plan file/);
  });

  // An issue in the PR's base repository is part of the policy: one that can't be read leaves the
  // capture unfinished, however much of it was already written.
  test(`${sh}: step 0's capture stops on a base-repository issue it can't read`, () => {
    const WEB5 = 'https://example.invalid/acme/web/issues/5', WEB9 = 'https://example.invalid/acme/web/issues/9';
    const f = fixture();
    assert.doesNotMatch(setup(f, sh, f.wt), /STOP/);
    setGh(f, { body: 'Tier: standard\nPart of #9' });
    // `Part of #9` is read as the base repository's issue 9.
    setIssues(f, { [WEB5]: 'five', [WEB9]: 'nine' }, [WEB5]);
    const capture = fill(stepBlock(review, '0. **Set up.**', '1. **Intent sources.**', 1), f);
    const issueFile = (url) => path.join(f.d, `gh.issue.${url.replace(/[^A-Za-z0-9]/g, '_')}`);
    for (const [url, ref, k] of [[WEB5, WEB5, 1], [WEB9, '#9', 2]]) {
      const body = fs.readFileSync(issueFile(url));
      fs.rmSync(issueFile(url));
      const out = runScript(f, sh, 'capture.sh', capture, f.wt);
      assert.ok(out.includes(`STOP: cannot read issue ${ref}`), out);
      assert.ok(!fs.existsSync(path.join(f.run, 'pr/CAPTURED')), `issue-${k} could not be read, and the capture is marked complete`);
      fs.writeFileSync(issueFile(url), body);
    }
    assert.doesNotMatch(runScript(f, sh, 'capture.sh', capture, f.wt), /STOP/);
    assert.ok(fs.existsSync(path.join(f.run, 'pr/CAPTURED')));
    assert.equal(saved(f, 'refs'), `${WEB5}\n#9\n`);
    assert.deepEqual([saved(f, 'issue-1'), saved(f, 'issue-2')], ['five\n', 'nine\n']);
    // A capture that finished earlier doesn't vouch for a later one that didn't.
    fs.rmSync(issueFile(WEB9));
    assert.ok(runScript(f, sh, 'capture.sh', capture, f.wt).includes('STOP: cannot read issue #9'));
    assert.ok(!fs.existsSync(path.join(f.run, 'pr/CAPTURED')), 'the earlier capture\'s mark outlived a failed one');
  });

  // A resumed review must know each capture finished; a marker is written only on success.
  test(`${sh}: step 0's capture and step 4's copy mark completion only when they succeed`, () => {
    const f = fixture();
    assert.doesNotMatch(setup(f, sh, f.wt), /STOP/);
    const capture = fill(stepBlock(review, '0. **Set up.**', '1. **Intent sources.**', 1), f);
    const copy = fill(stepBlock(review, '4. **Peers.**', '5. **Read the diff in full**'), f);
    fs.rmSync(path.join(f.d, 'gh.body'));
    assert.match(runScript(f, sh, 'capture.sh', capture, f.wt), /STOP/);
    assert.ok(!fs.existsSync(path.join(f.run, 'pr/CAPTURED')), 'a failed capture is marked complete');
    setGh(f, { body: 'Tier: standard' });
    assert.doesNotMatch(runScript(f, sh, 'capture.sh', capture, f.wt), /STOP/);
    assert.ok(fs.existsSync(path.join(f.run, 'pr/CAPTURED')));
    const oid = f.git(f.wt, 'rev-parse', `${f.head}:b`);
    const obj = path.join(f.g, '.git/objects', oid.slice(0, 2), oid.slice(2));
    const blob = fs.readFileSync(obj);
    fs.rmSync(obj);
    assert.match(runScript(f, sh, 'files.sh', copy, f.wt), /STOP/);
    assert.ok(!fs.existsSync(path.join(f.run, 'head/COPIED')), 'a failed copy is marked complete');
    fs.writeFileSync(obj, blob);
    assert.doesNotMatch(runScript(f, sh, 'files.sh', copy, f.wt), /STOP/);
    assert.ok(fs.existsSync(path.join(f.run, 'head/COPIED')));
  });

  // Without the changed-file list the copy loop never runs; an empty index must not be marked whole.
  test(`${sh}: step 4's copy stops, unmarked, when the changed-file list can't be read`, () => {
    const f = fixture();
    assert.doesNotMatch(setup(f, sh, f.wt), /STOP/);
    fs.rmSync(path.join(f.run, 'pr/changed'));
    const copy = fill(stepBlock(review, '4. **Peers.**', '5. **Read the diff in full**'), f);
    assert.match(runScript(f, sh, 'files.sh', copy, f.wt), /STOP: /);
    assert.ok(!fs.existsSync(path.join(f.run, 'head/COPIED')), 'an unread list is marked complete');
  });

  test(`${sh}: step 1 reads a plan path list whose last line has no newline`, () => {
    const f = fixture();
    assert.doesNotMatch(setup(f, sh, f.wt), /STOP/);
    fs.writeFileSync(path.join(f.run, 'pr/PLAN'), 'docs/plans/x/prd.md\ndocs/plans/x/questions.md');
    runScript(f, sh, 'plan.sh', fill(stepBlock(review, '1. **Intent sources.**', '2. **Project rules.**'), f), f.wt);
    const index = fs.readFileSync(path.join(f.run, 'intent/index'), 'utf8');
    assert.match(index, /\tdocs\/plans\/x\/questions\.md\n/, index);
  });

  test(`${sh}: step 4 copies touched regular files from the PR head and never follows a symlink`, () => {
    const f = fixture();
    assert.doesNotMatch(setup(f, sh, f.wt), /STOP/);
    fs.writeFileSync(path.join(f.wt, 'b'), 'edited in the checkout\n');
    const out = runScript(f, sh, 'files.sh', fill(stepBlock(review, '4. **Peers.**', '5. **Read the diff in full**'), f), f.wt);
    const index = fs.readFileSync(path.join(f.run, 'head/index'), 'utf8');
    const copies = Object.fromEntries(index.trim().split('\n').map((l) => l.split('\t').reverse()));
    assert.equal(fs.readFileSync(copies.b, 'utf8'), 'b\n', 'read from the PR head, not the checkout');
    assert.ok(copies[HOSTILE_FILE], index);
    assert.ok(!copies['docs/plans/x/design.md'], 'a symlink is never copied');
    assert.ok(!copies['moved-old.txt'], 'a deleted file has nothing to read');
    assert.match(out, /^from the diff only \(mode 120000\): docs\/plans\/x\/design\.md$/m, out);
    for (const copy of Object.values(copies)) assert.ok(copy.startsWith(path.join(f.run, 'head/')) && !/[$`"\\]/.test(copy), copy);
    assert.ok(!pwned(f));
  });

  // What the Re-reviews block decides from the previous review's own lines, the base, the policy
  // and the two heads.
  const POLICY = 'a'.repeat(40);
  const which = (f) => runScript(f, sh, 'which.sh', fill(stepBlock(review, '**Which one this is.**', '**The range.**'), f), f.wt);
  const previous = (f, dir, lines, older) => {
    const at = path.join(f.d, dir);
    fs.mkdirSync(at, { recursive: true });
    const all = [...lines, ...(lines.some((l) => l.startsWith('Base:')) ? [] : [`Base: main @ ${f.mb}`]), ...(lines.some((l) => l.startsWith('Policy:')) ? [] : [`Policy: ${POLICY}`])];
    fs.writeFileSync(path.join(at, 'final.md'), `PR #7 — Review\n\nVerdict: FAIL\n\n${all.join('\n\n')}\n\nCritical (must fix before merge):\n- a.js:1 — the finding of ${dir}\n`);
    if (older) fs.writeFileSync(path.join(at, 'previous.md'), older);
    fs.mkdirSync(path.join(f.run, 'pr'), { recursive: true });
    fs.writeFileSync(path.join(f.run, 'pr/PREV_REVIEW'), `${path.join(at, 'final.md')}\n`);
    return at;
  };
  const heads = (f) => {
    const head = f.git(f.wt, 'rev-parse', 'HEAD');
    fs.mkdirSync(path.join(f.run, 'pr'), { recursive: true });
    for (const [name, value] of [['WT', f.wt], ['HEAD_OID', head], ['BASE', 'main'], ['POLICY', POLICY]]) fs.writeFileSync(path.join(f.run, 'pr', name), `${value}\n`);
    return head;
  };
  const written = (f, name) => { try { return fs.readFileSync(path.join(f.run, name), 'utf8'); } catch { return null; } };

  test(`${sh}: a head past the previous review's is the next round, and the fix round's own pushbacks reach previous.md`, () => {
    const f = fixture();
    // A base commit that carries another PR's pushback line, merged into this PR after the fix round.
    f.git(f.wt, 'checkout', '-q', '-b', 'base-work', 'origin/main');
    fs.writeFileSync(path.join(f.wt, 'other.txt'), 'other\n');
    f.git(f.wt, 'add', '-A'); f.git(f.wt, 'commit', '-qm', 'another PR (#3)\n\nPushed back: other.txt:1 — another PR\'s finding — not this PR\'s');
    f.git(f.wt, 'checkout', '-q', '-');
    fs.writeFileSync(path.join(f.wt, 'fix.txt'), 'fix\n');
    f.git(f.wt, 'add', '-A'); f.git(f.wt, 'commit', '-qm', 'fix: round 2\n\nPushed back: a.js:1 — $(touch PWNED) — the reviewer misread it\n  Pushed back: indented, so not a record');
    f.git(f.wt, 'merge', '-q', '--no-edit', 'base-work');
    heads(f);
    previous(f, 'run-2', [`Reviewed head: ${f.head}`, `Round: 2 — re-review since ${f.mb}`]);
    const out = which(f);
    assert.doesNotMatch(out, /STOP/, out);
    assert.match(out, new RegExp(`^Round: 3 — re-review since ${f.head}$`, 'm'), out);
    assert.equal(written(f, 'pr/PREV_HEAD'), `${f.head}\n`);
    const prev = written(f, 'previous.md');
    assert.match(prev, /the finding of run-2/, 'the previous review, whole');
    assert.equal(prev.split('\n## Pushed back\n')[1], '\nPushed back: a.js:1 — $(touch PWNED) — the reviewer misread it\n', 'this PR\'s own commits only, and whole lines only');
    assert.ok(!pwned(f));
  });

  test(`${sh}: a previous review with no Round line was round 1, and a range with no pushback says none`, () => {
    const f = fixture();
    heads(f);
    previous(f, 'run-1', [`Reviewed head: ${f.mb}`]);
    const out = which(f);
    assert.match(out, new RegExp(`^Round: 2 — re-review since ${f.mb}$`, 'm'), out);
    assert.equal(written(f, 'previous.md').split('\n## Pushed back\n')[1], '\nnone\n');
  });

  test(`${sh}: the same head run again keeps its round and its range, and rebuilds previous.md from the review it re-reviewed`, () => {
    const f = fixture();
    fs.writeFileSync(path.join(f.wt, 'fix.txt'), 'fix\n');
    f.git(f.wt, 'add', '-A'); f.git(f.wt, 'commit', '-qm', 'fix: round 2\n\nPushed back: a.js:1 — a finding — a reason');
    const head = heads(f);
    const older = 'PR #7 — Review\n\nthe review of round 1\n\n## Pushed back\n\nPushed back: only in the old file\n\n## Accepted\n\n- an accepted finding\n';
    previous(f, 'run-2', [`Reviewed head: ${head}`, `Round: 2 — re-review since ${f.head}`], older);
    const out = which(f);
    assert.doesNotMatch(out, /STOP/, out);
    assert.match(out, new RegExp(`^Round: 2 — re-review since ${f.head}$`, 'm'), 'an unchanged head is not a new round');
    assert.equal(written(f, 'pr/PREV_HEAD'), `${f.head}\n`, 'the range starts where the rerun review\'s did, so it is never empty');
    assert.equal(written(f, 'previous.md'), 'PR #7 — Review\n\nthe review of round 1\n\n## Pushed back\n\nPushed back: a.js:1 — a finding — a reason\n', 'the review two back, with the lists read again');
  });

  test(`${sh}: a first review run again, a rewritten branch, another base or policy and a lost previous.md are all first reviews`, () => {
    const f = fixture();
    // A commit the checkout holds that this head does not descend from, as a force-push leaves behind.
    f.git(f.wt, 'checkout', '-q', '-b', 'before-rewrite', f.mb);
    fs.writeFileSync(path.join(f.wt, 'old.txt'), 'old\n');
    f.git(f.wt, 'add', '-A'); f.git(f.wt, 'commit', '-qm', 'before the rewrite');
    const rewritten = f.git(f.wt, 'rev-parse', 'HEAD');
    f.git(f.wt, 'checkout', '-q', '-');
    const head = heads(f);
    const first = (dir, lines, why) => {
      // What an earlier run of the block in this run directory left behind must not survive the decision.
      fs.writeFileSync(path.join(f.run, 'previous.md'), 'left over\n');
      fs.writeFileSync(path.join(f.run, 'pr/PREV_HEAD'), `${f.mb}\n`);
      previous(f, dir, lines);
      const out = which(f);
      assert.doesNotMatch(out, /STOP/, out);
      assert.match(out, /^Round: 1 — first review$/m, `${dir}: ${out}`);
      assert.match(out, new RegExp(`^why: .*${why}`, 'm'), `${dir}: ${out}`);
      assert.equal(written(f, 'pr/PREV_HEAD'), null, `${dir}: no range, so no peer takes this for a re-review`);
      assert.equal(written(f, 'previous.md'), null, `${dir}: nothing for a reviewer to re-check`);
    };
    first('first-again', [`Reviewed head: ${head}`, 'Round: 1 — first review'], 'run again');
    first('rewritten', [`Reviewed head: ${rewritten}`, `Round: 3 — re-review since ${f.mb}`], 'not an ancestor');
    first('gone', [`Reviewed head: ${'e'.repeat(40)}`, `Round: 3 — re-review since ${f.mb}`], 'not in this repository');
    first('lost', [`Reviewed head: ${head}`, `Round: 2 — re-review since ${f.mb}`], 'lost its previous.md');
    // A review written before the range's start was always a full id: no range to trust, so the full audit.
    first('short-since', [`Reviewed head: ${head}`, `Round: 2 — re-review since ${f.mb.slice(0, 12)}`], 'no full commit id');
    first('other-base', [`Reviewed head: ${f.mb}`, 'Round: 2 — re-review since x', `Base: production @ ${f.mb}`], 'base');
    first('other-policy', [`Reviewed head: ${f.mb}`, `Policy: ${'b'.repeat(40)}`], 'policy');
    first('no-policy', [`Reviewed head: ${f.mb}`, 'Policy:'], 'policy');
  });

  test(`${sh}: a previous review with no usable head stops, and its text never runs`, () => {
    const f = fixture();
    const head = heads(f);
    for (const lines of [['Round: 2 — re-review since $(touch PWNED)'], ['Reviewed head: $(touch PWNED)', 'Round: $(touch PWNED)'], [`Reviewed head: ${head.slice(0, 12)}`, `Round: 2 — re-review since ${f.mb}`]]) {
      previous(f, 'wt$(touch${IFS}PWNED)', lines);
      fs.writeFileSync(path.join(f.run, 'previous.md'), 'left over\n');
      fs.writeFileSync(path.join(f.run, 'pr/PREV_HEAD'), `${f.mb}\n`);
      assert.match(which(f), /STOP: the previous review names no reviewed head/, 'an id not written in full is no id: it could name a ref, or miss the same head');
      assert.equal(written(f, 'previous.md'), null, 'a stop leaves no earlier run\'s previous.md');
      assert.equal(written(f, 'pr/PREV_HEAD'), null, 'nor its range');
    }
    assert.ok(!pwned(f));
  });

  test(`${sh}: a range the block cannot read stops with nothing half-built`, () => {
    const f = fixture();
    const head = heads(f);
    const stops = (lines, older, message) => {
      // What an earlier run of the block left must not outlive a stop either: a peer would read it as this round's.
      fs.writeFileSync(path.join(f.run, 'previous.md'), 'left over\n');
      fs.writeFileSync(path.join(f.run, 'pr/PREV_HEAD'), `${f.mb}\n`);
      previous(f, 'run-2', lines, older);
      const out = which(f);
      assert.match(out, message, out);
      assert.doesNotMatch(out, /^Round:/m, 'no round is announced for a review that stopped');
      assert.equal(written(f, 'previous.md'), null, 'no half-built previous.md');
      assert.equal(written(f, 'pr/PREV_HEAD'), null);
    };
    stops([`Reviewed head: ${head}`, `Round: 2 — re-review since ${'e'.repeat(40)}`], 'the review of round 1\n', /STOP: cannot build previous\.md/);
    fs.writeFileSync(path.join(f.run, 'pr/HEAD_OID'), `${'e'.repeat(40)}\n`);
    stops([`Reviewed head: ${f.mb}`], undefined, /STOP: the PR head is not in this checkout/);
  });

  // The files step 0 leaves for the range block, for a head the fixture moved past the PR's.
  const range = (f, prev, base) => {
    const head = f.git(f.wt, 'rev-parse', 'HEAD');
    fs.mkdirSync(path.join(f.run, 'pr'), { recursive: true });
    for (const [name, value] of [['WT', f.wt], ['PREV_HEAD', prev], ['HEAD_OID', head]]) fs.writeFileSync(path.join(f.run, 'pr', name), `${value}\n`);
    const changed = spawnSync('git', ['diff', '--name-only', '-z', '--no-renames', f.git(f.wt, 'merge-base', base, head), head], { cwd: f.wt, env: f.env });
    assert.equal(changed.status, 0);
    fs.writeFileSync(path.join(f.run, 'pr/changed'), changed.stdout);
  };
  const runDelta = (f) => runScript(f, sh, 'delta.sh', fill(stepBlock(review, '4. **Peers.**', '5. **Read the diff in full**', 1), f), f.wt);
  const deltaFiles = (f) => [...fs.readFileSync(path.join(f.run, 'delta.diff'), 'utf8').matchAll(/^diff --git a\/(.*) b\/.*$/gm)].map((m) => m[1]).sort();

  test(`${sh}: step 4's re-review range is the PR's own files since the previous head, and stays empty with none`, () => {
    const f = fixture();
    assert.doesNotMatch(setup(f, sh, f.wt), /STOP/);
    const delta = () => runScript(f, sh, 'delta.sh', fill(stepBlock(review, '4. **Peers.**', '5. **Read the diff in full**', 1), f), f.wt);
    fs.writeFileSync(path.join(f.run, 'pr/PREV_HEAD'), `${f.mb}\n`);
    let out = delta();
    assert.doesNotMatch(out, /STOP/, out);
    const diff = fs.readFileSync(path.join(f.run, 'delta.diff'), 'utf8');
    assert.ok(diff.includes(HOSTILE_FILE), 'a hostile name is diffed as data');
    assert.ok(!pwned(f), 'a touched name ran as shell');
    fs.writeFileSync(path.join(f.run, 'pr/PREV_HEAD'), '$(touch PWNED)\n');
    assert.match(delta(), /STOP: PREV_HEAD is not a commit id/);
    fs.writeFileSync(path.join(f.run, 'pr/PREV_HEAD'), `${f.head}\n`);
    out = delta();
    assert.doesNotMatch(out, /STOP/, out);
    assert.equal(fs.readFileSync(path.join(f.run, 'delta.diff'), 'utf8'), '', 'an empty range never means the whole repository');
    fs.rmSync(path.join(f.run, 'pr/changed'));
    assert.match(delta(), /STOP: cannot diff the re-review range/, 'a changed-file list that can\'t be read is not an empty one');
    assert.ok(!pwned(f));
  });

  test(`${sh}: step 4's re-review range keeps what a merge from the base itself changed, and none of the base's own files`, () => {
    const f = fixture();
    const write = (file, content) => fs.writeFileSync(path.join(f.wt, file), content);
    const commit = (msg) => { f.git(f.wt, 'add', '-A'); f.git(f.wt, 'commit', '-qm', msg); };
    // The base moves on: two files the PR also added, and one only the base touches.
    f.git(f.wt, 'checkout', '-q', '-b', 'base-work', 'origin/main');
    write('b', 'base\n'); write('moved-new.txt', 'base\n'); write('secret', 'base only\n');
    commit('base');
    f.git(f.wt, 'checkout', '-q', '-');
    write('fix.txt', 'fix\n');
    commit('fix round');
    // The merge conflicts on both shared files: one resolved by hand, one by taking the base's side
    // whole. It also edits a file neither side touched in the range.
    const merge = spawnSync('git', ['merge', '-q', 'base-work'], { cwd: f.wt, env: f.env, encoding: 'utf8' });
    assert.notEqual(merge.status, 0, 'the fixture needs a conflict');
    write('b', 'resolved by hand\n');
    f.git(f.wt, 'checkout', '-q', '--theirs', 'moved-new.txt');
    write('docs/plans/auto/slice.md', '# Slice\n\nedited inside the merge\n');
    commit('merge base');
    range(f, f.head, 'base-work');
    const out = runDelta(f);
    assert.doesNotMatch(out, /STOP/, out);
    assert.deepEqual(deltaFiles(f), ['b', 'docs/plans/auto/slice.md', 'fix.txt', 'moved-new.txt'], 'the fix commit, both conflict resolutions and the merge\'s own edit, and not the file only the base changed');
    assert.ok(!pwned(f));
  });

  // A branch merged into the PR is the PR's own change wherever its commits sit; the base's are not.
  test(`${sh}: step 4's re-review range keeps a branch merged into the PR, and drops a clean merge from the base`, () => {
    const f = fixture();
    const write = (file, content) => fs.writeFileSync(path.join(f.wt, file), content);
    const commit = (msg) => { f.git(f.wt, 'add', '-A'); f.git(f.wt, 'commit', '-qm', msg); };
    f.git(f.wt, 'checkout', '-q', '-b', 'base-work', 'origin/main');
    write('secret', 'base only\n');
    commit('base');
    f.git(f.wt, 'checkout', '-q', '-b', 'side', f.head);
    write('side.txt', 'from a co-author\'s branch\n');
    commit('side');
    f.git(f.wt, 'checkout', '-q', HOSTILE);
    f.git(f.wt, 'merge', '-q', '--no-ff', '--no-edit', 'side');
    f.git(f.wt, 'merge', '-q', '--no-edit', 'base-work');
    range(f, f.head, 'base-work');
    const out = runDelta(f);
    assert.doesNotMatch(out, /STOP/, out);
    assert.deepEqual(deltaFiles(f), ['side.txt'], 'the merged branch\'s file is reviewed, and the base\'s is not');
  });

  test(`${sh}: step 4's re-review range shows a file renamed since the previous head under both names`, () => {
    const f = fixture();
    f.git(f.wt, 'mv', 'shrunk.txt', 'renamed.txt');
    f.git(f.wt, 'commit', '-qm', 'rename');
    range(f, f.head, 'origin/main');
    // The checkout's own rename detection, on by default, must not decide what the reviewers see.
    for (const renames of ['true', 'false']) {
      f.git(f.wt, 'config', 'diff.renames', renames);
      const out = runDelta(f);
      assert.doesNotMatch(out, /STOP/, out);
      assert.deepEqual(deltaFiles(f), ['renamed.txt', 'shrunk.txt'], `diff.renames=${renames}: the old name's deletion and the new name's addition`);
    }
  });

  // --remerge-diff came with git 2.36. Only a range that holds a merge may need it.
  test(`${sh}: step 4's re-review range asks git for a remerge only when the range holds a merge`, () => {
    const f = fixture();
    const real = spawnSync('sh', ['-c', 'command -v git'], { env: f.env, encoding: 'utf8' }).stdout.trim();
    fs.writeFileSync(path.join(f.d, 'bin/git'), `#!/bin/sh\nfor a in "$@"; do [ "$a" != --remerge-diff ] || { echo "error: unknown option remerge-diff" >&2; exit 129; }; done\nexec "${real}" "$@"\n`, { mode: 0o755 });
    fs.writeFileSync(path.join(f.wt, 'fix.txt'), 'fix\n');
    f.git(f.wt, 'add', '-A'); f.git(f.wt, 'commit', '-qm', 'fix round');
    range(f, f.head, 'origin/main');
    let out = runDelta(f);
    assert.doesNotMatch(out, /STOP/, out);
    assert.deepEqual(deltaFiles(f), ['fix.txt'], 'an older git still reviews a range with no merge');
    f.git(f.wt, 'checkout', '-q', '-b', 'side', f.head);
    fs.writeFileSync(path.join(f.wt, 'side.txt'), 'side\n');
    f.git(f.wt, 'add', '-A'); f.git(f.wt, 'commit', '-qm', 'side');
    f.git(f.wt, 'checkout', '-q', HOSTILE);
    f.git(f.wt, 'merge', '-q', '--no-ff', '--no-edit', 'side');
    range(f, f.head, 'origin/main');
    out = runDelta(f);
    assert.match(out, /STOP: cannot diff the re-review range/, 'with a merge in the range, an older git stops instead of reviewing a short list');
  });

  test(`${sh}: the file-size gate reads the pinned diff, not the checkout, and survives hostile names`, () => {
    const f = fixture();
    assert.doesNotMatch(setup(f, sh, f.wt), /STOP/);
    fs.writeFileSync(path.join(f.wt, HOSTILE_FILE), 'short\n');
    const block = stepBlock(review, '7. **Grep gates.**', '8. **Own audit.**');
    const out = runScript(f, sh, 'size.sh', fill(block, f), f.wt);
    assert.ok(out.includes(`${HOSTILE_FILE}: 0 -> 1001  <-- CROSSED 1k`), out);
    assert.ok(!pwned(f));
  });

  test(`${sh}: the file-size gate leaves alone an oversized file the PR shrinks, moved or not`, () => {
    const f = fixture();
    assert.doesNotMatch(setup(f, sh, f.wt), /STOP/);
    const out = runScript(f, sh, 'size.sh', fill(stepBlock(review, '7. **Grep gates.**', '8. **Own audit.**'), f), f.wt);
    assert.doesNotMatch(out, /shrunk\.txt|moved-(old|new)\.txt/, out);
    assert.ok(out.includes(`${HOSTILE_FILE}: 0 -> 1001  <-- CROSSED 1k`), out);
  });
}

// The size rule: flag a file pushed across ~1000 lines, or an oversized file that grows; never one that shrinks.
test('the file-size gate flags crossing and growth, not an oversized file that shrinks or holds', () => {
  const prog = stepBlock(review, '7. **Grep gates.**', '8. **Own audit.**').match(/'(BEGIN\{[^']*\})'/)[1];
  const size = (b, a) => spawnSync('awk', ['-v', `b=${b}`, '-v', `a=${a}`, prog], { encoding: 'utf8' }).stdout;
  assert.equal(size(900, 1001), '900 -> 1001  <-- CROSSED 1k');
  assert.equal(size(1100, 1200), '1100 -> 1200');
  assert.equal(size(1200, 1150), '');
  assert.equal(size(1200, 1200), '');
});

test('step 0 has no checkout-path placeholder: the worktree comes from git inside the block', () => {
  const block = stepBlock(review, '0. **Set up.**', '1. **Intent sources.**');
  assert.doesNotMatch(block, /<worktree>/);
  assert.match(block, /git rev-parse --show-toplevel/);
});

test('the rubric is copied before the peer count can skip the launches', () => {
  const copy = review.indexOf('/../adversarial-reviewer/SKILL.md');
  assert.ok(copy > 0 && copy < review.indexOf('When it is 0, launch nothing'), 'rubric copy precedes the zero-peer skip');
  assert.match(review, /realpath "<this SKILL\.md>"/);
});

// Peers launch at step 4 and read touched files from <files>, so the copies exist before any launch.
test('the touched files are copied before the peer count can skip the launches', () => {
  const copy = review.indexOf('OUT="<run>/head"');
  assert.ok(copy > 0 && copy < review.indexOf('When it is 0, launch nothing'), 'the copies precede the launches');
  assert.match(review, /^\s*\| `<files>` \| `<run>\/head\/index`/m);
});

test('the plan line implement writes, under its marker, still matches step 1\'s exact-line grep', () => {
  const impl = fs.readFileSync(new URL('../skills/implement/planned-slice.md', import.meta.url), 'utf8');
  const snippet = impl.match(/```markdown\n(<!-- written by implement --afk -->\nQuestions: do not block merge\n)```/);
  assert.ok(snippet, 'implement shows the marked plan line');
  const grep = review.match(/grep -q -x -F -e 'Questions: do not block merge' -- "\$c"/);
  assert.ok(grep, 'step 1 matches the line exactly');
  const d = fs.mkdtempSync(path.join(isolated.home, 'marked-'));
  fs.writeFileSync(path.join(d, 'design.md'), `# S1\n\n${snippet[1]}`);
  const r = spawnSync('sh', ['-c', grep[0].replace('"$c"', '"$1"'), 'sh', path.join(d, 'design.md')]);
  assert.equal(r.status, 0);
});

// Steps 1 to 3 read the inputs step 0 saved; a second read could see a different PR body or base.
test('steps 1 to 3 read the saved policy inputs, never a fresh copy', () => {
  const steps = review.slice(review.indexOf('1. **Intent sources.**'), review.indexOf('4. **Peers.**'));
  assert.doesNotMatch(steps, /devkit-config"? (docs|review-rules) --project-ref/);
  assert.doesNotMatch(steps, /--json [\w,]*body/);
  assert.match(steps, /<run>\/pr\/body/);
  assert.match(steps, /<run>\/pr\/tiers/);
  assert.doesNotMatch(steps, /closingIssuesReferences/, 'the closing issues come from the hashed selectors');
  assert.match(steps, /<run>\/pr\/selectors/);
});

test('a resumed review restarts when a capture never finished', () => {
  const resume = review.slice(review.indexOf('### Resuming an interrupted review'), review.indexOf('## Empirical gate'));
  assert.match(resume, /<run>\/pr\/CAPTURED/);
  assert.match(resume, /<run>\/head\/COPIED/);
  assert.match(resume, /fresh run/);
});

// The tier picker reads <run>/pr/tiers, and merge-pr must extract the same values to reach the same hash.
test('pr-review and merge-pr extract Tier lines the same way', () => {
  const merge = fs.readFileSync(new URL('../skills/merge-pr/SKILL.md', import.meta.url), 'utf8');
  const extract = (doc) => doc.match(/tr -d '\\r' < "\$\w+\/body" \| (.*) > "\$\w+\/tiers"/)?.[1];
  assert.ok(extract(review), 'pr-review extracts the Tier lines');
  assert.equal(extract(merge), extract(review));
  assert.match(review, /git -C "\$\(L WT\)" hash-object --stdin/);
  assert.match(merge, /git -C "\$G" hash-object --stdin/);
});

// The policy hash: the same inputs, extracted the same way and in the same order, in both skills.
test('pr-review and merge-pr hash the same policy inputs the same way', () => {
  const merge = fs.readFileSync(new URL('../skills/merge-pr/SKILL.md', import.meta.url), 'utf8');
  const selectors = (doc) => doc.match(/^\s*(\{ for k in slice design 'questions file'; do .*) > "\$\w+\/selectors"$/m)?.[1].replace(/\$[PT]\//g, '$X/');
  assert.ok(selectors(review), 'pr-review extracts the Slice, Design, Questions file and Part of lines and the closing issues');
  assert.equal(selectors(merge), selectors(review));
  const bodies = (doc) => doc.match(/^\s*(\{ sed -n 's\/\^issue: .*"\$\w+\/selectors"; done < "\$\w+\/refs")$/m)?.[1].replace(/\$[PT]\//g, '$X/');
  assert.ok(bodies(review), 'pr-review digests each issue body');
  const repo = (doc) => doc.match(/^\s*REPO=\$\(.* --json url -q \.url( \| sed 's#\/pull\/\[0-9\]\*\$##'\))/m)?.[1] ?? doc.match(/^\s*REPO=\$\(printf '%s\\n' "\$URL"( \| sed 's#\/pull\/\[0-9\]\*\$##'\))$/m)?.[1];
  assert.ok(review.includes(`REPO=$(gh pr view "$(L N)" --json url -q .url | sed 's#/pull/[0-9]*$##')`), 'pr-review derives the base repository from the PR URL');
  assert.equal(repo(merge), repo(review), 'both gates derive the base repository the same way');
  assert.equal(bodies(merge), bodies(review));
  const issues = (doc) => doc.match(/^\s*gh pr view "[^"]+" (--json closingIssuesReferences .*) > "\$\w+\/issues" \|\| stop .*$/m)?.[1];
  assert.ok(issues(review), 'pr-review reads the closing issues');
  assert.equal(issues(merge), issues(review));
  const inputs = (doc) => doc.match(/\{ (sed 1d "\$\w+\/policy-rules";.*) \} \| git -C "[^"]+" hash-object --stdin/)?.[1].replace(/\$[PT]\//g, '$X/');
  assert.ok(inputs(review), 'pr-review hashes the policy inputs');
  assert.equal(inputs(merge), inputs(review));
  assert.match(inputs(review), /cat "\$X\/tiers"; echo '-- slice'; cat "\$X\/selectors"/);
});
