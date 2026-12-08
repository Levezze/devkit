// Remote transports that misbehave, shared by every block that asks a remote (git-commit's
// fallback, implement's resume block, afk-merge's P1 block), and the stub ssh they answer through,
// so each caller is held to the same observable behaviour.
import { after } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

// Hosted-looking SSH URLs reach the local bare repositories through a stub ssh that runs the
// remote command here: `git@example.invalid:<dir>/acme/web.git` names the repository acme/web and
// serves <dir>/acme/web.git, with no URL rewrite that would hide the URL the block reads.
export const sshBin = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'stub-ssh-')));
after(() => fs.rmSync(sshBin, { recursive: true, force: true }));
// `ssh -G [<user>@]<host>` prints the host's configuration the way ssh does: `hostname <host>`, or
// the hostname an alias in $SSH_ALIASES (lines of `<alias> <hostname>`, `-` for one ssh can't
// read) maps it to. With $SSH_G_LOG set, it appends the destination it was given there.
fs.writeFileSync(path.join(sshBin, 'ssh'), '#!/bin/sh\nfor a; do [ "$a" != -G ] || g=1; last=$a; done\nif [ -n "$g" ]; then [ -z "$SSH_G_LOG" ] || printf \'%s\\n\' "$last" >> "$SSH_G_LOG"; k=${last##*@}; h=$(awk -v a="$k" \'$1 == a { print $2 }\' "${SSH_ALIASES:-/dev/null}"); [ "$h" != - ] || exit 255; printf \'hostname %s\\n\' "${h:-$k}"; exit 0; fi\nexec sh -c "$last"\n', { mode: 0o755 });

// Writes an executable into <dir>/<bin> and returns that bin directory.
function tool(dir, bin, name, body) {
  const b = path.join(dir, bin);
  fs.mkdirSync(b, { recursive: true });
  fs.writeFileSync(path.join(b, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
  return b;
}

// An ssh that hangs past the ten-second limit, then writes <dir>/ssh.late. The marker appearing
// means the transport outlived the timeout. Returns a PATH with it first. Beside it, by default, a
// ps that fails, as setuid /bin/ps does in a macOS agent sandbox, so the timeout can't rest on
// listing processes. `ssh -G` still answers at once, as the real one does: it only prints the
// configuration and never contacts the host.
export function stallingSsh(dir, basePath = process.env.PATH, { denyPs = true } = {}) {
  const bin = tool(dir, denyPs ? 'stallbin' : 'stallps', 'ssh', `for a; do [ "$a" != -G ] || g=1; last=$a; done\nif [ -n "$g" ]; then printf 'hostname %s\\n' "\${last##*@}"; exit 0; fi\nsleep 12\ntouch "${dir}/ssh.late"`);
  if (denyPs) tool(dir, 'stallbin', 'ps', 'exit 1');
  return `${bin}:${basePath}`;
}

// basePath without setsid or perl: every other program on it, linked into one directory. With
// neither, a bounded call can't have a process group of its own and falls back to listing them.
export function withoutProcessGroups(dir, basePath = process.env.PATH) {
  const farm = path.join(dir, 'nogroups');
  fs.mkdirSync(farm, { recursive: true });
  for (const p of basePath.split(':')) {
    let names = [];
    try { names = fs.readdirSync(p); } catch { continue; }
    for (const n of names) {
      if (/^(setsid|perl)/.test(n) || fs.existsSync(path.join(farm, n))) continue;
      fs.symlinkSync(path.join(p, n), path.join(farm, n));
    }
  }
  return farm;
}

// Whether ps can list processes here; the fallback can only be tested where it can.
export const psWorks = spawnSync('ps', ['-A', '-o', 'pid=']).status === 0;

// A setsid that records it ran, then starts the program in a new process group the way setsid
// does, so the setsid path runs where the system has none.
export function recordingSetsid(dir, basePath = process.env.PATH) {
  const bin = tool(dir, 'setsidbin', 'setsid', `touch "${dir}/setsid.ran"\nexec perl -e 'setpgrp(0, 0); exec @ARGV or exit 127' -- "$@"`);
  return { PATH: `${bin}:${basePath}`, ran: () => fs.existsSync(path.join(dir, 'setsid.ran')) };
}

// An ssh that records its arguments, one per line, in <dir>/ssh.argv, and fails as an unreachable
// host does. Lives at <dir>/argbin/ssh, so a user's ssh command can name it by path.
export function recordingSsh(dir) {
  const bin = tool(dir, 'argbin', 'ssh', `printf '%s\\n' "$@" > "${dir}/ssh.argv"\nexit 255`);
  return { ssh: path.join(bin, 'ssh'), argv: () => (fs.existsSync(path.join(dir, 'ssh.argv')) ? fs.readFileSync(path.join(dir, 'ssh.argv'), 'utf8').split('\n').filter(Boolean) : null) };
}

// The batch mode ssh settles on for those arguments: ssh keeps the first value an option is given.
export function batchMode(argv) {
  const opts = argv.slice(0, argv.findIndex((a, i) => !a.startsWith('-') && argv[i - 1] !== '-o'));
  const res = spawnSync('ssh', ['-G', ...opts, 'example.invalid'], { encoding: 'utf8' });
  return (res.stdout.match(/^batchmode (\w+)$/m) || [])[1];
}
export const lateMarker = (dir) => path.join(dir, 'ssh.late');

// An HTTPS-style remote that asks for credentials: `cred::x` runs git-remote-cred, which asks
// `git credential fill` (credential helpers first, then askpass) and records the answer in
// <dir>/cred.out before failing. A user's askpass programs, git's and ssh's, write <dir>/askpass.ran
// when run; the stub ssh runs SSH_ASKPASS the way ssh does unless SSH_ASKPASS_REQUIRE=never.
export function credentialRemote(dir, basePath = process.env.PATH) {
  const ask = path.join(tool(dir, 'askbin', 'askpass', `touch "${dir}/askpass.ran"\necho secret`), 'askpass');
  const bin = tool(dir, 'credbin', 'git-remote-cred', `printf 'protocol=https\\nhost=example.invalid\\n\\n' | git credential fill > "${dir}/cred.out" 2>/dev/null\nexit 1`);
  tool(dir, 'credbin', 'ssh', `[ "$SSH_ASKPASS_REQUIRE" = never ] || "$SSH_ASKPASS" > /dev/null\nexit 255`);
  return {
    env: { PATH: `${bin}:${basePath}`, GIT_ASKPASS: ask, SSH_ASKPASS: ask, SSH_ASKPASS_REQUIRE: 'force' },
    asked: () => fs.existsSync(path.join(dir, 'askpass.ran')),
    answer: () => (fs.existsSync(path.join(dir, 'cred.out')) ? fs.readFileSync(path.join(dir, 'cred.out'), 'utf8') : ''),
  };
}

// A credential helper that answers without prompting, which a bounded call must still use.
export const quietHelper = '!f() { echo username=u; echo password=from-helper; }; f';

// Waits until `ms` have passed since `start`, so a marker due later has had its chance to appear.
export function waitUntil(start, ms) {
  const left = start + ms - Date.now();
  if (left > 0) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, left);
}
