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
import { batchMode, credentialRemote, lateMarker, psWorks, quietHelper, recordingSetsid, recordingSsh, stallingSsh, waitUntil, withoutProcessGroups } from './helpers/remote-fixture.mjs';

const skill = fs.readFileSync(new URL('../skills/implement/SKILL.md', import.meta.url), 'utf8');
const block = stepBlock(skill, '**Already built.**', '**Buildable units.**');
const dirs = [];
after(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });

// Hosted-looking SSH URLs reach the local bare repositories through a stub ssh that runs the
// remote command here: `git@example.invalid:<dir>/acme/web.git` names the repository acme/web and
// serves <dir>/acme/web.git, with no URL rewrite that would hide the URL the block reads.
const sshBin = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'implement-ssh-')));
dirs.push(sshBin);
// `ssh -G [<user>@]<host>` prints the host's configuration the way ssh does: `hostname <host>`, or
// the hostname an alias in $SSH_ALIASES (lines of `<alias> <hostname>`, `-` for one ssh can't
// read) maps it to. With $SSH_G_LOG set, it appends the destination it was given there.
fs.writeFileSync(path.join(sshBin, 'ssh'), '#!/bin/sh\nfor a; do [ "$a" != -G ] || g=1; last=$a; done\nif [ -n "$g" ]; then [ -z "$SSH_G_LOG" ] || printf \'%s\\n\' "$last" >> "$SSH_G_LOG"; k=${last##*@}; h=$(awk -v a="$k" \'$1 == a { print $2 }\' "${SSH_ALIASES:-/dev/null}"); [ "$h" != - ] || exit 255; printf \'hostname %s\\n\' "${h:-$k}"; exit 0; fi\nexec sh -c "$last"\n', { mode: 0o755 });
const baseEnv = { ...process.env, PATH: `${sshBin}:${process.env.PATH}`, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.invalid' };
for (const k of ['GIT_SSH', 'GIT_SSH_COMMAND', 'GIT_ASKPASS', 'SSH_ASKPASS', 'SSH_ASKPASS_REQUIRE']) delete baseEnv[k];
const git = gitIn(baseEnv);
const hostedUrl = (d, owner, name = 'web') => `git@example.invalid:${d}/${owner}/${name}.git`;
const DESIGN = 'docs/plans/acme/slices/S1-login/design.md';

const design = (built) => `# S1 login — Design\n\nTier: standard\n\n## §3.1.8 Tests\n\nBuilt: U9.9 is quoted here, not a record.\n\n## §3.1.9 Units\n\n| Unit | Goal | Stories | Depends on | Tier | HITL/AFK |\n|---|---|---|---|---|---|\n| U1.1 | form | US-1 | — | standard | AFK |\n| U1.2 | session | US-1 | U1.1 | standard | AFK |\n| U1.3 | partner SSO | US-2 | U1.2 | standard | AFK |\n${built === undefined ? '' : `\nBuilt: ${built}\n`}\n## §3.1.10 PRD and slice delta\n\nnone\n`;

// A repository with an origin (owner `acme`, repository `web`) whose default branch is main, and a
// stub gh. A file gh.stall.<subcommand> (view, list) makes that call hang past the timeout, then
// write gh.late. `gh repo view` answers the base repository gh resolves and its default branch (gh.base
// and gh.basedef, else acme/web and main);
// `gh pr list` answers from a file of tab-separated number, head owner, head branch, base, head
// repository name and URL. The origin's URL is a hosted one (hostedUrl), since a filesystem
// remote names no hosted repository.

function fixture() {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'implement-resume-')));
  dirs.push(d);
  const bare = path.join(d, 'acme', 'web.git');
  const r = path.join(d, 'r');
  git(d, 'init', '-q', '--bare', '-b', 'main', bare);
  git(d, 'clone', '-q', bare, r);
  git(r, 'remote', 'set-url', 'origin', hostedUrl(d, 'acme'));
  fs.mkdirSync(path.dirname(path.join(r, DESIGN)), { recursive: true });
  fs.writeFileSync(path.join(r, DESIGN), design());
  git(r, 'add', '-A'); git(r, 'commit', '-qm', 'plan');
  git(r, 'push', '-q', 'origin', 'main');
  git(r, 'remote', 'set-head', 'origin', 'main');
  const bin = path.join(d, 'bin');
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'gh'), `#!/bin/sh\n[ ! -f "${d}/gh.fail" ] || exit 1\n[ ! -f "${d}/gh.stall.$2" ] || { sleep 12; touch "${d}/gh.late"; }\nif [ "$1 $2" = "repo view" ]; then U=$(cat "${d}/gh.base" 2>/dev/null || echo https://example.invalid/acme/web); B=$(cat "${d}/gh.basedef" 2>/dev/null || echo main); printf '%s\\t%s\\n' "$U" "$B"; exit 0; fi\n[ "$1 $2" = "pr list" ] || exit 1\nprintf '%s\\n' "$*" > "${d}/gh.args"\n[ ! -f "${d}/gh.prs" ] || cat "${d}/gh.prs"\n`, { mode: 0o755 });
  return { d, r, env: { ...baseEnv, PATH: `${bin}:${baseEnv.PATH}` } };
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

