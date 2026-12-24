// The request log's rules (share/planner/request-log.md) and the points where the skills read
// them. bin/devkit-requests.mjs has its own tests; these hold the two together: the format the
// rules show is the one the script reads.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { getAllItems, withSetupPrerequisites } from '../src/packages.js';
import { isolatedGitEnv } from './helpers/git-env.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
const RULES = read('share/planner/request-log.md');
const section = (text, heading) => {
  const start = text.indexOf(`${heading}\n`);
  assert.ok(start >= 0, `no ${heading}`);
  const end = text.indexOf('\n## ', start + heading.length);
  return text.slice(start, end === -1 ? undefined : end);
};
const paragraph = (text, label) => {
  const p = text.split(/\n\s*\n/).find(x => x.trimStart().startsWith(label));
  assert.ok(p, `no paragraph starts ${label}`);
  return p;
};

// A repository holding the log exactly as the rules print it, in the folder their block makes.
function repo() {
  const { env, home, cleanup } = isolatedGitEnv();
  after(cleanup);
  for (const name of ['CLAUDE_CODE_SESSION_ID', 'CODEX_THREAD_ID', 'CLAUDE_CONFIG_DIR', 'CODEX_HOME']) delete env[name];
  const dir = path.join(home, 'repo');
  fs.mkdirSync(dir);
  execFileSync('git', ['init', '-q', '-b', 'feat/x', dir], { env });
  const block = RULES.match(/```bash\n(D=[\s\S]*?)```/)[1];
  const made = spawnSync('sh', ['-c', block], { cwd: dir, env, encoding: 'utf8' });
  assert.equal(made.status, 0, made.stderr);
  const folder = made.stdout.trim();
  const template = RULES.match(/```markdown\n([\s\S]*?)```/)[1]
    .replace('<the branch it is being built on>', 'feat/x')
    .replace('claude-<session id> since <time of the message that asked for the work>', 'claude-1111 since 2026-01-05T15:00:00-05:00');
  fs.writeFileSync(path.join(folder, 'x.md'), template);
  const run = (args, extra = {}) => spawnSync(process.execPath, [path.join(ROOT, 'bin/devkit-requests.mjs'), ...args], { cwd: dir, env: { ...env, ...extra }, encoding: 'utf8' });
  return { env, home, dir, folder, run };
}

test('the folder the rules make is owner-only and out of git', () => {
  const f = repo();
  assert.equal(fs.statSync(f.folder).mode & 0o777, 0o700);
  assert.equal(execFileSync('git', ['-C', f.dir, 'status', '--porcelain', '--ignored'], { env: f.env, encoding: 'utf8' }), '');
});

test("the script reads the rules' own template: its open rows, its chat line and its ids", () => {
  const f = repo();
  const open = f.run(['open']);
  assert.equal(open.status, 0, open.stderr);
  assert.match(open.stdout, /must do: 1\n {2}REQ-2 · open · must do by Friday \(you\) · add an export/);
  assert.doesNotMatch(open.stdout, /REQ-1/, 'a done row is closed');
  const record = path.join(f.home, '.claude', 'projects', 'p', '1111.jsonl');
  fs.mkdirSync(path.dirname(record), { recursive: true });
  fs.writeFileSync(record, `${JSON.stringify({ type: 'user', uuid: 'u', timestamp: '2026-01-05T21:00:00Z', message: { content: 'hello' } })}\n`);
  const check = f.run([], { CLAUDE_CODE_SESSION_ID: '1111' });
  assert.equal(check.status, 0, check.stderr);
  assert.match(check.stdout, /hello/);
});

test('every status and level the rules name is one the script knows', () => {
  const f = repo();
  const rows = section(RULES, '## The rows');
  const statuses = paragraph(rows, '- **One row').split('\n').find(l => l.startsWith('- **Status**')).match(/`[^`]+`/g).map(s => s.slice(1, -1));
  assert.deepEqual(statuses.map(s => s.split(' ')[0]), ['open', 'doing', 'done', 'later', 'replaced', 'dropped']);
  const levels = [...rows.matchAll(/^\| `([^`]+)`/gm)].map(m => m[1]);
  assert.deepEqual(levels, ['this PR', 'must do', 'can wait']);
  const file = path.join(f.folder, 'x.md');
  const head = fs.readFileSync(file, 'utf8').split('| REQ-1')[0];
  const table = statuses.flatMap((s, i) => levels.map((l, j) => `| REQ-${i}${j} | t | w | ${s} | normal (you) | ${l} (you) | — | — |`));
  fs.writeFileSync(file, `${head}${table.join('\n')}\n`);
  const { stdout } = f.run(['open']);
  assert.doesNotMatch(stdout, /no level/);
  assert.equal(stdout.match(/REQ-/g).length, 2 * levels.length, 'open and doing rows are open, in every level; the rest are closed');
});

