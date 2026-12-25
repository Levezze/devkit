// afk-merge's P1 script (scripts/resolve-pr.sh): which PR the run works on. /implement hands it the PR's URL; a bare
// /afk-merge looks the PR up by branch. Either way the run settles on one URL and one number, and
// stops when the number gh resolves in this checkout is a different PR, since /pr-review and
// /merge-pr take a number.
// Run: node --test test/afk-merge-pr-url.test.mjs
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { HOSTILE, gitIn } from './helpers/pr-fixture.mjs';
import { isolatedGitEnv } from './helpers/git-env.mjs';
import { sshBin } from './helpers/remote-fixture.mjs';
import { copyScripts } from './helpers/afk-merge.mjs';
import { shells } from './helpers/scripts.mjs';

const skill = fs.readFileSync(new URL('../skills/afk-merge/SKILL.md', import.meta.url), 'utf8');
const implement = fs.readFileSync(new URL('../skills/implement/SKILL.md', import.meta.url), 'utf8');
const resumeDoc = fs.readFileSync(new URL('../skills/afk-merge/RESUME.md', import.meta.url), 'utf8');
const dirs = [];
const isolated = isolatedGitEnv('afk-p1-home-');
after(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); isolated.cleanup(); });

const baseEnv = isolated.env;
const git = gitIn(baseEnv);
const URL7 = 'https://example.invalid/acme/web/pull/7';

// A checkout on `branch` and a stub gh. `gh pr view <ref>` answers from prs.json, keyed by URL,
// with a number resolved through gh's default repository (gh.default, else acme/web);
// `gh pr list --head` prints the urls in gh.list. Every call is logged to gh.log. The checkout's
// origin is acme/web, and a PR's head repository is acme/web unless it says otherwise. `ssh -G` is
// answered by the stub ssh implement's tests use ($SSH_ALIASES maps an alias to its hostname), so no
// test reads the developer's own ssh configuration.
function fixture(branch = 'feat/x') {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'afk-p1-')));
  dirs.push(d);
  const r = path.join(d, 'r');
  git(d, 'init', '-q', '-b', 'main', r);
  git(r, 'commit', '-q', '--allow-empty', '-m', 'a');
  git(r, 'checkout', '-qb', branch);
  git(r, 'remote', 'add', 'origin', 'https://example.invalid/acme/web.git');
  const head = git(r, 'rev-parse', 'HEAD');
  const bin = path.join(d, 'bin');
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'gh'), `#!/bin/sh
printf '%s\\n' "$*" >> "${d}/gh.log"
if [ "$1 $2" = "pr list" ]; then [ -f "${d}/gh.list" ] && cat "${d}/gh.list"; exit 0; fi
[ "$1 $2" = "pr view" ] || exit 1
exec node -e '
const fs = require("fs"); const [ref, d] = process.argv.slice(1);
const prs = JSON.parse(fs.readFileSync(d + "/prs.json", "utf8"));
const def = fs.existsSync(d + "/gh.default") ? fs.readFileSync(d + "/gh.default", "utf8").trim() : "https://example.invalid/acme/web";
const pr = prs[/^[0-9]+$/.test(ref) ? def + "/pull/" + ref : ref];
if (!pr) process.exit(1);
const q = process.argv[process.argv.indexOf("-q") + 1];
if (q === ".url") console.log(pr.url);
else console.log([pr.number, pr.url, pr.state, pr.headRefName, pr.baseRefName, pr.headRefOid, pr.headOwner ?? "acme", pr.headRepo ?? "web"].join("\\t"));
' "$3" "${d}" "$@"
`, { mode: 0o755 });
  const pr = (url, extra = {}) => ({ number: Number(url.split('/').pop()), url, state: 'OPEN', headRefName: branch, baseRefName: 'main', headRefOid: head, ...extra });
  const setPrs = (...list) => fs.writeFileSync(path.join(d, 'prs.json'), JSON.stringify(Object.fromEntries(list.map((p) => [p.url, p]))));
  return { d, r, head, pr, setPrs, env: { ...baseEnv, PATH: `${bin}:${sshBin}:${baseEnv.PATH}` }, log: () => (fs.existsSync(path.join(d, 'gh.log')) ? fs.readFileSync(path.join(d, 'gh.log'), 'utf8') : '') };
}

