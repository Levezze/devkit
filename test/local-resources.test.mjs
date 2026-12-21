// The devkit workflow block is what every agent loads at session start, so the rule for heavy
// local work lives there: several sessions share one machine, and when each picks its own
// fan-out, simultaneous test runs can exhaust its CPU and memory.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WORKFLOW = fs.readFileSync(path.join(ROOT, 'claude', 'devkit-workflow.md'), 'utf8').replace(/\r\n/g, '\n');

// The paragraph runs from its bold label to the next bold label that starts a paragraph.
const paragraph = () => {
  const start = WORKFLOW.indexOf('**Heavy local work.**');
  assert.ok(start >= 0, 'the workflow block has a **Heavy local work.** paragraph');
  const end = WORKFLOW.indexOf('\n\n**', start);
  assert.ok(end > start, 'another paragraph follows it, so its end is known');
  return WORKFLOW.slice(start, end);
};
const sentence = (p, words) => p.split(/(?<=\.)\s+/).find(s => s.includes(words)) ?? '';

test('heavy work: unbounded fan-out is never allowed, busy or not', () => {
  const p = paragraph();
  const at = p.indexOf('Never give one unbounded fan-out');
  assert.ok(at >= 0, 'the ban opens its own sentence');
  const ban = p.slice(at, p.indexOf(':', at));
  assert.doesNotMatch(ban, /\bwhen\b|\bif\b/i, 'the ban itself holds no condition');
  assert.match(ban, /`-n auto`/);
  assert.match(p, /pass a fixed worker count, at most half the cores/);
});

test('heavy work: busy has a concrete test, and a busy machine gets 1–2 workers', () => {
  const p = paragraph();
  assert.match(p, /1–2 \(`-n 2`, `--maxWorkers=2`, `--test-concurrency=2`\) when the machine is busy/);
  const busy = sentence(p, 'Busy means');
  assert.match(busy, /load average above the core count/);
  assert.match(busy, /`uptime`/, 'a portable way to read the load');
  assert.match(busy, /memory pressure/);
});

test('heavy work: the full suite runs at every gate; only same-commit, clean-tree repeats are skipped', () => {
  const p = paragraph();
  assert.match(p, /once per commit at each gate/);
  assert.match(p, /each fix round/, 'a fix round is a gate of its own');
  assert.match(p, /never skipped/);
  assert.match(p, /same commit and a clean tree/);
  assert.match(p, /already running for this worktree \(`pgrep -fl`/);
});

test('heavy work: background sessions lower their priority without starving the job', () => {
  const p = paragraph();
  assert.match(p, /`taskpolicy -c utility` on macOS, `nice` elsewhere/);
  assert.doesNotMatch(p, /taskpolicy -b/, 'the background clamp throttles disk I/O and can stall a gate');
  assert.match(p, /yields the CPU to interactive sessions/);
});

test('heavy work: cleanup covers idle heavy jobs, never work a skill hands on', () => {
  const p = paragraph();
  assert.match(p, /stop the heavy jobs you started that nothing still waits on/);
  assert.match(sentence(p, 'keeps running'), /a fixer, a peer, a poll, a dev server/);
  assert.doesNotMatch(p, /Stop the background jobs you started/, 'the unscoped rule would kill a fixer or a poll');
});

test('heavy work: the rule names no project, tracker or repository', () => {
  const p = paragraph();
  assert.doesNotMatch(p, /\b(jira|linear|notion|asana)\b/i, 'no tracker');
  assert.doesNotMatch(p, /https?:\/\/|[\w-]+\/[\w-]+\.git\b/, 'no repository or URL');
});
