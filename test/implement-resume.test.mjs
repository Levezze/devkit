// implement's resume, partial-slice and delivery transitions, driven through the skill's own
// resume-state block against a scratch repository whose slice moves through them: units recorded
// in the design doc's `Built:` line, a skipped unit, unshipped commits, a partial PR merged, a
// fresh branch off the updated default branch, and the last unit closing the slice.
//
// What stays prose, and is checked only by question-policy.test.mjs's wording tests: eligibility
// (bucket, status, Blocked by), the HITL ask, which units to skip (the frozen check has its own
// tests in implement-frozen.test.mjs), the README status and next-action edits, the questions, and
// the /pr and /afk-merge handoffs, which run in other skills.
// Run: node --test test/implement-resume.test.mjs
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { HOSTILE, gitIn, shells, stepBlock } from './helpers/pr-fixture.mjs';

const skill = fs.readFileSync(new URL('../skills/implement/SKILL.md', import.meta.url), 'utf8');
const block = stepBlock(skill, '**Already built.**', '**Buildable units.**');
const dirs = [];
after(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });

const baseEnv = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.invalid' };
const git = gitIn(baseEnv);
const DESIGN = 'docs/plans/acme/slices/S1-login/design.md';

const design = (built) => `# S1 login — Design\n\nTier: standard\n\n## §3.1.8 Tests\n\nBuilt: U9.9 is quoted here, not a record.\n\n## §3.1.9 Units\n\n| Unit | Goal | Stories | Depends on | Tier | HITL/AFK |\n|---|---|---|---|---|---|\n| U1.1 | form | US-1 | — | standard | AFK |\n| U1.2 | session | US-1 | U1.1 | standard | AFK |\n| U1.3 | partner SSO | US-2 | U1.2 | standard | AFK |\n${built === undefined ? '' : `\nBuilt: ${built}\n`}\n## §3.1.10 PRD and slice delta\n\nnone\n`;

// A repository with an origin (owner `acme`, repository `web`) whose default branch is main, and a
// stub gh. `gh repo view` answers the base repository gh resolves (gh.base, else acme/web);
// `gh pr list` answers from a file of tab-separated number, head owner, head branch, base, head
// repository name and URL. The origin's URL is a hosted one, mapped to the local bare repository
// with insteadOf, since a filesystem remote names no hosted repository.
function hosted(r, remote, url, target) {
  git(r, 'remote', 'set-url', remote, url);
  git(r, 'config', `url.${target}.insteadOf`, url);
}

function fixture() {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'implement-resume-')));
  dirs.push(d);
  const bare = path.join(d, 'acme', 'web.git');
  const r = path.join(d, 'r');
  git(d, 'init', '-q', '--bare', '-b', 'main', bare);
  git(d, 'clone', '-q', bare, r);
  hosted(r, 'origin', 'https://example.invalid/acme/web.git', bare);
  fs.mkdirSync(path.dirname(path.join(r, DESIGN)), { recursive: true });
  fs.writeFileSync(path.join(r, DESIGN), design());
  git(r, 'add', '-A'); git(r, 'commit', '-qm', 'plan');
  git(r, 'push', '-q', 'origin', 'main');
  git(r, 'remote', 'set-head', 'origin', 'main');
  const bin = path.join(d, 'bin');
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'gh'), `#!/bin/sh\n[ ! -f "${d}/gh.fail" ] || exit 1\nif [ "$1 $2" = "repo view" ]; then if [ -f "${d}/gh.base" ]; then cat "${d}/gh.base"; else echo https://example.invalid/acme/web; fi; exit 0; fi\n[ "$1 $2" = "pr list" ] || exit 1\nprintf '%s\\n' "$*" > "${d}/gh.args"\n[ ! -f "${d}/gh.prs" ] || cat "${d}/gh.prs"\n`, { mode: 0o755 });
  return { d, r, env: { ...baseEnv, PATH: `${bin}:${process.env.PATH}` } };
}

// The block's inputs go in a file, one per line: the design doc's path, the skipped units, and
// the units this run built that the design doc doesn't record.
function state(sh, { d, r, env }, skipped = '', { design = DESIGN, runBuilt = '' } = {}) {
  const args = path.join(d, 'args');
  fs.writeFileSync(args, `${design}\n${skipped}\n${runBuilt}\n`);
  const script = path.join(d, 'state.sh');
  fs.writeFileSync(script, block.replaceAll('<args>', args));
  const res = spawnSync(sh, [script], { cwd: r, env, encoding: 'utf8' });
  const out = `${res.stdout}${res.stderr}`;
  const line = (k) => (out.match(new RegExp(`^${k}: (.*)$`, 'm')) || [])[1];
  return { out, line };
}