test('a request is written down before it is answered, and only the user can let one wait', () => {
  const when = section(RULES, '## When');
  assert.match(when, /\*\*When a message arrives\*\*, write its rows before you reply or act on it/);
  assert.match(when, /quick reply.*whatever it promised is part of the row/s);
  assert.match(section(RULES, '## The rows'), /Only the user moves a row to `can wait`/);
});

test('the minimum is asked once, and neither a tiny fix nor an unattended run waits for it', () => {
  const start = paragraph(section(RULES, '## When'), '1. **At the start.**');
  assert.match(start, /ask once, with your proposed split/);
  assert.match(start, /A tiny fix asks nothing/);
  assert.match(start, /An unattended run posts its split as an assumption and starts/);
});

test('/implement keeps the log from its first step and checks it at every point it could lose a request', () => {
  const skill = read('skills/implement/SKILL.md');
  assert.match(section(skill, '## 0. Start'), /\*\*Request log\.\*\*.*share\/planner\/request-log\.md.*before you reply to it or act on it/s);
  assert.match(paragraph(skill, '**The minimum.**'), /asks once, before the first unit; `--afk` posts its split and starts/);
  const build = section(skill, '## 3. Build each unit');
  assert.match(build.split('\n').find(l => l.startsWith('3. **Commit**')), /`~\/\.config\/devkit\/bin\/devkit-requests`/);
  assert.match(section(skill, '## 5. Open the PR').split('\n')[2], /request log's check first, and build or settle every `this PR` row/);
  assert.match(paragraph(skill, '**Close.**'), /devkit-requests open/);
});

test('the merge reads the log of its own PR, and a missing log or an unattended run never stops it', () => {
  const skill = read('skills/merge-pr/SKILL.md');
  const gate = skill.split('\n').find(l => l.startsWith('   **The request log.**'));
  assert.ok(gate, 'step 5 reads the log');
  assert.ok(skill.indexOf('5. **Confirm with the user') < skill.indexOf(gate) && skill.indexOf(gate) < skill.indexOf('6. **Merge.**'));
  assert.match(gate, /the log whose branch is the PR's head branch/, 'the merge often runs from the root, on main');
  assert.match(gate, /No such log, or no script → say so in one line and go on/);
  assert.match(gate, /When that log names this chat, run `~\/\.config\/devkit\/bin\/devkit-requests` too and log what it prints first/);
  assert.match(gate, /An unattended run never stops here/);
  assert.match(gate, /A fixer skips this/);
  const end = skill.split('\n').find(l => l.startsWith('    **The request log.**'));
  assert.match(end, /open `must do` rows are this session's next work.*without waiting to be asked/);
  const afk = read('skills/afk-merge/SKILL.md');
  assert.match(section(afk, '## Final report'), /^Requests: /m);
  assert.match(afk, /go on to the request log's open `must do` rows/);
});

test('the workflow section names the check, for the session that starts after a compaction', () => {
  const p = paragraph(read('claude/devkit-workflow.md'), '**Request log.**');
  assert.match(p, /After a compaction, or in a new session on the same work, run `~\/\.config\/devkit\/bin\/devkit-requests` first/);
  assert.match(p, /~\/\.config\/devkit\/share\/planner\/request-log\.md/);
});

test('every skill that runs the check brings it, and the rules, when picked alone', () => {
  for (const skill of ['implement', 'merge-pr', 'afk-merge']) {
    for (const env of ['claude', 'codex', 'cursor', 'antigravity']) {
      const files = withSetupPrerequisites(getAllItems([env]).filter(i => i.src === `skills/${skill}`));
      const script = files.filter(f => f.src === 'bin/devkit-requests.mjs');
      assert.equal(script.length, 1, `${skill} for ${env}`);
      assert.equal(script[0].dest, '~/.config/devkit/bin/devkit-requests');
      assert.equal(script[0].mode, 'link');
      assert.ok(files.some(f => f.src === 'share/planner'), `${skill} for ${env}`);
    }
  }
  assert.ok(RULES.includes('~/.config/devkit/bin/devkit-requests\n'), 'the rules run the installed path');
});
