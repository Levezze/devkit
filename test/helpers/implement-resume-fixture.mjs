// Shared fixture for implement's resume-state block (§1 *Already built*) and §5's push block:
// a scratch repository with a hosted-looking origin, a stub ssh and gh, and runners for both blocks.
// Used by implement-resume.test.mjs (the units and Built: reader) and
// implement-resume-remote.test.mjs (the remote, base, head and open-PR reader, and the push).
import { after } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { gitIn, stepBlock } from './pr-fixture.mjs';

export const skill = fs.readFileSync(new URL('../../skills/implement/SKILL.md', import.meta.url), 'utf8');
export const block = stepBlock(skill, '**Already built.**', '**Buildable units.**');
export const dirs = [];
after(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });

// Hosted-looking SSH URLs reach the local bare repositories through a stub ssh that runs the
// remote command here: `git@example.invalid:<dir>/acme/web.git` names the repository acme/web and
// serves <dir>/acme/web.git, with no URL rewrite that would hide the URL the block reads.
export const sshBin = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'implement-ssh-')));
dirs.push(sshBin);
// `ssh -G [<user>@]<host>` prints the host's configuration the way ssh does: `hostname <host>`, or
// the hostname an alias in $SSH_ALIASES (lines of `<alias> <hostname>`, `-` for one ssh can't
// read) maps it to. With $SSH_G_LOG set, it appends the destination it was given there.
fs.writeFileSync(path.join(sshBin, 'ssh'), '#!/bin/sh\nfor a; do [ "$a" != -G ] || g=1; last=$a; done\nif [ -n "$g" ]; then [ -z "$SSH_G_LOG" ] || printf \'%s\\n\' "$last" >> "$SSH_G_LOG"; k=${last##*@}; h=$(awk -v a="$k" \'$1 == a { print $2 }\' "${SSH_ALIASES:-/dev/null}"); [ "$h" != - ] || exit 255; printf \'hostname %s\\n\' "${h:-$k}"; exit 0; fi\nexec sh -c "$last"\n', { mode: 0o755 });
export const baseEnv = { ...process.env, PATH: `${sshBin}:${process.env.PATH}`, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.invalid' };
for (const k of ['GIT_SSH', 'GIT_SSH_COMMAND', 'GIT_ASKPASS', 'SSH_ASKPASS', 'SSH_ASKPASS_REQUIRE']) delete baseEnv[k];
export const git = gitIn(baseEnv);
export const hostedUrl = (d, owner, name = 'web') => `git@example.invalid:${d}/${owner}/${name}.git`;
export const DESIGN = 'docs/plans/acme/slices/S1-login/design.md';

export const design = (built) => `# S1 login — Design\n\nTier: standard\n\n## §3.1.8 Tests\n\nBuilt: U9.9 is quoted here, not a record.\n\n## §3.1.9 Units\n\n| Unit | Goal | Stories | Depends on | Tier | HITL/AFK |\n|---|---|---|---|---|---|\n| U1.1 | form | US-1 | — | standard | AFK |\n| U1.2 | session | US-1 | U1.1 | standard | AFK |\n| U1.3 | partner SSO | US-2 | U1.2 | standard | AFK |\n${built === undefined ? '' : `\nBuilt: ${built}\n`}\n## §3.1.10 PRD and slice delta\n\nnone\n`;

// A repository with an origin (owner `acme`, repository `web`) whose default branch is main, and a
// stub gh. A file gh.stall.<subcommand> (view, list) makes that call hang past the timeout, then
// write gh.late. `gh repo view` answers the base repository gh resolves and its default branch (gh.base
// and gh.basedef, else acme/web and main);
// `gh pr list` answers from a file of tab-separated number, head owner, head branch, base, head
// repository name and URL. The origin's URL is a hosted one (hostedUrl), since a filesystem
// remote names no hosted repository.

export function fixture() {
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
export function state(sh, { d, r, env }, skipped = '', { design = DESIGN, runBuilt = '' } = {}) {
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
export function build(r, unit, built) {
  fs.writeFileSync(path.join(r, `${unit}.txt`), unit);
  fs.writeFileSync(path.join(r, DESIGN), design(built));
  git(r, 'add', '-A'); git(r, 'commit', '-qm', `feat: ${unit}`);
}

// Runs §5's push block with the remote, push remote and base branch the resume block printed.
export function push(sh, { d, r, env }, s) {
  const args = path.join(d, 'push.args');
  fs.writeFileSync(args, `${s.line('remote')}\n${s.line('push remote')}\n${s.line('base branch')}\n`);
  const script = path.join(d, 'push.sh');
  fs.writeFileSync(script, stepBlock(skill, '2. **Push:**', '3. **Open it yourself.**').replaceAll('<args>', args));
  const res = spawnSync(sh, [script], { cwd: r, env, encoding: 'utf8' });
  return `${res.stdout}${res.stderr}`;
}
export const tip = (bare, ref) => spawnSync('git', ['rev-parse', '--verify', '-q', ref], { cwd: bare, env: baseEnv, encoding: 'utf8' }).stdout.trim();

export const row = (n, owner, head, base = 'main', name = 'web') => `${n}\t${owner}\t${head}\t${base}\t${name}\thttps://example.invalid/${owner}/${name}/pull/${n}\n`;