// Builds a unit the way §3 step 3 does: the code and the Built: line in one commit.
function build(r, unit, built) {
  fs.writeFileSync(path.join(r, `${unit}.txt`), unit);
  fs.writeFileSync(path.join(r, DESIGN), design(built));
  git(r, 'add', '-A'); git(r, 'commit', '-qm', `feat: ${unit}`);
}

const row = (n, owner, head, base = 'main', name = 'web') => `${n}\t${owner}\t${head}\t${base}\t${name}\thttps://example.invalid/${owner}/${name}/pull/${n}\n`;

for (const sh of shells) {
  test(`${sh}: a slice moves through build, partial delivery, resume after merge and close`, () => {
    const fx = fixture();
    const { r } = fx;
    git(r, 'checkout', '-qb', 'feat/S1-login');

    // Fresh slice: nothing built, nothing to ship.
    let s = state(sh, fx);
    assert.equal(s.line('units'), 'U1.1 U1.2 U1.3', s.out);
    assert.equal(s.line('built'), 'none', s.out);
    assert.equal(s.line('to build'), 'U1.1 U1.2 U1.3', s.out);
    assert.equal(s.line('unshipped'), '0', s.out);
    assert.equal(s.line('next'), 'build U1.1', s.out);
    assert.equal(s.line('slice'), 'partial', s.out);
    assert.equal(s.line('open PR'), 'none', s.out);

    // One unit built: resume picks up at the next, never rebuilding U1.1.
    build(r, 'U1.1', 'U1.1');
    s = state(sh, fx);
    assert.equal(s.line('built'), 'U1.1', s.out);
    assert.equal(s.line('to build'), 'U1.2 U1.3', s.out);
    assert.equal(s.line('unshipped'), '1', s.out);
    assert.equal(s.line('next'), 'build U1.2', s.out);

    // U1.3 is frozen and skipped; once U1.2 is built nothing is left, and the branch delivers a
    // partial slice.
    build(r, 'U1.2', 'U1.1, U1.2');
    s = state(sh, fx, 'U1.3');
    assert.equal(s.line('skipped'), 'U1.3', s.out);
    assert.equal(s.line('to build'), 'none', s.out);
    assert.equal(s.line('unshipped'), '2', s.out);
    assert.equal(s.line('next'), 'deliver (§4, §5)', s.out);
    assert.equal(s.line('slice'), 'partial', s.out);

    // The partial PR is open: the run updates it instead of opening another.
    fs.writeFileSync(path.join(fx.d, 'gh.prs'), row(7, 'acme', 'feat/S1-login'));
    s = state(sh, fx, 'U1.3');
    assert.equal(s.line('open PR'), '#7', s.out);
    assert.match(fs.readFileSync(path.join(fx.d, 'gh.args'), 'utf8'), /--head feat\/S1-login --base main --state open --json number,headRepositoryOwner,headRefName,baseRefName/);
    fs.rmSync(path.join(fx.d, 'gh.prs'));

    // The partial PR merges. A fresh branch off the updated default branch reads the Built: line
    // the merge brought, and builds only what is left.
    git(r, 'checkout', '-q', 'main');
    git(r, 'merge', '-q', '--ff-only', 'feat/S1-login');
    git(r, 'push', '-q', 'origin', 'main');
    git(r, 'checkout', '-qb', 'feat/S1-login-2');
    s = state(sh, fx);
    assert.equal(s.line('built'), 'U1.1 U1.2', s.out);
    assert.equal(s.line('to build'), 'U1.3', s.out);
    assert.equal(s.line('unshipped'), '0', s.out);
    assert.equal(s.line('next'), 'build U1.3', s.out);

    // The last unit closes the slice.
    build(r, 'U1.3', 'U1.1, U1.2, U1.3');
    s = state(sh, fx);
    assert.equal(s.line('to build'), 'none', s.out);
    assert.equal(s.line('next'), 'deliver (§4, §5)', s.out);
    assert.equal(s.line('slice'), 'complete', s.out);

    // Delivered and merged: nothing to build and nothing to ship, so no PR.
    git(r, 'checkout', '-q', 'main');
    git(r, 'merge', '-q', '--ff-only', 'feat/S1-login-2');
    git(r, 'push', '-q', 'origin', 'main');
    git(r, 'checkout', '-qb', 'feat/S1-login-3');
    s = state(sh, fx);
    assert.equal(s.line('next'), 'stop: nothing to build or ship', s.out);
    assert.equal(s.line('slice'), 'complete', s.out);
  });

  test(`${sh}: a done slice whose closing commit was never pushed resumes at delivery`, () => {
    const fx = fixture();
    git(fx.r, 'checkout', '-qb', 'feat/S1-login');
    build(fx.r, 'U1.1', 'U1.1, U1.2, U1.3');
    const s = state(sh, fx);
    assert.equal(s.line('to build'), 'none', s.out);
    assert.equal(s.line('unshipped'), '1', s.out);
    assert.equal(s.line('next'), 'deliver (§4, §5)', s.out);
  });

  test(`${sh}: a skip that leaves nothing built and nothing to ship takes the no-PR exit`, () => {
    const fx = fixture();
    git(fx.r, 'checkout', '-qb', 'feat/S1-login');
    const s = state(sh, fx, 'U1.1 U1.2 U1.3');
    assert.equal(s.line('to build'), 'none', s.out);
    assert.equal(s.line('next'), 'stop: nothing to build or ship', s.out);
    assert.equal(s.line('slice'), 'partial', s.out);
  });

  test(`${sh}: a Built: unit the table doesn't list is reported, and a skip list ignores anything but unit IDs`, () => {
    const fx = fixture();
    git(fx.r, 'checkout', '-qb', 'feat/S1-login');
    build(fx.r, 'U1.1', 'U1.1, U4.2');
    const s = state(sh, fx, 'U1.3 $(touch PWNED) ;rm -rf x');
    assert.match(s.out, /^unknown built unit: U4\.2$/m, s.out);
    assert.equal(s.line('skipped'), 'U1.3', s.out);
    assert.equal(s.line('to build'), 'U1.2', s.out);
    assert.ok(!fs.existsSync(path.join(fx.r, 'PWNED')));
  });

  test(`${sh}: a missing design doc, a doc with no units table, or no default branch stops it`, () => {
    let fx = fixture();
    git(fx.r, 'checkout', '-qb', 'feat/S1-login');
    fs.rmSync(path.join(fx.r, DESIGN));
    assert.match(state(sh, fx).out, /^STOP: .*not a regular file/m);

    fx = fixture();
    git(fx.r, 'checkout', '-qb', 'feat/S1-login');
    fs.writeFileSync(path.join(fx.r, DESIGN), '# S1\n\n## §3.1.9 Units\n\n(none yet)\n');
    assert.match(state(sh, fx).out, /^STOP: .*no units/m);

    fx = fixture();
    git(fx.r, 'checkout', '-qb', 'feat/S1-login');
    git(fx.r, 'remote', 'set-head', 'origin', '-d');
    git(fx.r, 'remote', 'set-url', 'origin', path.join(fx.d, 'missing.git'));
    const out = state(sh, fx).out;
    assert.match(out, /^STOP: .*default branch/m, out);
    assert.doesNotMatch(out, /^next:/m, out);

    fx = fixture();
    git(fx.r, 'checkout', '-qb', 'feat/S1-login');
    fs.mkdirSync(path.join(fx.d, 'elsewhere'));
    fs.renameSync(path.join(fx.r, DESIGN), path.join(fx.d, 'elsewhere', 'design.md'));
    fs.symlinkSync(path.join(fx.d, 'elsewhere', 'design.md'), path.join(fx.r, DESIGN));
    assert.match(state(sh, fx).out, /^STOP: .*not a regular file/m);
  });

  test(`${sh}: with origin/HEAD unset it asks the remote for the default branch`, () => {
    const fx = fixture();
    git(fx.r, 'checkout', '-qb', 'feat/S1-login');
    git(fx.r, 'remote', 'set-head', 'origin', '-d');
    build(fx.r, 'U1.1', 'U1.1');
    const s = state(sh, fx);
    assert.equal(s.line('unshipped'), '1', s.out);
    assert.equal(s.line('next'), 'build U1.2', s.out);
  });

  test(`${sh}: refs are read in full, so a same-named tag or origin/<default> branch changes nothing`, () => {
    const fx = fixture();
    git(fx.r, 'checkout', '-qb', 'feat/S1-login');
    git(fx.r, 'branch', 'origin/main', 'refs/remotes/origin/main');
    git(fx.r, 'tag', 'feat/S1-login');
    build(fx.r, 'U1.1', 'U1.1');
    const s = state(sh, fx);
    assert.equal(s.line('unshipped'), '1', s.out);
    assert.match(fs.readFileSync(path.join(fx.d, 'gh.args'), 'utf8'), /--head feat\/S1-login --base main /);
  });

  test(`${sh}: the design path and skip list are data, even with a quote or a command in them`, () => {
    const fx = fixture();
    git(fx.r, 'checkout', '-qb', 'feat/S1-login');
    for (const dir of ["docs/it's here", 'docs/$(touch PWNED)']) {
      const design = `${dir}/design.md`;
      fs.mkdirSync(path.join(fx.r, dir), { recursive: true });
      fs.copyFileSync(path.join(fx.r, DESIGN), path.join(fx.r, design));
      const s = state(sh, fx, "U1.3 ' $(touch PWNED)", { design });
      assert.equal(s.line('units'), 'U1.1 U1.2 U1.3', s.out);
      assert.equal(s.line('skipped'), 'U1.3', s.out);
    }
    assert.ok(!fs.existsSync(path.join(fx.r, 'PWNED')) && !fs.existsSync(path.join(fx.d, 'PWNED')));
  });

  test(`${sh}: next is the first unit whose dependencies are all built, not the first in the table`, () => {
    const fx = fixture();
    git(fx.r, 'checkout', '-qb', 'feat/S1-login');
    const reordered = design().replace('| U1.1 | form | US-1 | — |', '| U1.1 | form | US-1 | U1.3 |').replace('| U1.2 | session | US-1 | U1.1 |', '| U1.2 | session | US-1 | — |');
    fs.writeFileSync(path.join(fx.r, DESIGN), reordered);
    let s = state(sh, fx);
    assert.equal(s.line('to build'), 'U1.1 U1.2 U1.3', s.out);
    assert.equal(s.line('next'), 'build U1.2', s.out);

    // Every unit left waits on a skipped one: nothing can be built, and it says why.
    s = state(sh, fx, 'U1.2');
    assert.match(s.line('next') || '', /^stop: no unit is ready: U1\.1 waits on U1\.3; U1\.3 waits on U1\.2$/, s.out);
  });

  test(`${sh}: a hosted plan's run-local Built record counts toward built and complete`, () => {
    const fx = fixture();
    git(fx.r, 'checkout', '-qb', 'feat/S1-login');
    const tmp = path.join(fx.d, 'hosted');
    fs.mkdirSync(tmp);
    fs.writeFileSync(path.join(tmp, 'design.md'), design('U1.1'));
    let s = state(sh, fx, '', { design: path.join(tmp, 'design.md'), runBuilt: 'U1.2' });
    assert.equal(s.line('built'), 'U1.1 U1.2', s.out);
    assert.equal(s.line('next'), 'build U1.3', s.out);
    s = state(sh, fx, '', { design: path.join(tmp, 'design.md'), runBuilt: 'U1.2, U1.3, U7.7' });
    assert.equal(s.line('slice'), 'complete', s.out);
    assert.match(s.out, /^unknown built unit: U7\.7$/m, s.out);
  });

  test(`${sh}: a failed fetch warns and still reports from the last fetched state`, () => {
    const fx = fixture();
    git(fx.r, 'checkout', '-qb', 'feat/S1-login');
    git(fx.r, 'remote', 'set-url', 'origin', path.join(fx.d, 'missing.git'));
    const s = state(sh, fx);
    assert.match(s.out, /^warning: fetch failed/m, s.out);
    assert.equal(s.line('next'), 'build U1.1', s.out);
  });

  test(`${sh}: a detached HEAD leaves the open PR unknown`, () => {
    const fx = fixture();
    git(fx.r, 'checkout', '-q', '--detach');
    const s = state(sh, fx);
    assert.equal(s.line('open PR'), 'unknown', s.out);
    assert.equal(s.line('next'), 'build U1.1', s.out);
  });

  test(`${sh}: an open PR counts only when its head owner, branch and base all match`, () => {
    const fx = fixture();
    git(fx.r, 'checkout', '-qb', 'feat/S1-login');
    fs.writeFileSync(path.join(fx.d, 'gh.prs'), row(5, 'someone-else', 'feat/S1-login') + row(6, 'acme', 'feat/S1-login', 'develop'));
    let s = state(sh, fx);
    assert.equal(s.line('open PR'), 'none', s.out);
    fs.writeFileSync(path.join(fx.d, 'gh.prs'), row(5, 'someone-else', 'feat/S1-login') + row(8, 'Acme', 'feat/S1-login'));
    s = state(sh, fx);
    assert.equal(s.line('open PR'), '#8', s.out);
    fs.writeFileSync(path.join(fx.d, 'gh.prs'), row(8, 'acme', 'feat/S1-login') + row(9, 'acme', 'feat/S1-login'));
    s = state(sh, fx);
    assert.match(s.out, /^STOP: .*more than one open PR.*#8 #9/m, s.out);
    assert.doesNotMatch(s.out, /^next:/m, s.out);
  });

  // Two repositories of one owner, each with a feat/S1-login → main PR: only this one's counts, the
  // lookup asks the base repository gh resolves, and the PR's URL is carried to the edit.
  test(`${sh}: the PR lookup asks the base repository, and a same-owner sibling's PR doesn't count`, () => {
    const fx = fixture();
    git(fx.r, 'checkout', '-qb', 'feat/S1-login');
    fs.writeFileSync(path.join(fx.d, 'gh.prs'), row(3, 'acme', 'feat/S1-login', 'main', 'api'));
    let s = state(sh, fx);
    assert.equal(s.line('open PR'), 'none', s.out);
    assert.equal(s.line('base'), 'example.invalid/acme/web', s.out);
    assert.equal(s.line('head'), 'acme/web', s.out);
    assert.match(fs.readFileSync(path.join(fx.d, 'gh.args'), 'utf8'), /^pr list --repo example\.invalid\/acme\/web --head /);
    fs.writeFileSync(path.join(fx.d, 'gh.prs'), row(3, 'acme', 'feat/S1-login', 'main', 'api') + row(7, 'acme', 'feat/S1-login'));
    s = state(sh, fx);
    assert.equal(s.line('open PR'), '#7', s.out);
    assert.equal(s.line('PR URL'), 'https://example.invalid/acme/web/pull/7', s.out);

    // gh's default repository is the sibling: its own PR from itself is not this branch's.
    fs.writeFileSync(path.join(fx.d, 'gh.base'), 'https://example.invalid/acme/api\n');
    fs.writeFileSync(path.join(fx.d, 'gh.prs'), row(3, 'acme', 'feat/S1-login', 'main', 'api'));
    s = state(sh, fx);
    assert.equal(s.line('open PR'), 'none', s.out);
  });

  // A triangular workflow: the branch tracks the parent but pushes to the fork, so the head is
  // the push remote's repository (branch.<b>.pushRemote, else remote.pushDefault).
  test(`${sh}: a branch that pushes to a fork takes its head from the push remote`, () => {
    for (const key of ['branch.feat/S1-login.pushRemote', 'remote.pushDefault']) {
      const fx = fixture();
      const fork = path.join(fx.d, 'alice', 'web.git');
      git(fx.d, 'clone', '-q', '--bare', path.join(fx.d, 'acme', 'web.git'), fork);
      git(fx.r, 'remote', 'add', 'fork', 'https://example.invalid/alice/web.git');
      git(fx.r, 'config', `url.${fork}.insteadOf`, 'https://example.invalid/alice/web.git');
      git(fx.r, 'checkout', '-q', '--track', '-b', 'feat/S1-login', 'origin/main');
      git(fx.r, 'config', key, 'fork');
      fs.writeFileSync(path.join(fx.d, 'gh.prs'), '42\talice\tfeat/S1-login\tmain\tweb\thttps://example.invalid/acme/web/pull/42\n');
      const s = state(sh, fx);
      assert.doesNotMatch(s.out, /STOP/, s.out);
      assert.equal(s.line('remote'), 'origin', `${key}: ${s.out}`);
      assert.equal(s.line('head'), 'alice/web', `${key}: ${s.out}`);
      assert.equal(s.line('open PR'), '#42', `${key}: ${s.out}`);
    }
  });

  // The standard fork layout: origin is the contributor's fork, upstream the parent gh resolves as
  // the base, and the open PR lives in the parent with its head in the fork.
  test(`${sh}: a fork branch finds its open PR in the parent repository`, () => {
    const fx = fixture();
    const fork = path.join(fx.d, 'alice', 'web.git');
    git(fx.d, 'clone', '-q', '--bare', path.join(fx.d, 'acme', 'web.git'), fork);
    git(fx.r, 'remote', 'rename', 'origin', 'upstream');
    git(fx.r, 'config', 'remote.upstream.gh-resolved', 'base');
    git(fx.r, 'remote', 'add', 'origin', 'https://example.invalid/alice/web.git');
    git(fx.r, 'config', `url.${fork}.insteadOf`, 'https://example.invalid/alice/web.git');
    git(fx.r, 'checkout', '-qb', 'feat/S1-login');
    git(fx.r, 'push', '-q', '-u', 'origin', 'feat/S1-login');
    fs.writeFileSync(path.join(fx.d, 'gh.prs'), '42\talice\tfeat/S1-login\tmain\tweb\thttps://example.invalid/acme/web/pull/42\n');
    const s = state(sh, fx);
    assert.doesNotMatch(s.out, /STOP/, s.out);
    assert.equal(s.line('remote'), 'origin', s.out);
    assert.equal(s.line('base'), 'example.invalid/acme/web', s.out);
    assert.equal(s.line('head'), 'alice/web', s.out);
    assert.equal(s.line('open PR'), '#42', s.out);
    assert.equal(s.line('PR URL'), 'https://example.invalid/acme/web/pull/42', s.out);
    assert.match(fs.readFileSync(path.join(fx.d, 'gh.args'), 'utf8'), /--repo example\.invalid\/acme\/web /);
  });

  // The head is the push remote's owner and name, read from its URL in any hosted form; the API host
  // comes from gh's base, never from the transport (an SSH endpoint like ssh.github.com is not one).
  for (const url of ['git@example.invalid:acme/web.git', 'ssh://git@ssh.github.com:443/acme/web.git', 'git://example.invalid/acme/web.git', 'HTTPS://EXAMPLE.INVALID/acme/web', 'https://example.invalid/acme/web/']) {
    test(`${sh}: the head is read from ${url}`, () => {
      const fx = fixture();
      git(fx.r, 'checkout', '-qb', 'feat/S1-login');
      hosted(fx.r, 'origin', url, path.join(fx.d, 'acme', 'web.git'));
      fs.writeFileSync(path.join(fx.d, 'gh.prs'), row(7, 'acme', 'feat/S1-login'));
      const s = state(sh, fx);
      assert.equal(s.line('head'), 'acme/web', s.out);
      assert.equal(s.line('base'), 'example.invalid/acme/web', s.out);
      assert.equal(s.line('open PR'), '#7', s.out);
    });
  }

  test(`${sh}: a filesystem remote names no hosted repository, so the open PR is unknown`, () => {
    const fx = fixture();
    git(fx.r, 'checkout', '-qb', 'feat/S1-login');
    git(fx.r, 'remote', 'set-url', 'origin', path.join(fx.d, 'acme', 'web.git'));
    fs.writeFileSync(path.join(fx.d, 'gh.prs'), row(7, 'acme', 'feat/S1-login'));
    const s = state(sh, fx);
    assert.equal(s.line('head'), 'unknown', s.out);
    assert.equal(s.line('open PR'), 'unknown', s.out);
    assert.ok(!fs.existsSync(path.join(fx.d, 'gh.args')), 'it asked gh about a guessed repository');
  });

  // Contacting the remote never prompts: ssh runs in batch mode with a connect timeout, keeping a
  // user's own ssh command.
  test(`${sh}: the remote is asked without prompts, keeping the user's ssh command`, () => {
    const fx = fixture();
    git(fx.r, 'checkout', '-qb', 'feat/S1-login');
    git(fx.r, 'remote', 'set-url', 'origin', 'git@example.invalid:acme/web.git');
    git(fx.r, 'config', 'core.sshCommand', 'ssh -o User=keep');
    fs.writeFileSync(path.join(fx.d, 'bin', 'ssh'), `#!/bin/sh\nprintf '%s\\n' "$*" >> "${fx.d}/ssh.args"\nexit 255\n`, { mode: 0o755 });
    const s = state(sh, fx);
    assert.equal(s.line('next'), 'build U1.1', s.out);
    assert.doesNotMatch(s.out, /Terminated/, 'the watchdog it stopped was reported as a failure');
    const args = fs.readFileSync(path.join(fx.d, 'ssh.args'), 'utf8');
    for (const opt of ['User=keep', 'BatchMode=yes', 'ConnectTimeout=10']) assert.ok(args.includes(opt), `${opt}: ${args}`);
  });

  // The remote switched its default branch to trunk; this clone's cached origin/HEAD still says main.
  test(`${sh}: a stale cached origin/HEAD gives way to the default the remote advertises`, () => {
    const fx = fixture();
    git(fx.r, 'checkout', '-qb', 'trunk');
    fs.writeFileSync(path.join(fx.r, 'trunk.txt'), 't');
    git(fx.r, 'add', '-A'); git(fx.r, 'commit', '-qm', 'trunk');
    git(fx.r, 'push', '-q', 'origin', 'trunk');
    git(path.join(fx.d, 'acme', 'web.git'), 'symbolic-ref', 'HEAD', 'refs/heads/trunk');
    git(fx.r, 'checkout', '-qb', 'feat/S1-login');
    assert.equal(git(fx.r, 'symbolic-ref', 'refs/remotes/origin/HEAD'), 'refs/remotes/origin/main', 'precondition: the cache is stale');
    const s = state(sh, fx);
    assert.equal(s.line('unshipped'), '0', s.out);
    assert.match(fs.readFileSync(path.join(fx.d, 'gh.args'), 'utf8'), /--base trunk /);
  });

  test(`${sh}: gh failing leaves the open PR unknown, and the rest of the state stands`, () => {
    const fx = fixture();
    git(fx.r, 'checkout', '-qb', 'feat/S1-login');
    fs.writeFileSync(path.join(fx.d, 'gh.fail'), '');
    const s = state(sh, fx);
    assert.equal(s.line('open PR'), 'unknown', s.out);
    assert.equal(s.line('next'), 'build U1.1', s.out);
  });

  test(`${sh}: a hostile branch name is passed to gh as data, never run`, () => {
    const fx = fixture();
    git(fx.r, 'checkout', '-qb', HOSTILE);
    const s = state(sh, fx);
    assert.equal(s.line('next'), 'build U1.1', s.out);
    assert.ok(fs.readFileSync(path.join(fx.d, 'gh.args'), 'utf8').includes(HOSTILE));
    assert.ok(!fs.existsSync(path.join(fx.r, 'PWNED')) && !fs.existsSync(path.join(fx.d, 'PWNED')));
  });

  test(`${sh}: a remote not named origin is read as the branch's own remote`, () => {
    const fx = fixture();
    const c = path.join(fx.d, 'up');
    git(fx.d, 'clone', '-q', '-o', 'upstream', path.join(fx.d, 'acme', 'web.git'), c);
    hosted(c, 'upstream', 'https://example.invalid/acme/web.git', path.join(fx.d, 'acme', 'web.git'));
    git(c, 'checkout', '-qb', 'feat/S1-login');
    git(c, 'config', 'branch.feat/S1-login.remote', 'upstream');
    build(c, 'U1.1', 'U1.1');
    fs.writeFileSync(path.join(fx.d, 'gh.prs'), row(4, 'acme', 'feat/S1-login'));
    const s = state(sh, { ...fx, r: c });
    assert.doesNotMatch(s.out, /STOP/, s.out);
    assert.equal(s.line('remote'), 'upstream', s.out);
    assert.equal(s.line('unshipped'), '1', s.out);
    assert.equal(s.line('open PR'), '#4', s.out);
  });

  test(`${sh}: unshipped counts against what the fetch returned, not a stale tracking ref`, () => {
    const fx = fixture();
    git(fx.r, 'checkout', '-qb', 'feat/S1-login');
    build(fx.r, 'U1.1', 'U1.1');
    git(fx.r, 'push', '-q', 'origin', 'feat/S1-login');
    // The PR merges elsewhere: a second clone moves main, and this checkout hasn't fetched since.
    const other = path.join(fx.d, 'other');
    git(fx.d, 'clone', '-q', path.join(fx.d, 'acme', 'web.git'), other);
    git(other, 'merge', '-q', '--ff-only', 'origin/feat/S1-login');
    git(other, 'push', '-q', 'origin', 'main');
    assert.equal(git(fx.r, 'rev-list', '--count', 'refs/remotes/origin/main..HEAD'), '1');
    const s = state(sh, fx);
    assert.equal(s.line('unshipped'), '0', s.out);
  });

  test(`${sh}: a single-branch clone compares against the fetched default branch`, () => {
    const fx = fixture();
    git(fx.r, 'checkout', '-qb', 'feat/S1-login');
    build(fx.r, 'U1.1', 'U1.1');
    git(fx.r, 'push', '-q', 'origin', 'feat/S1-login');
    const c = path.join(fx.d, 'single');
    git(fx.d, 'clone', '-q', '--single-branch', '-b', 'feat/S1-login', path.join(fx.d, 'acme', 'web.git'), c);
    const s = state(sh, { ...fx, r: c });
    assert.doesNotMatch(s.out, /STOP/, s.out);
    assert.equal(s.line('unshipped'), '1', s.out);
    assert.equal(s.line('next'), 'build U1.2', s.out);
  });

  test(`${sh}: an escaped pipe in a cell doesn't shift the Depends on column`, () => {
    const fx = fixture();
    git(fx.r, 'checkout', '-qb', 'feat/S1-login');
    const piped = design()
      .replace('| U1.1 | form | US-1 | — |', '| U1.1 | accept string \\| number | US-1 | U1.2 |')
      .replace('| U1.2 | session | US-1 | U1.1 |', '| U1.2 | session | US-1 | — |');
    fs.writeFileSync(path.join(fx.r, DESIGN), piped);
    const s = state(sh, fx);
    assert.equal(s.line('units'), 'U1.1 U1.2 U1.3', s.out);
    assert.equal(s.line('next'), 'build U1.2', s.out);
  });

  test(`${sh}: with no design doc (a plan-less fix) it still reports unshipped and the open PR`, () => {
    const fx = fixture();
    git(fx.r, 'checkout', '-qb', 'fix/typo');
    fs.writeFileSync(path.join(fx.r, 'typo.txt'), 'x');
    git(fx.r, 'add', '-A'); git(fx.r, 'commit', '-qm', 'fix: typo');
    fs.writeFileSync(path.join(fx.d, 'gh.prs'), row(12, 'acme', 'fix/typo'));
    const s = state(sh, fx, '', { design: '' });
    assert.doesNotMatch(s.out, /STOP/, s.out);
    assert.equal(s.line('unshipped'), '1', s.out);
    assert.equal(s.line('open PR'), '#12', s.out);
    assert.equal(s.line('units'), undefined, s.out);
  });

  test(`${sh}: a design path with = or a leading dash is read as a file`, () => {
    const fx = fixture();
    git(fx.r, 'checkout', '-qb', 'feat/S1-login');
    for (const dir of ['plan=v2', '-plan']) {
      fs.mkdirSync(path.join(fx.r, dir));
      fs.copyFileSync(path.join(fx.r, DESIGN), path.join(fx.r, dir, 'design.md'));
      const s = state(sh, fx, '', { design: `${dir}/design.md` });
      assert.equal(s.line('units'), 'U1.1 U1.2 U1.3', `${dir}: ${s.out}`);
    }
  });

  test(`${sh}: a remote tag named like the default branch doesn't stand in for it`, () => {
    const fx = fixture();
    const first = git(fx.r, 'rev-parse', 'HEAD');
    git(fx.r, 'commit', '-q', '--allow-empty', '-m', 'second');
    git(fx.r, 'push', '-q', 'origin', 'HEAD:refs/heads/main', `${first}:refs/tags/main`);
    git(fx.r, 'checkout', '-qb', 'feat/S1-login');
    const s = state(sh, fx);
    assert.equal(s.line('unshipped'), '0', s.out);
  });

  test(`${sh}: the remote is the branch's configured one, else the only one`, () => {
    // One remote, not named origin, and no branch config: it is the remote.
    let fx = fixture();
    let c = path.join(fx.d, 'up');
    git(fx.d, 'clone', '-q', '-o', 'upstream', path.join(fx.d, 'acme', 'web.git'), c);
    git(c, 'checkout', '-qb', 'feat/S1-login');
    let s = state(sh, { ...fx, r: c });
    assert.doesNotMatch(s.out, /STOP|warning/, s.out);
    assert.equal(s.line('unshipped'), '0', s.out);

    // A configured upstream wins over an origin that can't be reached.
    git(c, 'remote', 'add', 'origin', path.join(fx.d, 'missing.git'));
    git(c, 'config', 'branch.feat/S1-login.remote', 'upstream');
    s = state(sh, { ...fx, r: c });
    assert.doesNotMatch(s.out, /STOP|warning/, s.out);
    assert.equal(s.line('unshipped'), '0', s.out);
  });

  test(`${sh}: a missing args file stops it`, () => {
    const fx = fixture();
    git(fx.r, 'checkout', '-qb', 'feat/S1-login');
    const script = path.join(fx.d, 'noargs.sh');
    fs.writeFileSync(script, block.replaceAll('<args>', path.join(fx.d, 'absent')));
    const res = spawnSync(sh, [script], { cwd: fx.r, env: fx.env, encoding: 'utf8' });
    assert.match(`${res.stdout}${res.stderr}`, /^STOP: /m);
    assert.doesNotMatch(res.stdout, /^unshipped:/m);
  });

  test(`${sh}: the block names the remote it chose, and §5 pushes there`, () => {
    const fx = fixture();
    git(fx.r, 'checkout', '-qb', 'feat/S1-login');
    assert.equal(state(sh, fx).line('remote'), 'origin');
    const push = skill.slice(skill.indexOf('2. **Push:**'), skill.indexOf('3. **Open it yourself.**'));
    assert.doesNotMatch(push, /push -u origin/, push);
    assert.match(push, /`remote:` line/, push);
  });
}

// git-commit and implement share the bounded remote call and the default-branch resolution.
test('git-commit and implement ask the remote the same way', () => {
  const commit = fs.readFileSync(new URL('../skills/git-commit/SKILL.md', import.meta.url), 'utf8');
  const fn = (t) => (t.match(/^bounded\(\) \{[\s\S]*?^\}$/m) || [])[0];
  assert.ok(fn(block), 'implement has no bounded()');
  assert.equal(fn(stepBlock(commit, '## Without git-master', 'Additional details:')), fn(block));
});