// Runs §5's push block with the remote, push remote and base branch the resume block printed.
function push(sh, { d, r, env }, s) {
  const args = path.join(d, 'push.args');
  fs.writeFileSync(args, `${s.line('remote')}\n${s.line('push remote')}\n${s.line('base branch')}\n`);
  const script = path.join(d, 'push.sh');
  fs.writeFileSync(script, stepBlock(skill, '2. **Push:**', '3. **Open it yourself.**').replaceAll('<args>', args));
  const res = spawnSync(sh, [script], { cwd: r, env, encoding: 'utf8' });
  return `${res.stdout}${res.stderr}`;
}
const tip = (bare, ref) => spawnSync('git', ['rev-parse', '--verify', '-q', ref], { cwd: bare, env: baseEnv, encoding: 'utf8' }).stdout.trim();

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

  // discussion-doc puts a `*updated YYYY-MM-DD*` line under every `##` heading; the reader still
  // finds §3.n.9's table and its Built: line.
  test(`${sh}: a design doc with date lines under its headings still reads its units and Built: line`, () => {
    const fx = fixture();
    git(fx.r, 'checkout', '-qb', 'feat/S1-login');
    build(fx.r, 'U1.1', 'U1.1');
    const dated = fs.readFileSync(path.join(fx.r, DESIGN), 'utf8').replace(/^(## .*)$/gm, '$1\n*updated 2026-12-07*');
    fs.writeFileSync(path.join(fx.r, DESIGN), dated);
    git(fx.r, 'commit', '-qam', 'docs: date lines');
    const s = state(sh, fx);
    assert.equal(s.line('units'), 'U1.1 U1.2 U1.3', s.out);
    assert.equal(s.line('built'), 'U1.1', s.out);
    assert.equal(s.line('to build'), 'U1.2 U1.3', s.out);
    assert.equal(s.line('next'), 'build U1.2', s.out);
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
      git(fx.r, 'remote', 'add', 'fork', hostedUrl(fx.d, 'alice'));
      git(fx.r, 'checkout', '-q', '--track', '-b', 'feat/S1-login', 'origin/main');
      git(fx.r, 'config', key, 'fork');
      fs.writeFileSync(path.join(fx.d, 'gh.prs'), '42\talice\tfeat/S1-login\tmain\tweb\thttps://example.invalid/acme/web/pull/42\n');
      const s = state(sh, fx);
      assert.doesNotMatch(s.out, /STOP/, s.out);
      assert.equal(s.line('remote'), 'origin', `${key}: ${s.out}`);
      assert.equal(s.line('push remote'), 'fork', `${key}: ${s.out}`);
      assert.equal(s.line('head'), 'alice/web', `${key}: ${s.out}`);
      assert.equal(s.line('open PR'), '#42', `${key}: ${s.out}`);

      // §5 pushes the commits to the fork the PR's head lives in, never to the parent, and keeps
      // the branch tracking the parent's main.
      build(fx.r, 'U1.1', 'U1.1');
      const out = push(sh, fx, s);
      assert.equal(tip(fork, 'refs/heads/feat/S1-login'), git(fx.r, 'rev-parse', 'HEAD'), `${key}: ${out}`);
      assert.equal(tip(path.join(fx.d, 'acme', 'web.git'), 'refs/heads/feat/S1-login'), '', `${key}: the parent received the branch`);
      assert.equal(git(fx.r, 'config', 'branch.feat/S1-login.remote'), 'origin');
      assert.equal(git(fx.r, 'config', 'branch.feat/S1-login.merge'), 'refs/heads/main');
    }
  });

  // With one remote to fetch from and push to, §5 pushes there and sets it as the upstream.
  test(`${sh}: a branch with no push remote of its own pushes to its remote and tracks it`, () => {
    const fx = fixture();
    git(fx.r, 'checkout', '-qb', 'feat/S1-login');
    build(fx.r, 'U1.1', 'U1.1');
    const s = state(sh, fx);
    assert.equal(s.line('push remote'), 'origin', s.out);
    const out = push(sh, fx, s);
    assert.equal(tip(path.join(fx.d, 'acme', 'web.git'), 'refs/heads/feat/S1-login'), git(fx.r, 'rev-parse', 'HEAD'), out);
    assert.equal(git(fx.r, 'rev-parse', '--abbrev-ref', '@{upstream}'), 'origin/feat/S1-login');
  });

  // No remote of its own to track (two remotes, neither origin) but a push default: §5 still pushes
  // there, without -u.
  test(`${sh}: a push default is pushed to even when no remote is the branch's own`, () => {
    const fx = fixture();
    const fork = path.join(fx.d, 'alice', 'web.git');
    git(fx.d, 'clone', '-q', '--bare', path.join(fx.d, 'acme', 'web.git'), fork);
    git(fx.r, 'remote', 'rename', 'origin', 'upstream');
    git(fx.r, 'remote', 'add', 'fork', hostedUrl(fx.d, 'alice'));
    git(fx.r, 'config', 'remote.pushDefault', 'fork');
    git(fx.r, 'checkout', '-qb', 'feat/S1-login');
    build(fx.r, 'U1.1', 'U1.1');
    const s = state(sh, fx);
    assert.equal(s.line('remote'), '', s.out);
    assert.equal(s.line('push remote'), 'fork', s.out);
    const out = push(sh, fx, s);
    assert.equal(tip(fork, 'refs/heads/feat/S1-login'), git(fx.r, 'rev-parse', 'HEAD'), out);
  });

  // The PR would merge into production: §5 stops before pushing, so /pr never opens or updates a
  // PR against it without the user confirming that PR.
  test(`${sh}: a base branch of production stops §5 before anything is pushed`, () => {
    const fx = fixture();
    const bare = path.join(fx.d, 'acme', 'web.git');
    git(fx.r, 'push', '-q', 'origin', 'main:production');
    fs.writeFileSync(path.join(fx.d, 'gh.basedef'), 'production\n');
    git(fx.r, 'checkout', '-qb', 'feat/S1-login');
    build(fx.r, 'U1.1', 'U1.1');
    const s = state(sh, fx);
    assert.equal(s.line('base branch'), 'production', s.out);
    const out = push(sh, fx, s);
    assert.match(out, /^STOP: .*production/m, out);
    assert.equal(tip(bare, 'refs/heads/feat/S1-login'), '', 'it pushed toward a production PR');
  });

  // With no remote of the branch's own, no remote answered before the base fetch, yet the base's
  // remote is a different one: it is fetched, so a never-fetched or moved-on base counts right.
  test(`${sh}: the base remote is fetched even when the branch has no remote of its own`, () => {
    for (const layout of ['unfetched', 'advanced']) {
      const fx = fixture();
      const parent = path.join(fx.d, 'acme', 'web.git');
      git(fx.d, 'clone', '-q', '--bare', parent, path.join(fx.d, 'alice', 'web.git'));
      git(fx.r, 'remote', 'rename', 'origin', 'upstream');
      git(fx.r, 'remote', 'add', 'fork', hostedUrl(fx.d, 'alice'));
      git(fx.r, 'config', 'remote.pushDefault', 'fork');
      git(fx.r, 'checkout', '-qb', 'feat/S1-login');
      build(fx.r, 'U1.1', 'U1.1');
      let unshipped = '1';
      if (layout === 'unfetched') {
        git(fx.r, 'remote', 'set-head', 'upstream', '-d');
        git(fx.r, 'update-ref', '-d', 'refs/remotes/upstream/main');
      } else {
        // The parent merged the unit: the stale upstream/main still says 1, the parent says 0.
        git(fx.r, 'push', '-q', parent, 'HEAD:main');
        git(fx.r, 'update-ref', 'refs/remotes/upstream/main', 'HEAD~1');
        unshipped = '0';
      }
      const s = state(sh, fx);
      assert.doesNotMatch(s.out, /STOP|warning/, `${layout}: ${s.out}`);
      assert.equal(s.line('unshipped'), unshipped, `${layout}: ${s.out}`);
    }
  });

  // One origin that fetches from the parent and pushes to the fork through pushurl: git pushes the
  // branch to the fork, so that is the head, whatever the fetch URL names.
  test(`${sh}: the head is the repository git pushes to, read from the push URL`, () => {
    const fx = fixture();
    git(fx.d, 'clone', '-q', '--bare', path.join(fx.d, 'acme', 'web.git'), path.join(fx.d, 'alice', 'web.git'));
    git(fx.r, 'config', 'remote.origin.pushurl', hostedUrl(fx.d, 'alice'));
    git(fx.r, 'checkout', '-qb', 'feat/S1-login');
    fs.writeFileSync(path.join(fx.d, 'gh.prs'), row(42, 'acme', 'feat/S1-login') + row(43, 'alice', 'feat/S1-login'));
    const s = state(sh, fx);
    assert.equal(s.line('head'), 'alice/web', s.out);
    assert.equal(s.line('open PR'), '#43', s.out);
  });

  // The fork's own default branch is trunk while the parent's is main: the PR merges into the
  // parent's main, so the lookup and the unshipped count both use it, not the fork's trunk.
  test(`${sh}: the base branch is the base repository's default, not the fork's`, () => {
    const fx = fixture();
    const fork = path.join(fx.d, 'alice', 'web.git');
    git(fx.d, 'clone', '-q', '--bare', path.join(fx.d, 'acme', 'web.git'), fork);
    git(fx.r, 'checkout', '-qb', 'trunk');
    fs.writeFileSync(path.join(fx.r, 'fork-only.txt'), 't');
    git(fx.r, 'add', '-A'); git(fx.r, 'commit', '-qm', 'fork only');
    git(fx.r, 'push', '-q', fork, 'trunk');
    git(fork, 'symbolic-ref', 'HEAD', 'refs/heads/trunk');
    git(fx.r, 'checkout', '-q', 'main');
    fs.writeFileSync(path.join(fx.r, 'parent.txt'), 'p');
    git(fx.r, 'add', '-A'); git(fx.r, 'commit', '-qm', 'parent moved on');
    git(fx.r, 'push', '-q', 'origin', 'main');
    git(fx.r, 'remote', 'rename', 'origin', 'upstream');
    git(fx.r, 'remote', 'add', 'origin', hostedUrl(fx.d, 'alice'));
    git(fx.r, 'fetch', '-q', 'origin');
    git(fx.r, 'remote', 'set-head', 'origin', 'trunk');
    git(fx.r, 'remote', 'add', 'a-local', path.join(fx.d, 'alice', 'web.git'));
    git(fx.r, 'checkout', '-qb', 'feat/S1-login', 'main');
    build(fx.r, 'U1.1', 'U1.1');
    git(fx.r, 'push', '-q', '-u', 'origin', 'feat/S1-login');
    fs.writeFileSync(path.join(fx.d, 'gh.prs'), row(42, 'alice', 'feat/S1-login'));
    const s = state(sh, fx);
    assert.doesNotMatch(s.out, /STOP/, s.out);
    assert.equal(s.line('base branch'), 'main', s.out);
    assert.equal(s.line('unshipped'), '1', s.out);
    assert.equal(s.line('open PR'), '#42', s.out);
  });

  // The standard fork layout: origin is the contributor's fork, upstream the parent gh resolves as
  // the base, and the open PR lives in the parent with its head in the fork.
  test(`${sh}: a fork branch finds its open PR in the parent repository`, () => {
    const fx = fixture();
    const fork = path.join(fx.d, 'alice', 'web.git');
    git(fx.d, 'clone', '-q', '--bare', path.join(fx.d, 'acme', 'web.git'), fork);
    git(fx.r, 'remote', 'rename', 'origin', 'upstream');
    git(fx.r, 'config', 'remote.upstream.gh-resolved', 'base');
    git(fx.r, 'remote', 'add', 'origin', hostedUrl(fx.d, 'alice'));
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
  // comes from gh's base, never from the transport. ssh.github.com is GitHub's SSH endpoint on port
  // 443, so it is the github.com host; a user and a port are not part of the host.
  for (const [url, base] of [['git@example.invalid:acme/web.git'], ['ssh://git@ssh.github.com:443/acme/web.git', 'github.com'], ['git://example.invalid/acme/web.git'], ['HTTPS://EXAMPLE.INVALID/acme/web'], ['https://example.invalid/acme/web/'], ['https://u@example.invalid:8443/acme/web'], ['https://x-access-token:secret@example.invalid/acme/web.git'], ['ssh://git:pw@example.invalid:2222/acme/web.git']]) {
    test(`${sh}: the head is read from ${url}`, () => {
      const fx = fixture();
      git(fx.r, 'checkout', '-qb', 'feat/S1-login');
      git(fx.r, 'remote', 'set-url', 'origin', url);
      if (base) fs.writeFileSync(path.join(fx.d, 'gh.base'), `https://${base}/acme/web\n`);
      fs.writeFileSync(path.join(fx.d, 'gh.prs'), row(7, 'acme', 'feat/S1-login'));
      const s = state(sh, fx);
      assert.equal(s.line('head'), 'acme/web', s.out);
      assert.equal(s.line('base'), `${base || 'example.invalid'}/acme/web`, s.out);
      assert.equal(s.line('open PR'), '#7', s.out);
    });
  }

  test(`${sh}: a filesystem remote names no hosted repository, so the open PR is unknown`, () => {
    for (const form of ['absolute', 'relative', 'file://']) {
      const fx = fixture();
      const bare = path.join(fx.d, 'acme', 'web.git');
      const url = { absolute: bare, relative: '../acme/web.git', 'file://': `file://${bare}` }[form];
      git(fx.r, 'checkout', '-qb', 'feat/S1-login');
      git(fx.r, 'remote', 'set-url', 'origin', url);
      fs.writeFileSync(path.join(fx.d, 'gh.prs'), row(7, 'acme', 'feat/S1-login'));
      const s = state(sh, fx);
      assert.equal(s.line('head'), 'unknown', `${form}: ${s.out}`);
      assert.equal(s.line('open PR'), 'unknown', `${form}: ${s.out}`);
      assert.ok(!fs.existsSync(path.join(fx.d, 'gh.args')), `${form}: it asked gh about a guessed repository`);
    }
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

  // No scratch file means no remote answer to read: it stops, and never cleans up a file it
  // didn't make.
  test(`${sh}: a scratch file it can't make stops it, with nothing removed`, () => {
    const fx = fixture();
    git(fx.r, 'checkout', '-qb', 'feat/S1-login');
    const bin = path.join(fx.d, 'nomktemp');
    fs.mkdirSync(bin);
    fs.writeFileSync(path.join(bin, 'mktemp'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
    const s = state(sh, { ...fx, env: { ...fx.env, PATH: `${bin}:${fx.env.PATH}` } });
    assert.match(s.out, /^STOP: cannot make a scratch file$/m, s.out);
    assert.doesNotMatch(s.out, /^remote:|rm: /m, s.out);
  });

  // The same misbehaving transports git-commit is held to: a remote that never answers is given up
  // on whole, once, at the timeout, and counted against the cached default; no askpass ever runs.
  test(`${sh}: a remote that never answers is given up on once, transport and all`, { timeout: 30000 }, () => {
    const fx = fixture();
    git(fx.r, 'checkout', '-qb', 'feat/S1-login');
    const started = Date.now();
    const s = state(sh, { ...fx, env: { ...fx.env, PATH: stallingSsh(fx.d, fx.env.PATH) } });
    assert.doesNotMatch(s.out, /STOP|Terminated/, s.out);
    assert.equal(s.line('unshipped'), '0', s.out);
    assert.ok(Date.now() - started < 15000, `it waited ${Date.now() - started}ms`);
    waitUntil(Date.now(), 3000);
    assert.ok(!fs.existsSync(lateMarker(fx.d)), 'the stalled ssh outlived the timeout');
  });

  test(`${sh}: with no way to start a process group, the listed transport still ends at the timeout`, { timeout: 30000, skip: !psWorks && 'ps is denied here' }, () => {
    const fx = fixture();
    git(fx.r, 'checkout', '-qb', 'feat/S1-login');
    const started = Date.now();
    const s = state(sh, { ...fx, env: { ...fx.env, PATH: stallingSsh(fx.d, withoutProcessGroups(fx.d, fx.env.PATH), { denyPs: false }) } });
    assert.doesNotMatch(s.out, /STOP|Terminated/, s.out);
    assert.equal(s.line('unshipped'), '0', s.out);
    assert.ok(Date.now() - started < 15000, `it waited ${Date.now() - started}ms`);
    waitUntil(Date.now(), 3000);
    assert.ok(!fs.existsSync(lateMarker(fx.d)), 'the stalled ssh outlived the timeout');
  });

  test(`${sh}: calls made through setsid still read the remote's answer and fetch`, () => {
    const fx = fixture();
    git(fx.r, 'checkout', '-qb', 'feat/S1-login');
    const setsid = recordingSetsid(fx.d, fx.env.PATH);
    const s = state(sh, { ...fx, env: { ...fx.env, PATH: setsid.PATH } });
    assert.ok(setsid.ran(), 'setsid was not used');
    assert.doesNotMatch(s.out, /STOP|warning/, s.out);
    assert.equal(s.line('next'), 'build U1.1', s.out);
  });

  test(`${sh}: batch mode wins over the user's own BatchMode=no, and a wrapper command isn't run`, () => {
    let fx = fixture();
    git(fx.r, 'checkout', '-qb', 'feat/S1-login');
    const rec = recordingSsh(fx.d);
    git(fx.r, 'config', 'core.sshCommand', `${rec.ssh} -o BatchMode=no -o User=keep`);
    let s = state(sh, fx);
    assert.equal(s.line('next'), 'build U1.1', s.out);
    assert.ok(rec.argv(), 'the remote was not asked');
    assert.ok(rec.argv().includes('User=keep'), rec.argv().join(' '));
    assert.equal(batchMode(rec.argv()), 'yes', rec.argv().join(' '));

    fx = fixture();
    git(fx.r, 'checkout', '-qb', 'feat/S1-login');
    const wrap = path.join(fx.d, 'wrap');
    fs.writeFileSync(wrap, `#!/bin/sh\ntouch "${fx.d}/wrap.ran"\nexit 255\n`, { mode: 0o755 });
    s = state(sh, { ...fx, env: { ...fx.env, GIT_SSH_COMMAND: wrap } });
    assert.equal(s.line('next'), 'build U1.1', s.out);
    assert.ok(!fs.existsSync(path.join(fx.d, 'wrap.ran')), 'the wrapper ran without batch mode');
  });

  test(`${sh}: the remote is asked without running askpass, and a quiet credential helper still answers`, () => {
    for (const helper of ['', quietHelper]) {
      for (const url of ['cred::x', 'git@example.invalid:acme/web.git']) {
        const fx = fixture();
        git(fx.r, 'checkout', '-qb', 'feat/S1-login');
        git(fx.r, 'remote', 'set-url', 'origin', url);
        if (helper) git(fx.r, 'config', 'credential.helper', helper);
        const cred = credentialRemote(fx.d, fx.env.PATH);
        const s = state(sh, { ...fx, env: { ...fx.env, ...cred.env } });
        assert.equal(s.line('next'), 'build U1.1', s.out);
        assert.ok(!cred.asked(), `${url}: askpass ran`);
        if (helper && url === 'cred::x') assert.match(cred.answer(), /^password=from-helper$/m);
      }
    }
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
    // Without gh the remote's own answer decides: counted against trunk, the cached main would say 1.
    fs.writeFileSync(path.join(fx.d, 'gh.fail'), '');
    let s = state(sh, fx);
    assert.equal(s.line('unshipped'), '0', s.out);
    // gh, which reports the same repository's default, agrees, and the PR is looked up into it.
    fs.rmSync(path.join(fx.d, 'gh.fail'));
    fs.writeFileSync(path.join(fx.d, 'gh.basedef'), 'trunk\n');
    s = state(sh, fx);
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
    git(c, 'remote', 'set-url', 'upstream', hostedUrl(fx.d, 'acme'));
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
    assert.match(push, /values of the block's `remote:`, `push remote:` and `base branch:` lines/, push);
    assert.match(push, /line 1 empty when `remote:` is empty/, push);
  });

  // The same owner/name on two hosts: a public host and an enterprise one. Only the remote on the
  // base's host holds the base branch, so unshipped counts against it, even when the other is the
  // branch's own remote and is asked first.
  test(`${sh}: the base remote is matched by host as well as owner and name`, () => {
    const fx = fixture();
    const ghe = path.join(fx.d, 'ghe', 'acme', 'web.git');
    git(fx.d, 'clone', '-q', '--bare', path.join(fx.d, 'acme', 'web.git'), ghe);
    git(fx.r, 'remote', 'rename', 'origin', 'upstream');
    git(fx.r, 'remote', 'add', 'origin', `git@ghe.invalid:${fx.d}/ghe/acme/web.git`);
    git(fx.r, 'checkout', '-qb', 'feat/S1-login');
    build(fx.r, 'U1.1', 'U1.1');
    // The enterprise copy already has the unit on its main; the base (example.invalid) doesn't.
    git(fx.r, 'push', '-q', 'origin', 'HEAD:main');
    git(fx.r, 'fetch', '-q', 'origin');
    git(fx.r, 'config', 'branch.feat/S1-login.remote', 'origin');
    const s = state(sh, fx);
    assert.doesNotMatch(s.out, /STOP/, s.out);
    assert.equal(s.line('base'), 'example.invalid/acme/web', s.out);
    assert.equal(s.line('unshipped'), '1', s.out);
  });

  // The push remote is on another host than the base: its PRs can't be the base's, so the head and
  // the open PR are unknown, and gh is never asked about a guessed repository.
  test(`${sh}: a head on another host than the base is unknown`, () => {
    const fx = fixture();
    git(fx.r, 'checkout', '-qb', 'feat/S1-login');
    git(fx.r, 'config', 'remote.origin.pushurl', 'https://ghe.invalid/acme/web.git');
    fs.writeFileSync(path.join(fx.d, 'gh.prs'), row(7, 'acme', 'feat/S1-login'));
    const s = state(sh, fx);
    assert.equal(s.line('head'), 'unknown', s.out);
    assert.equal(s.line('open PR'), 'unknown', s.out);
    assert.ok(!fs.existsSync(path.join(fx.d, 'gh.args')), 'it asked gh about a PR on another host');
  });

  // An SSH alias (a Host entry in the ssh config) is resolved with ssh -G: one that names the base's
  // host matches it, one ssh can't read leaves the head unknown.
  test(`${sh}: an SSH alias is resolved to its host, and one that can't be is unknown`, () => {
    for (const [alias, to, head, pr] of [['work', 'example.invalid', 'acme/web', '#7'], ['broken', '-', 'unknown', 'unknown'], ['elsewhere', 'ghe.invalid', 'unknown', 'unknown']]) {
      const fx = fixture();
      const aliases = path.join(fx.d, 'ssh.aliases');
      fs.writeFileSync(aliases, `${alias} ${to}\n`);
      git(fx.r, 'checkout', '-qb', 'feat/S1-login');
      git(fx.r, 'remote', 'set-url', 'origin', `git@${alias}:${fx.d}/acme/web.git`);
      fs.writeFileSync(path.join(fx.d, 'gh.prs'), row(7, 'acme', 'feat/S1-login'));
      const s = state(sh, { ...fx, env: { ...fx.env, SSH_ALIASES: aliases } });
      assert.equal(s.line('head'), head, `${alias}: ${s.out}`);
      assert.equal(s.line('open PR'), pr, `${alias}: ${s.out}`);
      if (pr === 'unknown') assert.ok(!fs.existsSync(path.join(fx.d, 'gh.args')), `${alias}: it asked gh`);
    }
  });

  // An alias for the base's host also makes that remote the base's: it is fetched for unshipped.
  test(`${sh}: a base remote reached through an SSH alias is still the base's`, () => {
    const fx = fixture();
    const aliases = path.join(fx.d, 'ssh.aliases');
    fs.writeFileSync(aliases, 'work example.invalid\n');
    git(fx.d, 'clone', '-q', '--bare', path.join(fx.d, 'acme', 'web.git'), path.join(fx.d, 'alice', 'web.git'));
    git(fx.r, 'remote', 'rename', 'origin', 'upstream');
    git(fx.r, 'remote', 'set-url', 'upstream', `git@work:${fx.d}/acme/web.git`);
    git(fx.r, 'remote', 'add', 'origin', hostedUrl(fx.d, 'alice'));
    git(fx.r, 'checkout', '-qb', 'feat/S1-login');
    build(fx.r, 'U1.1', 'U1.1');
    // The parent merged the unit; the fork's main and the stale upstream/main haven't.
    git(fx.r, 'push', '-q', path.join(fx.d, 'acme', 'web.git'), 'HEAD:main');
    git(fx.r, 'config', 'branch.feat/S1-login.remote', 'origin');
    const s = state(sh, { ...fx, env: { ...fx.env, SSH_ALIASES: aliases } });
    assert.doesNotMatch(s.out, /STOP|warning/, s.out);
    assert.equal(s.line('unshipped'), '0', s.out);
  });

  // `.` as the push destination means "this repository": git would push nowhere hosted. It is kept,
  // never replaced by the fetch remote, and §5 stops before pushing to ask for a hosted one.
  test(`${sh}: a push destination of . is kept, and §5 stops instead of pushing to origin`, () => {
    for (const cfg of [{ 'branch.feat/S1-login.pushRemote': '.' }, { 'remote.pushDefault': '.' }, { 'branch.feat/S1-login.pushRemote': '.', 'remote.pushDefault': 'origin' }, { 'branch.feat/S1-login.remote': '.' }]) {
      const fx = fixture();
      const bare = path.join(fx.d, 'acme', 'web.git');
      git(fx.r, 'checkout', '-qb', 'feat/S1-login');
      for (const [k, v] of Object.entries(cfg)) git(fx.r, 'config', k, v);
      build(fx.r, 'U1.1', 'U1.1');
      fs.writeFileSync(path.join(fx.d, 'gh.prs'), row(7, 'acme', 'feat/S1-login'));
      const s = state(sh, fx);
      const label = JSON.stringify(cfg);
      assert.equal(s.line('remote'), 'origin', `${label}: ${s.out}`);
      assert.equal(s.line('push remote'), '.', `${label}: ${s.out}`);
      assert.equal(s.line('head'), 'unknown', `${label}: ${s.out}`);
      assert.equal(s.line('open PR'), 'unknown', `${label}: ${s.out}`);
      const out = push(sh, fx, s);
      assert.match(out, /^STOP: .*this repository/m, `${label}: ${out}`);
      assert.equal(tip(bare, 'refs/heads/feat/S1-login'), '', `${label}: it pushed to origin`);
    }
  });

  // git pushes to every push URL a remote has; the head is read from the first. §5 won't push
  // through a remote with several, since the others may be anywhere.
  test(`${sh}: §5 stops when the push remote has several push URLs`, () => {
    const fx = fixture();
    const bare = path.join(fx.d, 'acme', 'web.git');
    git(fx.r, 'checkout', '-qb', 'feat/S1-login');
    const url = git(fx.r, 'remote', 'get-url', 'origin');
    git(fx.r, 'config', '--add', 'remote.origin.pushurl', url);
    git(fx.r, 'config', '--add', 'remote.origin.pushurl', path.join(fx.d, 'elsewhere.git'));
    build(fx.r, 'U1.1', 'U1.1');
    const s = state(sh, fx);
    const out = push(sh, fx, s);
    assert.match(out, /^STOP: .*several push URLs/m, out);
    assert.equal(tip(bare, 'refs/heads/feat/S1-login'), '', 'it pushed');
  });

  // A stalled GitHub API is given up on like a stalled remote: the open PR is unknown and the rest
  // of the state still prints, whichever gh call hangs.
  for (const call of ['view', 'list']) {
    test(`${sh}: a gh ${call === 'view' ? 'repo view' : 'pr list'} that never answers leaves the open PR unknown`, { timeout: 30000 }, () => {
      const fx = fixture();
      git(fx.r, 'checkout', '-qb', 'feat/S1-login');
      fs.writeFileSync(path.join(fx.d, 'gh.prs'), row(7, 'acme', 'feat/S1-login'));
      fs.writeFileSync(path.join(fx.d, `gh.stall.${call}`), '');
      const started = Date.now();
      const s = state(sh, fx);
      assert.doesNotMatch(s.out, /STOP|Terminated/, s.out);
      assert.equal(s.line('open PR'), 'unknown', s.out);
      assert.equal(s.line('next'), 'build U1.1', s.out);
      assert.ok(Date.now() - started < 15000, `it waited ${Date.now() - started}ms`);
      waitUntil(Date.now(), 3000);
      assert.ok(!fs.existsSync(path.join(fx.d, 'gh.late')), 'the stalled gh outlived the timeout');
    });
  }

  // The ssh gate is for git's transport only: a wrapper ssh command stops the remote calls, never gh.
  // An SSH push URL can't be resolved through a wrapper, so its head is unknown and no PR is looked
  // up; an https push URL still is, and its PR is found.
  test(`${sh}: a wrapper ssh command doesn't stop the gh lookups`, () => {
    let fx = fixture();
    git(fx.r, 'checkout', '-qb', 'feat/S1-login');
    let wrap = path.join(fx.d, 'wrap');
    fs.writeFileSync(wrap, `#!/bin/sh\ntouch "${fx.d}/wrap.ran"\nexit 255\n`, { mode: 0o755 });
    git(fx.r, 'config', 'remote.origin.pushurl', 'https://example.invalid/acme/web.git');
    fs.writeFileSync(path.join(fx.d, 'gh.prs'), row(7, 'acme', 'feat/S1-login'));
    let s = state(sh, { ...fx, env: { ...fx.env, GIT_SSH_COMMAND: wrap } });
    assert.equal(s.line('open PR'), '#7', s.out);
    assert.ok(!fs.existsSync(path.join(fx.d, 'wrap.ran')), 'the wrapper ran without batch mode');

    fx = fixture();
    git(fx.r, 'checkout', '-qb', 'feat/S1-login');
    wrap = path.join(fx.d, 'wrap');
    fs.writeFileSync(wrap, `#!/bin/sh\ntouch "${fx.d}/wrap.ran"\nexit 255\n`, { mode: 0o755 });
    git(fx.r, 'config', 'remote.origin.pushurl', 'git@example.invalid:acme/web.git');
    fs.writeFileSync(path.join(fx.d, 'gh.prs'), row(7, 'acme', 'feat/S1-login'));
    s = state(sh, { ...fx, env: { ...fx.env, GIT_SSH_COMMAND: wrap } });
    assert.equal(s.line('base'), 'example.invalid/acme/web', s.out);
    assert.equal(s.line('head'), 'unknown', s.out);
    assert.equal(s.line('open PR'), 'unknown', s.out);
    assert.ok(!fs.existsSync(path.join(fx.d, 'wrap.ran')), 'the wrapper ran without batch mode');
  });

  // ssh's Match rules can depend on the user, so the alias is resolved with the URL's user, as git
  // connects; a host or user that starts with a dash would read as an option and never reaches ssh.
  test(`${sh}: ssh -G gets the URL's user, and never a destination that starts with a dash`, () => {
    let fx = fixture();
    const aliases = path.join(fx.d, 'ssh.aliases');
    const log = path.join(fx.d, 'ssh-g.log');
    fs.writeFileSync(aliases, 'work example.invalid\n');
    git(fx.r, 'checkout', '-qb', 'feat/S1-login');
    git(fx.r, 'remote', 'set-url', 'origin', `git@work:${fx.d}/acme/web.git`);
    let s = state(sh, { ...fx, env: { ...fx.env, SSH_ALIASES: aliases, SSH_G_LOG: log } });
    assert.equal(s.line('head'), 'acme/web', s.out);
    assert.match(fs.readFileSync(log, 'utf8'), /^git@work$/m);

    // A password and a port are not part of what ssh is asked about.
    fx = fixture();
    fs.writeFileSync(path.join(fx.d, 'ssh.aliases'), 'work example.invalid\n');
    git(fx.r, 'checkout', '-qb', 'feat/S1-login');
    git(fx.r, 'config', 'remote.origin.pushurl', 'ssh://git:pw@work:2222/acme/web.git');
    const log2 = path.join(fx.d, 'ssh-g.log');
    s = state(sh, { ...fx, env: { ...fx.env, SSH_ALIASES: path.join(fx.d, 'ssh.aliases'), SSH_G_LOG: log2 } });
    assert.equal(s.line('head'), 'acme/web', s.out);
    assert.match(fs.readFileSync(log2, 'utf8'), /^git@work$/m);
    assert.doesNotMatch(fs.readFileSync(log2, 'utf8'), /pw|2222/);

    for (const url of ['git@-oProxyCommand=x:acme/web.git', '-oProxyCommand=x@host:acme/web.git', 'ssh://-oProxyCommand=x/acme/web.git']) {
      fx = fixture();
      git(fx.r, 'checkout', '-qb', 'feat/S1-login');
      git(fx.r, 'config', 'remote.origin.pushurl', url);
      fs.writeFileSync(path.join(fx.d, 'gh.prs'), row(7, 'acme', 'feat/S1-login'));
      const glog = path.join(fx.d, 'ssh-g.log');
      s = state(sh, { ...fx, env: { ...fx.env, SSH_G_LOG: glog } });
      assert.equal(s.line('head'), 'unknown', `${url}: ${s.out}`);
      assert.ok(!fs.existsSync(glog) || !/ProxyCommand/.test(fs.readFileSync(glog, 'utf8')), `${url}: it reached ssh -G`);
    }
  });

  // An SSH host is whatever ssh's configuration makes of it, even when it reads like the base's
  // host: an alias can send `example.invalid` somewhere else. An https host is taken as written.
  test(`${sh}: an SSH host is always resolved through ssh, an https host never is`, () => {
    let fx = fixture();
    const aliases = path.join(fx.d, 'ssh.aliases');
    fs.writeFileSync(aliases, 'example.invalid elsewhere.invalid\n');
    git(fx.r, 'checkout', '-qb', 'feat/S1-login');
    git(fx.r, 'config', 'remote.origin.pushurl', 'git@example.invalid:acme/web.git');
    let s = state(sh, { ...fx, env: { ...fx.env, SSH_ALIASES: aliases } });
    assert.equal(s.line('head'), 'unknown', s.out);

    // The same alias is in place, and the https host still matches: ssh wasn't asked about it.
    fx = fixture();
    git(fx.r, 'checkout', '-qb', 'feat/S1-login');
    git(fx.r, 'config', 'remote.origin.pushurl', 'https://example.invalid/acme/web.git');
    s = state(sh, { ...fx, env: { ...fx.env, SSH_ALIASES: aliases } });
    assert.equal(s.line('head'), 'acme/web', s.out);
  });

  // gh's base URL can carry a port (an enterprise host): its host is compared without it.
  test(`${sh}: a base with a port matches a head on the same host`, () => {
    const fx = fixture();
    git(fx.r, 'checkout', '-qb', 'feat/S1-login');
    fs.writeFileSync(path.join(fx.d, 'gh.base'), 'https://ghe.invalid:8443/acme/web\n');
    git(fx.r, 'config', 'remote.origin.pushurl', 'https://u@ghe.invalid:8443/acme/web.git');
    fs.writeFileSync(path.join(fx.d, 'gh.prs'), row(7, 'acme', 'feat/S1-login'));
    const s = state(sh, fx);
    assert.equal(s.line('head'), 'acme/web', s.out);
    assert.equal(s.line('open PR'), '#7', s.out);
  });

  // The head is unknown (the branch pushes to `.`), but the base still comes from gh: unshipped
  // counts against the base's main, which has the unit, not the fork's, which doesn't.
  test(`${sh}: the base is resolved even when the head is unknown`, () => {
    const fx = fixture();
    const parent = path.join(fx.d, 'acme', 'web.git');
    git(fx.d, 'clone', '-q', '--bare', parent, path.join(fx.d, 'alice', 'web.git'));
    git(fx.r, 'remote', 'rename', 'origin', 'upstream');
    git(fx.r, 'remote', 'add', 'origin', hostedUrl(fx.d, 'alice'));
    git(fx.r, 'checkout', '-qb', 'feat/S1-login');
    build(fx.r, 'U1.1', 'U1.1');
    git(fx.r, 'push', '-q', parent, 'HEAD:main');
    git(fx.r, 'fetch', '-q', 'origin');
    git(fx.r, 'config', 'branch.feat/S1-login.remote', 'origin');
    git(fx.r, 'config', 'branch.feat/S1-login.pushRemote', '.');
    const s = state(sh, fx);
    assert.equal(s.line('head'), 'unknown', s.out);
    assert.equal(s.line('base'), 'example.invalid/acme/web', s.out);
    assert.equal(s.line('unshipped'), '0', s.out);
    assert.equal(s.line('open PR'), 'unknown', s.out);
    assert.ok(!fs.existsSync(path.join(fx.d, 'gh.args')), 'it looked up a PR for an unknown head');
  });

  test(`${sh}: AFK reads whether the PR is cross-repository from the PR's own URL`, () => {
    const afk = skill.slice(skill.indexOf('**AFK.** Read'));
    assert.match(afk, /^\*\*AFK\.\*\* Read `gh pr view <PR URL> --json isCrossRepository/);
  });
}
