import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';

const peers = fs.readFileSync(new URL('../skills/pr-review/PEERS.md', import.meta.url), 'utf8');

// The documented check, run as the shell runs it, so the doc and the test can't drift apart.
function verdictCheck() {
  const m = peers.match(/^grep -q -E '([^']+)' "\$f" \|\| echo "dead: no verdict line"$/m);
  assert.ok(m, 'PEERS.md has a verdict grep');
  return m[1];
}

function matches(line) {
  return spawnSync('grep', ['-q', '-E', verdictCheck()], { input: `${line}\n` }).status === 0;
}

test('the verdict check accepts a bare verdict and the rubric form with a basis', () => {
  for (const line of [
    'Verdict: PASS',
    '**Verdict:** FAIL',
    '## Verdict: PASS.',
    'Verdict: PASS — no blocking findings',
    'Verdict: FAIL - two P1s in the resolver',
    '**Verdict:** **FAIL** — see P1',
  ]) assert.ok(matches(line), line);
});

test('the verdict check rejects the unfilled template and near misses', () => {
  for (const line of [
    'Verdict: PASS | FAIL',
    'Verdict: PASS | FAIL — <basis in one line>',
    'Verdict: FAILED',
    'Verdict: PASSABLE',
    'Verdict: PASS -',
    'Verdict: PASS—glued',
  ]) assert.ok(!matches(line), line);
});

test('every launch line puts the exit sentinel on a line of its own', () => {
  const launches = peers.split('\n').filter((l) => l.includes('devkit-exit:') && l.includes('>> "<output-file>"'));
  assert.ok(launches.length >= 2, 'codex and agy launch lines');
  for (const l of launches) assert.match(l, /; printf '\\ndevkit-exit: %s\\n' "\$\?" >> "<output-file>"$/);
});
