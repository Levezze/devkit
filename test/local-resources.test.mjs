// The devkit workflow block is what every agent loads at session start, so the rule for heavy
// local work lives there: several sessions share one machine, and each picking its own fan-out
// drove a 14-core Mac to 0% idle and 7 GB of swap.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WORKFLOW = fs.readFileSync(path.join(ROOT, 'claude', 'devkit-workflow.md'), 'utf8');

const paragraph = () => {
  const start = WORKFLOW.indexOf('**Heavy local work.**');
  assert.ok(start >= 0, 'the workflow block has a **Heavy local work.** paragraph');
  const end = WORKFLOW.indexOf('\n\n', start);
  return end < 0 ? WORKFLOW.slice(start) : WORKFLOW.slice(start, end);
};

test('heavy work: check the load first and cap workers when the machine is busy', () => {
  const p = paragraph();
  assert.match(p, /vm\.loadavg|memory_pressure/, 'names how to read the load');
  assert.match(p, /1–2 workers/, 'caps workers when busy');
  assert.match(p, /never `-n auto`/, 'rules out unbounded fan-out');
});

test('heavy work: required verification is scheduled, never skipped', () => {
  const p = paragraph();
  assert.match(p, /targeted tests/);
  assert.match(p, /full suite once/);
  assert.match(p, /never skipped/);
});

test('heavy work: no duplicate runs, background yields, own jobs cleaned up', () => {
  const p = paragraph();
  assert.match(p, /same commit/, 'no re-run of a result already in for the same commit');
  assert.match(p, /already running/, 'no second copy of a running job');
  assert.match(p, /taskpolicy -b/, 'background runs at low priority on macOS');
  assert.match(p, /nice/, 'and elsewhere');
  assert.match(p, /before ending a turn/, 'stops its own background jobs');
});

test('heavy work: the rule is generic, with no project or tracker named', () => {
  assert.doesNotMatch(paragraph(), /jira|aevark|pnpm|vitest --/i);
});
