// Remote transports that misbehave, shared by every block that asks a remote (git-commit's
// fallback, implement's resume block), so each caller is held to the same observable behaviour.
import fs from 'node:fs';
import path from 'node:path';

// Writes an executable into <dir>/<bin> and returns that bin directory.
function tool(dir, bin, name, body) {
  const b = path.join(dir, bin);
  fs.mkdirSync(b, { recursive: true });
  fs.writeFileSync(path.join(b, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
  return b;
}

// An ssh that hangs past the ten-second limit, then writes <dir>/ssh.late. The marker appearing
// means the transport outlived the timeout. Returns a PATH with it first.
export function stallingSsh(dir, basePath = process.env.PATH) {
  const bin = tool(dir, 'stallbin', 'ssh', `sleep 12\ntouch "${dir}/ssh.late"`);
  return `${bin}:${basePath}`;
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
