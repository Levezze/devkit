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
  assert.ok(at >= 0, 'the ban is in the paragraph');
  assert.match(p.slice(0, at), /\.\s$/, 'the ban opens its own sentence, so no condition comes before it');
  const colon = p.indexOf(':', at);
  assert.ok(colon > at, 'the ban ends at a colon');
  const ban = p.slice(at, colon);
  assert.doesNotMatch(ban, /\bwhen\b|\bif\b/i, 'the ban itself holds no condition');
  assert.match(ban, /`-n auto`/);
  assert.match(p, /pass a fixed worker count, at most half the cores/);
  assert.match(p, /A check that takes no worker count follows the rest of this rule/, 'a build or typecheck has no worker flag');
});

test('heavy work: busy has a concrete test, and a busy machine gets 1–2 workers', () => {
  const p = paragraph();
  assert.match(p, /1–2 \(`-n 2`, `--maxWorkers=2`, `--test-concurrency=2`\) when the machine is busy/);
  const busy = sentence(p, 'Busy means');
  assert.match(busy, /load average above the core count/);
  assert.match(busy, /on macOS `sysctl -n vm\.loadavg hw\.ncpu`, `uptime` and `nproc` elsewhere/, 'each load reading names its platform: macOS has no nproc');
  assert.match(busy, /memory pressure above normal/);
  assert.match(busy, /`sysctl -n kern\.memorystatus_vm_pressure_level` prints 1 when normal/, 'a check that reports a level');
  assert.match(busy, /on Linux `some avg10` in `\/proc\/pressure\/memory` is 0 when normal/, 'the memory half has a reading off macOS too');
  assert.match(busy, /with neither, the load alone decides/, 'a machine with no memory reading still has a test');
  assert.doesNotMatch(p, /`memory_pressure`/, 'that tool applies pressure, and its bare output names no level');
});

test('heavy work: the full suite runs at every gate; only same-commit, clean-tree repeats are skipped', () => {
  const p = paragraph();
  assert.match(p, /Iterate on targeted tests/);
  assert.match(p, /once per commit at each gate \(opening the PR, each fix round\)/, 'a fix round is a gate of its own');
  assert.match(p, /never skipped/);
  assert.match(p, /At the merge, green CI on the reviewed commit is that commit's result/, 'the merge does not re-run a tested commit');
  assert.match(p, /same commit and a clean tree/);
  assert.match(p, /or start a second run of one your session already has going/);
  assert.doesNotMatch(p, /pgrep/, 'a command line cannot tell which worktree a run belongs to');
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
  const keep = sentence(p, 'keeps running');
  assert.match(keep, /a skill hands on, or the user asked for/);
  assert.match(keep, /a fixer, a peer, a poll, a dev server/);
  assert.doesNotMatch(p, /Stop the background jobs you started/, 'the unscoped rule would kill a fixer or a poll');
});

test('heavy work: the rule names no tracker, URL, remote or home path', () => {
  const p = paragraph();
  assert.doesNotMatch(p, /\b(jira|notion|asana)\b/i, 'no tracker');
  assert.doesNotMatch(p, /\bLinear\b/, 'no tracker; case-sensitive, since "linear" is also an ordinary word');
  assert.doesNotMatch(p, /https?:\/\/|git@|[\w-]+\/[\w-]+\.git\b/, 'no URL or remote');
  assert.doesNotMatch(p, /\/Users\/|\/home\/|~\//, 'no home path');
});

test('heavy work: npm test follows the rule, with a fixed worker count', () => {
  const { scripts } = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const runs = scripts.test.split('&&').filter(c => /\bnode --test\b/.test(c));
  assert.ok(runs.length > 0, 'npm test runs the node test runner');
  for (const run of runs) {
    // Node reads its own flags only before the first file, so a cap after the files caps nothing.
    const cap = run.match(/^\s*node --test --test-concurrency=(\d+)\s/);
    assert.ok(cap, `a fixed cap comes before the files: ${run}`);
    assert.ok(Number(cap[1]) >= 1 && Number(cap[1]) <= 4, 'at most half the cores of an 8-core machine');
  }
});

test('heavy work: the README gives a busy machine a way to run the same tests on two workers', () => {
  const { scripts } = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  assert.ok(readme.includes(scripts.test.replace(/--test-concurrency=\d+/, '--test-concurrency=2')), 'the same command and files, with fewer workers');
});