// Run-state files go to <d>/state instead of /tmp. `cur` is the run-state file this run is
// already updating, if any.
function p1(sh, fx, url = '', cur = '') {
  const args = path.join(fx.d, 'args');
  fs.writeFileSync(args, `${url}\n`);
  const stateArgs = path.join(fx.d, 'state.args');
  fs.writeFileSync(stateArgs, `${cur}\n`);
  fs.mkdirSync(path.join(fx.d, 'state'), { recursive: true });
  const script = path.join(copyScripts(path.join(fx.d, 'scripts'), path.join(fx.d, 'state')), 'resolve-pr.sh');
  const res = spawnSync(sh, [script, args, stateArgs], { cwd: fx.r, env: fx.env, encoding: 'utf8' });
  const out = `${res.stdout}${res.stderr}`;
  return { out, line: (k) => (out.match(new RegExp(`^${k}: (.*)$`, 'm')) || [])[1] };
}

for (const sh of shells) {
  test(`${sh}: a PR URL handed in is the run's PR, and never looked up by branch`, () => {
    const fx = fixture();
    fx.setPrs(fx.pr(URL7));
    const s = p1(sh, fx, URL7);
    assert.doesNotMatch(s.out, /STOP/, s.out);
    assert.equal(s.line('pr'), '7', s.out);
    assert.equal(s.line('pr url'), URL7, s.out);
    assert.equal(s.line('base branch'), 'main', s.out);
    assert.equal(s.line('state file'), `${fx.d}/state/afk-merge-example.invalid~acme~web-PR7.md`, s.out);
    assert.doesNotMatch(fx.log(), /pr list/, fx.log());
  });

  test(`${sh}: a URL ending in a carriage return is still the URL`, () => {
    const fx = fixture();
    fx.setPrs(fx.pr(URL7));
    const s = p1(sh, fx, `${URL7}\r`);
    assert.equal(s.line('pr url'), URL7, s.out);
  });

  // The run pushes fixes to this branch, so the PR it was handed must be where they land: its head
  // repository on its host, and its head branch. Anything it can't establish stops it.
  test(`${sh}: with a URL, this branch must push to the PR's head`, () => {
    const stops = (setup, why) => {
      const fx = fixture();
      setup(fx);
      fx.setPrs(fx.pr(URL7));
      const s = p1(sh, fx, URL7);
      assert.match(s.out, /^STOP: /m, `${why}: ${s.out}`);
      assert.equal(s.line('pr'), undefined, `${why}: ${s.out}`);
    };
    stops((fx) => git(fx.r, 'remote', 'set-url', 'origin', 'https://example.invalid/mallory/web.git'), 'another fork');
    stops((fx) => git(fx.r, 'remote', 'set-url', 'origin', 'https://other.invalid/acme/web.git'), 'another host');
    stops((fx) => git(fx.r, 'config', 'branch.feat/x.pushRemote', '.'), 'pushes to .');
    stops((fx) => git(fx.r, 'remote', 'set-url', 'origin', '/srv/acme/web.git'), 'a local path');
    stops((fx) => git(fx.r, 'remote', 'remove', 'origin'), 'no remote');
    stops((fx) => git(fx.r, 'config', 'remote.origin.push', 'refs/heads/*:refs/heads/fixes/*'), 'a push refspec');
    stops((fx) => git(fx.r, 'config', 'push.default', 'matching'), 'push.default=matching');
    stops((fx) => git(fx.r, 'config', 'remote.origin.mirror', 'true'), 'a mirror remote');
    stops((fx) => { git(fx.r, 'config', '--add', 'remote.origin.pushurl', 'https://example.invalid/acme/web.git'); git(fx.r, 'config', '--add', 'remote.origin.pushurl', 'https://example.invalid/mallory/web.git'); }, 'a second push URL elsewhere');
    stops((fx) => { git(fx.r, 'config', 'push.default', 'upstream'); git(fx.r, 'config', 'branch.feat/x.remote', 'origin'); git(fx.r, 'config', 'branch.feat/x.merge', 'refs/heads/main'); }, 'pushes to main');

    // Two push URLs, both the PR's head repository: git pushes to both, and both are right.
    let fx = fixture();
    git(fx.r, 'config', '--add', 'remote.origin.pushurl', 'https://example.invalid/acme/web.git');
    git(fx.r, 'config', '--add', 'remote.origin.pushurl', 'git@example.invalid:acme/web.git');
    fx.setPrs(fx.pr(URL7));
    assert.equal(p1(sh, fx, URL7).line('pr'), '7');

    // The one remote is the push remote, whatever its name; ssh.github.com is github.com.
    fx = fixture();
    git(fx.r, 'remote', 'rename', 'origin', 'fork');
    fx.setPrs(fx.pr(URL7));
    assert.equal(p1(sh, fx, URL7).line('pr'), '7');
    fx = fixture();
    const gh7 = 'https://github.com/acme/web/pull/7';
    git(fx.r, 'remote', 'set-url', 'origin', 'ssh://git@ssh.github.com:443/Acme/web.git');
    fs.writeFileSync(path.join(fx.d, 'gh.default'), 'https://github.com/acme/web\n');
    fx.setPrs(fx.pr(gh7));
    assert.equal(p1(sh, fx, gh7).line('pr'), '7');
  });

  // The run-state file is named for the PR's host, owner and repository as well as its number, so
  // alice/web#7 and bob/web#7 don't share one, and an active run for another PR is never taken over.
  test(`${sh}: the state file is named for the whole PR, and another PR's active one stops it`, () => {
    const names = ['alice', 'bob'].map((o) => {
      const fx = fixture();
      const u = `https://example.invalid/${o}/web/pull/7`;
      git(fx.r, 'remote', 'set-url', 'origin', `https://example.invalid/${o}/web.git`);
      fs.writeFileSync(path.join(fx.d, 'gh.default'), `https://example.invalid/${o}/web\n`);
      fx.setPrs(fx.pr(u, { headOwner: o }));
      return path.basename(p1(sh, fx, u).line('state file') || '');
    });
    assert.deepEqual(names, ['afk-merge-example.invalid~alice~web-PR7.md', 'afk-merge-example.invalid~bob~web-PR7.md']);

    const fx = fixture();
    fx.setPrs(fx.pr(URL7));
    const file = path.join(fx.d, 'state', 'afk-merge-example.invalid~acme~web-PR7.md');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, 'status: ACTIVE\npr: 7\npr-url: https://example.invalid/acme/web/pull/8\n');
    assert.match(p1(sh, fx, URL7).out, /^STOP: .*active run/m);
    // An active file for this very PR is still another run's, unless it is the one this run updates.
    fs.writeFileSync(file, `status: ACTIVE\r\npr: 7\r\npr-url: ${URL7}\r\n`);
    assert.match(p1(sh, fx, URL7).out, /^STOP: .*active run/m);
    assert.match(p1(sh, fx, URL7, path.join(fx.d, 'state', 'afk-merge-web-pending.AbC123')).out, /^STOP: .*active run/m);
    assert.equal(p1(sh, fx, URL7, file).line('pr'), '7');
    // The path is data, never run.
    assert.match(p1(sh, fx, URL7, `${file}$(touch ${fx.d}/PWNED)`).out, /^STOP: .*active run/m);
    assert.ok(!fs.existsSync(path.join(fx.d, 'PWNED')), 'the state path ran as shell');
    fs.writeFileSync(file, 'status: DONE\npr: 7\npr-url: https://example.invalid/acme/web/pull/8\n');
    assert.equal(p1(sh, fx, URL7).line('pr'), '7');

    // The host, owner and repository are compared without case: one PR, one file.
    const upper = fixture();
    const U7 = 'https://EXAMPLE.invalid/Acme/Web/pull/7';
    fs.writeFileSync(path.join(upper.d, 'gh.default'), 'https://EXAMPLE.invalid/Acme/Web\n');
    upper.setPrs(upper.pr(U7));
    assert.equal(path.basename(p1(sh, upper, U7).line('state file') || ''), 'afk-merge-example.invalid~acme~web-PR7.md');
  });

  // An SSH push URL is whatever ssh's configuration makes of its host, as /implement reads it: an
  // alias for the PR's host is the PR's host, and one that goes elsewhere, or that ssh can't
  // resolve, stops the run.
  test(`${sh}: an SSH alias in the push URL is resolved to its host`, () => {
    for (const [url, aliases, ok] of [
      ['git@work:acme/web.git', 'work example.invalid', true],
      ['ssh://git@work:2222/acme/web.git', 'work example.invalid', true],
      ['git@work:acme/web.git', 'work elsewhere.invalid', false],
      ['git@work:acme/web.git', 'work -', false],
      ['git@example.invalid:acme/web.git', 'example.invalid elsewhere.invalid', false],
      ['git@-oProxyCommand=x:acme/web.git', '', false],
    ]) {
      const fx = fixture();
      const file = path.join(fx.d, 'ssh.aliases');
      const log = path.join(fx.d, 'ssh-g.log');
      fs.writeFileSync(file, `${aliases}\n`);
      git(fx.r, 'remote', 'set-url', 'origin', url);
      fx.setPrs(fx.pr(URL7));
      const s = p1(sh, { ...fx, env: { ...fx.env, SSH_ALIASES: file, SSH_G_LOG: log } }, URL7);
      if (ok) { assert.doesNotMatch(s.out, /STOP/, `${url} (${aliases}): ${s.out}`); assert.equal(s.line('pr'), '7', `${url}: ${s.out}`); }
      else { assert.match(s.out, /^STOP: .*this branch pushes to/m, `${url} (${aliases}): ${s.out}`); assert.equal(s.line('pr'), undefined, s.out); }
      const asked = fs.existsSync(log) ? fs.readFileSync(log, 'utf8') : '';
      assert.doesNotMatch(asked, /ProxyCommand|2222/, `${url}: ${asked}`);
    }
    // A wrapper ssh command can't be asked what a host resolves to, and isn't run to ask.
    const fx = fixture();
    const wrap = path.join(fx.d, 'wrap');
    fs.writeFileSync(wrap, `#!/bin/sh\ntouch "${fx.d}/wrap.ran"\nexit 255\n`, { mode: 0o755 });
    git(fx.r, 'remote', 'set-url', 'origin', 'git@example.invalid:acme/web.git');
    fx.setPrs(fx.pr(URL7));
    const s = p1(sh, { ...fx, env: { ...fx.env, GIT_SSH_COMMAND: wrap } }, URL7);
    assert.match(s.out, /^STOP: /m, s.out);
    assert.ok(!fs.existsSync(path.join(fx.d, 'wrap.ran')), 'the wrapper ran');
  });

  // When ssh is what failed to place the host, the stop says so: "pushes to acme/web on
  // example.invalid" beside a PR on example.invalid would read as a right destination called wrong.
  test(`${sh}: an SSH push URL ssh didn't place on the PR's host is named as one`, () => {
    const said = /^STOP: PR #7's head is acme\/web on example\.invalid, but this branch pushes to acme\/web on example\.invalid \(an SSH URL: ssh did not resolve its host to the PR's\); /m;
    let fx = fixture();
    const file = path.join(fx.d, 'ssh.aliases');
    fs.writeFileSync(file, 'example.invalid elsewhere.invalid\n');
    git(fx.r, 'remote', 'set-url', 'origin', 'git@example.invalid:acme/web.git');
    fx.setPrs(fx.pr(URL7));
    assert.match(p1(sh, { ...fx, env: { ...fx.env, SSH_ALIASES: file } }, URL7).out, said);
    fx = fixture();
    const wrap = path.join(fx.d, 'wrap');
    fs.writeFileSync(wrap, '#!/bin/sh\nexit 255\n', { mode: 0o755 });
    git(fx.r, 'remote', 'set-url', 'origin', 'git@example.invalid:acme/web.git');
    fx.setPrs(fx.pr(URL7));
    assert.match(p1(sh, { ...fx, env: { ...fx.env, GIT_SSH_COMMAND: wrap } }, URL7).out, said);
    // An https URL elsewhere, after an SSH one that resolved, is still named plainly: the SSH note
    // belongs to the URL that failed, and the loop goes on reading after ssh ran.
    fx = fixture();
    git(fx.r, 'config', '--add', 'remote.origin.pushurl', 'git@example.invalid:acme/web.git');
    git(fx.r, 'config', '--add', 'remote.origin.pushurl', 'https://example.invalid/mallory/web.git');
    fx.setPrs(fx.pr(URL7));
    const s = p1(sh, fx, URL7);
    assert.match(s.out, /^STOP: .*this branch pushes to mallory\/web on example\.invalid; /m, s.out);
    assert.equal(s.line('pr'), undefined, s.out);
  });

  // GIT_SSH names the ssh program itself. Named `ssh`, it is asked as /implement asks it; any other
  // program can't say what a host resolves to.
  test(`${sh}: GIT_SSH naming an ssh program resolves the push URL's alias, and another program stops it`, () => {
    for (const [name, ok] of [['ssh', true], ['plink', false]]) {
      const fx = fixture();
      const dir = path.join(fx.d, 'gitssh');
      fs.mkdirSync(dir);
      fs.copyFileSync(path.join(sshBin, 'ssh'), path.join(dir, name));
      fs.chmodSync(path.join(dir, name), 0o755);
      const file = path.join(fx.d, 'ssh.aliases');
      fs.writeFileSync(file, 'work example.invalid\n');
      git(fx.r, 'remote', 'set-url', 'origin', 'git@work:acme/web.git');
      fx.setPrs(fx.pr(URL7));
      // No ssh on PATH but the one GIT_SSH names: the answer can only have come from it.
      const env = { ...fx.env, PATH: fx.env.PATH.split(':').filter((p) => p !== sshBin).join(':'), GIT_SSH: path.join(dir, name), SSH_ALIASES: file };
      const s = p1(sh, { ...fx, env }, URL7);
      if (ok) assert.equal(s.line('pr'), '7', s.out);
      else assert.match(s.out, /^STOP: .*\(an SSH URL: ssh did not resolve its host to the PR's\)/m, s.out);
    }
  });

  // No scratch file means no answer from ssh to read: it stops before anything else.
  test(`${sh}: a scratch file it can't make stops it`, () => {
    const fx = fixture();
    const bin = path.join(fx.d, 'nomktemp');
    fs.mkdirSync(bin);
    fs.writeFileSync(path.join(bin, 'mktemp'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
    fx.setPrs(fx.pr(URL7));
    const s = p1(sh, { ...fx, env: { ...fx.env, PATH: `${bin}:${fx.env.PATH}` } }, URL7);
    assert.match(s.out, /^STOP: cannot make a scratch file$/m, s.out);
    assert.equal(s.line('pr'), undefined, s.out);
    assert.doesNotMatch(s.out, /rm: /, s.out);
  });

  // An https port is part of the host: one hostname can serve two forges. `:443` reads as none.
  // The state file is named for the host with its port, the `:` written `_`.
  test(`${sh}: an https push URL must be on the PR's port, and the state file is named for it`, () => {
    const P7 = 'https://ghe.invalid:8443/acme/web/pull/7';
    const run = (pr, url) => {
      const fx = fixture();
      git(fx.r, 'remote', 'set-url', 'origin', url);
      fs.writeFileSync(path.join(fx.d, 'gh.default'), `${pr.replace(/\/pull\/7$/, '')}\n`);
      fx.setPrs(fx.pr(pr));
      return { ...p1(sh, fx, pr), fx };
    };
    for (const [pr, url] of [[P7, 'https://ghe.invalid/acme/web.git'], [P7, 'https://ghe.invalid:9443/acme/web.git'], ['https://ghe.invalid/acme/web/pull/7', 'https://ghe.invalid:8443/acme/web.git']]) {
      const s = run(pr, url);
      assert.match(s.out, /^STOP: .*this branch pushes to/m, `${pr} <- ${url}: ${s.out}`);
    }
    for (const [pr, url, file] of [
      [P7, 'https://u@ghe.invalid:8443/acme/web.git', 'afk-merge-ghe.invalid_8443~acme~web-PR7.md'],
      [P7, 'git@ghe.invalid:acme/web.git', 'afk-merge-ghe.invalid_8443~acme~web-PR7.md'],
      ['https://ghe.invalid/acme/web/pull/7', 'https://ghe.invalid:443/acme/web.git', 'afk-merge-ghe.invalid~acme~web-PR7.md'],
      ['https://GHE.invalid:8443/Acme/web/pull/7', 'https://ghe.invalid:8443/acme/web.git', 'afk-merge-ghe.invalid_8443~acme~web-PR7.md'],
    ]) {
      const s = run(pr, url);
      assert.doesNotMatch(s.out, /STOP/, `${pr} <- ${url}: ${s.out}`);
      assert.equal(s.line('state file'), `${s.fx.d}/state/${file}`, s.out);
    }
    // Another run's active file for the PR on that port stops this one; the same PR on the
    // hostname's other port is another PR, with another file.
    const fx = fixture();
    git(fx.r, 'remote', 'set-url', 'origin', 'https://ghe.invalid:8443/acme/web.git');
    fs.writeFileSync(path.join(fx.d, 'gh.default'), 'https://ghe.invalid:8443/acme/web\n');
    fx.setPrs(fx.pr(P7));
    fs.mkdirSync(path.join(fx.d, 'state'), { recursive: true });
    fs.writeFileSync(path.join(fx.d, 'state', 'afk-merge-ghe.invalid~acme~web-PR7.md'), 'status: ACTIVE\n');
    assert.equal(p1(sh, fx, P7).line('pr'), '7');
    fs.writeFileSync(path.join(fx.d, 'state', 'afk-merge-ghe.invalid_8443~acme~web-PR7.md'), 'status: ACTIVE\n');
    assert.match(p1(sh, fx, P7).out, /^STOP: .*active run/m);
  });

  // Under push.default=upstream git pushes to the branch's upstream. A branch with none has no
  // push destination to check, whatever its remote.
  test(`${sh}: push.default=upstream with no upstream stops it`, () => {
    for (const setup of [() => {}, (fx) => git(fx.r, 'config', 'branch.feat/x.remote', 'origin')]) {
      const fx = fixture();
      git(fx.r, 'config', 'push.default', 'upstream');
      setup(fx);
      fx.setPrs(fx.pr(URL7));
      const s = p1(sh, fx, URL7);
      assert.match(s.out, /^STOP: can't tell where this branch pushes \(push remote origin\)/m, s.out);
      assert.equal(s.line('pr'), undefined, s.out);
    }
    // With an upstream named like the PR's head branch, it is the PR's branch.
    const fx = fixture();
    git(fx.r, 'config', 'push.default', 'upstream');
    git(fx.r, 'config', 'branch.feat/x.remote', 'origin');
    git(fx.r, 'config', 'branch.feat/x.merge', 'refs/heads/feat/x');
    fx.setPrs(fx.pr(URL7));
    assert.equal(p1(sh, fx, URL7).line('pr'), '7');
  });

  // gh's default repository is a sibling, where #7 is another PR: /pr-review 7 would review it.
  test(`${sh}: it stops when the number resolves to another PR in this checkout`, () => {
    const fx = fixture();
    const other = 'https://example.invalid/acme/api/pull/7';
    fx.setPrs(fx.pr(URL7), fx.pr(other));
    fs.writeFileSync(path.join(fx.d, 'gh.default'), 'https://example.invalid/acme/api\n');
    const s = p1(sh, fx, URL7);
    assert.match(s.out, /^STOP: .*#7.*acme\/api\/pull\/7/m, s.out);
    assert.equal(s.line('pr'), undefined, s.out);
  });

  test(`${sh}: a PR that is closed, or whose head is another branch, stops it`, () => {
    let fx = fixture();
    fx.setPrs(fx.pr(URL7, { state: 'MERGED' }));
    assert.match(p1(sh, fx, URL7).out, /^STOP: .*not open/m);
    fx = fixture();
    fx.setPrs(fx.pr(URL7, { headRefName: 'feat/other' }));
    assert.match(p1(sh, fx, URL7).out, /^STOP: .*head branch/m);
  });

  test(`${sh}: anything but a pull request URL is refused before gh runs`, () => {
    for (const bad of ['7', 'https://example.invalid/acme/web/pull/7; touch PWNED', 'https://example.invalid/acme/web/issues/7', '$(touch PWNED)', 'https://example.invalid/acme/web/pull/7\nhttps://example.invalid/acme/web/pull/8']) {
      const fx = fixture();
      fx.setPrs(fx.pr(URL7));
      const s = p1(sh, fx, bad);
      assert.match(s.out, /^STOP: .*not a pull request URL/m, `${bad}: ${s.out}`);
      assert.equal(fx.log(), '', `${bad}: gh ran`);
      assert.ok(!fs.existsSync(path.join(fx.r, 'PWNED')));
    }
  });

  // A bare /afk-merge: the branch's one open PR, when its head is this checkout's HEAD.
  test(`${sh}: without a URL it takes the branch's one open PR whose head is HEAD`, () => {
    let fx = fixture();
    fx.setPrs(fx.pr(URL7));
    fs.writeFileSync(path.join(fx.d, 'gh.list'), `${URL7}\n`);
    let s = p1(sh, fx);
    assert.equal(s.line('pr'), '7', s.out);
    assert.equal(s.line('pr url'), URL7, s.out);

    // No PR yet: /pr opens one.
    fx = fixture();
    fx.setPrs();
    s = p1(sh, fx);
    assert.equal(s.line('pr'), 'none', s.out);

    // Two forks each with an open PR from a branch of this name: it can't tell which.
    fx = fixture();
    const fork = 'https://example.invalid/acme/web/pull/9';
    fx.setPrs(fx.pr(URL7), fx.pr(fork));
    fs.writeFileSync(path.join(fx.d, 'gh.list'), `${URL7}\n${fork}\n`);
    s = p1(sh, fx);
    assert.match(s.out, /^STOP: .*more than one open PR/m, s.out);

    // One PR, but its head is another fork's commit, not this checkout's.
    fx = fixture();
    fx.setPrs(fx.pr(URL7, { headRefOid: '0'.repeat(40) }));
    fs.writeFileSync(path.join(fx.d, 'gh.list'), `${URL7}\n`);
    s = p1(sh, fx);
    assert.match(s.out, /^STOP: .*HEAD/m, s.out);
  });

  // A bare lookup by branch name also finds a same-named branch pushed to another fork, with the
  // same commit: the PR counts only when its head repository is where this branch pushes.
  test(`${sh}: without a URL the PR's head repository must be the one this branch pushes to`, () => {
    let fx = fixture();
    fx.setPrs(fx.pr(URL7, { headOwner: 'mallory' }));
    fs.writeFileSync(path.join(fx.d, 'gh.list'), `${URL7}\n`);
    let s = p1(sh, fx);
    assert.match(s.out, /^STOP: .*mallory\/web.*fix this branch's push destination/m, s.out);
    assert.doesNotMatch(s.out, /rerun with the PR URL/, s.out);
    assert.equal(s.line('pr'), undefined, s.out);

    // The branch pushes to a fork with its own name and owner: that is the head repository.
    fx = fixture();
    git(fx.r, 'remote', 'add', 'fork', 'git@example.invalid:Alice/Web-Fork.git');
    git(fx.r, 'config', 'branch.feat/x.pushRemote', 'fork');
    fx.setPrs(fx.pr(URL7, { headOwner: 'alice', headRepo: 'web-fork' }));
    fs.writeFileSync(path.join(fx.d, 'gh.list'), `${URL7}\n`);
    s = p1(sh, fx);
    assert.equal(s.line('pr'), '7', s.out);

    // Nowhere to tell the push repository from (it pushes to `.`, or to a local path): it asks
    // for the URL rather than trust the branch name.
    for (const set of [['config', 'branch.feat/x.pushRemote', '.'], ['remote', 'set-url', 'origin', '/srv/acme/web.git']]) {
      fx = fixture();
      git(fx.r, ...set);
      fx.setPrs(fx.pr(URL7));
      fs.writeFileSync(path.join(fx.d, 'gh.list'), `${URL7}\n`);
      s = p1(sh, fx);
      assert.match(s.out, /^STOP: .*fix this branch's push destination/m, `${set}: ${s.out}`);
      assert.doesNotMatch(s.out, /rerun with the PR URL/, `${set}: ${s.out}`);
      assert.equal(s.line('pr'), undefined, s.out);
    }

    // No PR yet: the push repository doesn't matter until one is picked by branch name, so /pr
    // still opens one.
    fx = fixture();
    git(fx.r, 'config', 'branch.feat/x.pushRemote', '.');
    fx.setPrs();
    assert.equal(p1(sh, fx).line('pr'), 'none');

    // The push URL is on another host than the PR.
    fx = fixture();
    git(fx.r, 'remote', 'set-url', 'origin', 'https://other.invalid/acme/web.git');
    fx.setPrs(fx.pr(URL7));
    fs.writeFileSync(path.join(fx.d, 'gh.list'), `${URL7}\n`);
    s = p1(sh, fx);
    assert.match(s.out, /^STOP: .*fix this branch's push destination/m, s.out);
  });

  // `git symbolic-ref --short` names the branch `heads/release` when a tag `release` exists too.
  test(`${sh}: a branch with a tag of the same name is still this branch`, () => {
    const fx = fixture('release');
    git(fx.r, 'tag', 'release');
    fx.setPrs(fx.pr(URL7));
    let s = p1(sh, fx, URL7);
    assert.equal(s.line('pr'), '7', s.out);
    fs.writeFileSync(path.join(fx.d, 'gh.list'), `${URL7}\n`);
    s = p1(sh, fx);
    assert.equal(s.line('pr'), '7', s.out);
  });

  // gh answers without a URL: an empty one would equal an unreadable number's empty answer.
  test(`${sh}: a PR gh gives no URL for stops it`, () => {
    const fx = fixture();
    fs.writeFileSync(path.join(fx.d, 'prs.json'), JSON.stringify({ [URL7]: { ...fx.pr(URL7), url: '' } }));
    const s = p1(sh, fx, URL7);
    assert.match(s.out, /^STOP: /m, s.out);
    assert.equal(s.line('pr'), undefined, s.out);
  });

  test(`${sh}: a hostile branch name is compared as data, never run`, () => {
    const fx = fixture(HOSTILE);
    fx.setPrs(fx.pr(URL7));
    const s = p1(sh, fx, URL7);
    assert.equal(s.line('pr'), '7', s.out);
    assert.ok(!fs.existsSync(path.join(fx.r, 'PWNED')) && !fs.existsSync(path.join(fx.d, 'PWNED')));
  });
}

test('the run-state keeps the PR URL, and the run uses it for CI, the diff and merge', () => {
  assert.match(skill, /`\/afk-merge <PR URL>`/);
  const p2 = skill.slice(skill.indexOf('### P2'), skill.indexOf('### P3'));
  assert.ok(p2.length > 0, 'has a P2 section');
  assert.match(p2, /gh pr view "<PR URL>"|gh pr view <PR URL>/, p2);
  assert.doesNotMatch(p2, /gh run list --branch/, p2);
  const p3 = skill.slice(skill.indexOf('### P3'), skill.indexOf('### P4'));
  assert.doesNotMatch(p3, /gh pr diff <N>/, p3);
  const step4 = skill.slice(skill.indexOf('### Step 4'), skill.indexOf('### Step 5'));
  assert.doesNotMatch(step4, /gh pr diff <N>/, step4);
  // Every sub-skill that takes a number is called only after P1's script confirms that number.
  assert.match(skill, /\*\*Recheck the PR\*\* before every `\/pr-review`, `\/fix-pr-review` and `\/merge-pr`/);
});

// P0 writes the file before P1 knows the PR; P1's `state file:` line is where it moves to.
// Two runs in one repository at once each get a pending file of their own, created exclusively.
for (const sh of shells) {
  test(`${sh}: P0 makes a new pending state file for each run, with every field at its start value`, () => {
    const fx = fixture(HOSTILE);
    fs.mkdirSync(path.join(fx.d, 'state'));
    const script = path.join(copyScripts(path.join(fx.d, 'scripts'), path.join(fx.d, 'state')), 'new-run.sh');
    const linked = path.join(fx.d, 'linked');
    git(fx.r, 'worktree', 'add', '-q', '-b', 'other', linked);
    const run = (cwd, ...args) => {
      const res = spawnSync(sh, [script, ...args], { cwd, env: fx.env, encoding: 'utf8' });
      return (`${res.stdout}`.match(/^state file: (.*)$/m) || [])[1];
    };
    const [a, b] = [run(fx.r), run(linked, '--no-question-block')];
    assert.ok(a && b && a !== b, `${a} ${b}`);
    for (const f of [a, b]) {
      assert.ok(fs.existsSync(f), f);
      assert.match(path.basename(f), /^afk-merge-web-pending\.[A-Za-z0-9]+$/);
    }
    const [one, two] = [a, b].map((f) => fs.readFileSync(f, 'utf8'));
    for (const line of ['status: ACTIVE', 'procedure: afk-merge', 'pr: pending', 'pr-url: pending', `branch: ${HOSTILE}`, 'repo: web', '  destructive-migrations: none', '  red-checks: none', '  question-block: blocking', '  round-cap: 5', '  accepted-findings: none', '  step: preflight', '  cycle: 0', '  review-verdict: pending', '  review-findings-file: pending', '  questions-file: pending', '  merge-sha: pending', '  migrations: pending', '  seeds: pending', '  assumed: none', 'log:']) {
      assert.ok(one.split('\n').includes(line), `${line} is missing:\n${one}`);
    }
    // No grant exists before the risk gate, and a run whose merge completed no plan has no close-out.
    assert.doesNotMatch(one, /risk-gate|close-out/);
    assert.doesNotMatch(one, /^worktree:/m, 'the main checkout is no worktree');
    assert.match(two, new RegExp(`^worktree: ${linked}$`, 'm'));
    assert.match(two, /^ {2}question-block: overridden \(--no-question-block\)$/m);
    assert.ok(!fs.existsSync(path.join(fx.r, 'PWNED')), 'the branch name ran as shell');
  });
}

test('P1 names the state file, and a run that stops there releases its pending one', () => {
  const p1s = skill.slice(skill.indexOf('### P1'), skill.indexOf('### P2'));
  assert.match(p1s, /\*\*`pr: <N>`\*\*: move the run-state file to the printed `state file:` path/, p1s);
  // A run that stops at P1 releases its pending file, so it never blocks another worktree.
  assert.match(p1s, /\*\*`STOP`\*\*[^\n]*`status: DONE`/, p1s);
  // However the PR is found, the file ends up at P1's state file path.
  assert.match(p1s, /\*\*`pr: none`\*\*[^\n]*go on as for `pr: <N>`/, p1s);
  // Every rerun of P1 names the run-state file, or the run would stop on its own file.
  assert.match(p1s, /\*\*Recheck the PR\*\*[^\n]*`pr-url` and the run-state file's path/, p1s);
  const steps = skill.slice(skill.indexOf('### Step 2'), skill.indexOf('### Step 4'));
  for (const next of ['/pr-review <N>', '/fix-pr-review <N>', '`/merge-pr <N>`']) {
    assert.ok(steps.split('\n').some((l) => /recheck the PR \(P1\), then/i.test(l) && l.includes(next)), `${next} runs only after a recheck`);
  }
});

// A state file written before pr-url existed is named by number. Before it goes on, the run pins
// that number to a URL the way P1 checks one, and never falls back to finding the PR by branch.
// A PR URL names the same PR whatever the case of its host, owner and repository.
test('resume matches a PR URL without case in its host, owner and repository', () => {
  const resume = resumeDoc;
  assert.match(resume, /ignoring case in its host, owner and repository/, resume);
  const global = fs.readFileSync(new URL('../claude/CLAUDE.md', import.meta.url), 'utf8');
  assert.match(global, /ignoring case in its host, owner and repository/);
});

test('a resumed number-only state file is upgraded to a URL first, or stops', () => {
  const resume = resumeDoc;
  assert.match(resume, /\*\*A file named by number\*\*/, resume);
  assert.match(resume, /never look the PR up by branch/i, resume);
  const global = fs.readFileSync(new URL('../claude/CLAUDE.md', import.meta.url), 'utf8');
  const rule = global.slice(global.indexOf('## Resumable procedures'), global.indexOf('## CBC in plan mode'));
  assert.match(rule, /named by number/, rule);
});

test('implement hands /afk-merge the PR URL', () => {
  const afk = implement.slice(implement.indexOf('**AFK.** Read'));
  assert.match(afk, /`\/afk-merge <PR URL> --no-question-block`/);
  assert.match(afk, /`\/afk-merge <PR URL>`/);
});
