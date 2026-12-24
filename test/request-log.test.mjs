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
const FOLDER = RULES.match(/```bash\n(G=[\s\S]*?)```/)[1];
function repo(prepare) {
  const { env, home, cleanup } = isolatedGitEnv();
  after(cleanup);
  for (const name of ['CLAUDE_CODE_SESSION_ID', 'CODEX_THREAD_ID', 'CLAUDE_CONFIG_DIR', 'CODEX_HOME']) delete env[name];
  const dir = path.join(home, 'repo');
  fs.mkdirSync(dir);
  execFileSync('git', ['init', '-q', '-b', 'feat/x', dir], { env });
  if (prepare) prepare(dir);
  const made = spawnSync('sh', ['-c', FOLDER], { cwd: dir, env, encoding: 'utf8' });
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

test('where .git cannot be written, the folder is in /tmp, owner-only, and the script reads the log there', { skip: process.getuid?.() === 0 && 'root can write anywhere' }, () => {
  let git, f;
  try {
    f = repo(dir => fs.chmodSync(git = path.join(dir, '.git'), 0o500));
  } finally {
    fs.chmodSync(git, 0o700);
  }
  after(() => fs.rmSync(f.folder, { recursive: true, force: true }));
  assert.ok(f.folder.startsWith(`/tmp/devkit-requests-${process.getuid()}/`), f.folder);
  for (const dir of [f.folder, path.dirname(f.folder)]) assert.equal(fs.statSync(dir).mode & 0o777, 0o700, dir);
  const { stdout } = f.run([path.join(f.folder, 'x.md')]);
  assert.match(stdout, /REQ-2 · open · must do by Friday/);
  assert.match(f.run([]).stdout + f.run([]).stderr, /x\.md/, 'the plain check finds it too');
});

test('two repositories never share a fallback folder, and none is named that is not private', { skip: process.getuid?.() === 0 && 'root can write anywhere' }, () => {
  const { env, home, cleanup } = isolatedGitEnv();
  after(cleanup);
  const base = path.join(home, 'fallback');
  const block = FOLDER.replaceAll('/tmp/devkit-requests-$(id -u)', base);
  assert.notEqual(block, FOLDER);
  const made = name => {
    const dir = path.join(home, name);
    fs.mkdirSync(dir, { recursive: true });
    execFileSync('git', ['init', '-q', dir], { env });
    fs.chmodSync(path.join(dir, '.git'), 0o500);
    try {
      return spawnSync('sh', ['-c', block], { cwd: dir, env, encoding: 'utf8' });
    } finally {
      fs.chmodSync(path.join(dir, '.git'), 0o700);
    }
  };
  const folders = ['work/app', 'work-app'].map(name => made(name).stdout.trim());
  assert.ok(folders.every(f => f.startsWith(`${base}/`)), folders.join(' '));
  assert.notEqual(folders[0], folders[1]);
  fs.rmSync(base, { recursive: true });
  for (const plant of [() => fs.writeFileSync(base, ''), () => { fs.rmSync(base); fs.symlinkSync(home, base); }]) {
    plant();
    const refused = made('third');
    assert.notEqual(refused.status, 0);
    assert.match(refused.stdout + refused.stderr, /STOP/);
    assert.ok(!refused.stdout.includes(base), refused.stdout);
  }
  const outside = spawnSync('sh', ['-c', block], { cwd: home, env, encoding: 'utf8' });
  assert.match(outside.stdout + outside.stderr, /STOP/, 'outside a repository');
});

test("the script reads the rules' own template: its open rows, its chat line and its ids", () => {
  const f = repo();
  const record = path.join(f.home, '.claude', 'projects', 'p', '1111.jsonl');
  fs.mkdirSync(path.dirname(record), { recursive: true });
  fs.writeFileSync(record, `${JSON.stringify({ type: 'user', uuid: 'u', timestamp: '2026-01-05T21:00:00Z', message: { content: 'hello' } })}\n`);
  const check = f.run([], { CLAUDE_CODE_SESSION_ID: '1111' });
  assert.equal(check.status, 0, check.stderr);
  assert.match(check.stdout, /hello/);
  assert.match(check.stdout, /REQ-2 · open · must do by Friday \(you\) · add an export/);
  assert.doesNotMatch(check.stdout, /REQ-1 ·/, 'a done row is closed');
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
  const { stdout } = f.run(['x.md']);
  assert.doesNotMatch(stdout, /no level/);
  assert.equal(stdout.match(/REQ-/g).length, 2 * levels.length, 'open and doing rows are open, in every level; the rest are closed');
});

// What the skills must carry for the log to work: the command, the link to the rules, and the
// place in the flow. Their wording is free.
const CHECK = '~/.config/devkit/bin/devkit-requests';

test('/implement opens the log, and checks it at each commit, before the PR and in its close', () => {
  const skill = read('skills/implement/SKILL.md');
  assert.match(section(skill, '## 0. Start'), /share\/planner\/request-log\.md/);
  assert.ok(section(skill, '## 3. Build each unit').split('\n').find(l => l.startsWith('3. **Commit**')).includes(CHECK));
  const pr = section(skill, '## 5. Open the PR');
  assert.ok(pr.indexOf("request log's check") >= 0 && pr.indexOf("request log's check") < pr.indexOf('1. **The closing commit**'));
  assert.match(pr, /`pr:` line/, 'the merge finds the log by it');
  assert.match(paragraph(skill, '**Close.**'), /request log's open rows/);
});

test('/merge-pr reads the log of its own PR before it merges, and again after', () => {
  const skill = read('skills/merge-pr/SKILL.md');
  const at = text => { const i = skill.indexOf(text); assert.ok(i >= 0, text); return i; };
  const gate = at('   **The request log.** Run');
  assert.ok(at('5. **Confirm with the user') < gate && gate < at('6. **Merge.**') && at('11. **Final state.**') < at('    **The request log.** When step 5'));
  const text = skill.slice(gate, skill.indexOf('\n', gate));
  assert.ok(text.includes(`${CHECK} "<log>"`), 'a named log is checked from any session, on any branch');
  assert.match(text, /`pr:` line/);
  assert.match(text, /share\/planner\/request-log\.md/);
});

test('/afk-merge reports the open rows and /fix-pr-review checks the log', () => {
  const afk = read('skills/afk-merge/SKILL.md');
  assert.match(section(afk, '## Final report'), /^Requests: /m);
  const print = afk.split('\n').find(l => l.includes('Print the final report.'));
  assert.ok(print.includes(`${CHECK} "<log>"`), 'a message that came after the merge is in the report');
  assert.match(afk.split('\n').find(l => l.startsWith('3. **Pre-authorized scope.**')), /request log/, 'what the user asks for during the run is in its scope');
  assert.ok(section(read('skills/fix-pr-review/SKILL.md'), '## Process').includes(CHECK));
});

test('the workflow section names the check and the rules, for the session that starts after a compaction', () => {
  const p = paragraph(read('claude/devkit-workflow.md'), '**Request log.**');
  assert.ok(p.includes(CHECK));
  assert.match(p, /~\/\.config\/devkit\/share\/planner\/request-log\.md/);
});

test('every skill that runs the check brings it, and the rules, when picked alone', () => {
  for (const skill of ['implement', 'fix-pr-review', 'merge-pr', 'afk-merge']) {
    for (const env of ['claude', 'codex', 'cursor', 'antigravity']) {
      const files = withSetupPrerequisites(getAllItems([env]).filter(i => i.src === `skills/${skill}`));
      const script = files.filter(f => f.src === 'bin/devkit-requests.mjs');
      assert.equal(script.length, 1, `${skill} for ${env}`);
      assert.equal(script[0].dest, '~/.config/devkit/bin/devkit-requests');
      assert.equal(script[0].mode, 'link');
      // fix-pr-review only adds to a log one of the others started.
      if (skill !== 'fix-pr-review') assert.ok(files.some(f => f.src === 'share/planner'), `${skill} for ${env}`);
    }
  }
  assert.ok(RULES.includes('~/.config/devkit/bin/devkit-requests\n'), 'the rules run the installed path');
});
