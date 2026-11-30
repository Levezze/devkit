import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { shells, stepBlock } from './helpers/pr-fixture.mjs';

// implement reads README §0.4 Frozen scope mechanically (plan-feature/roadmap.md fixes its shape)
// and never builds a row whose Not before date is still ahead (D-10).
const skill = fs.readFileSync(new URL('../skills/implement/SKILL.md', import.meta.url), 'utf8');
const block = stepBlock(skill, '**Frozen scope (D-10).**', '**Status.**');
const dirs = [];
after(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });

function run(sh, readme) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'implement-frozen-'));
  dirs.push(d);
  if (readme !== undefined) fs.writeFileSync(path.join(d, 'README.md'), readme);
  fs.writeFileSync(path.join(d, 'frozen.sh'), block);
  const r = spawnSync(sh, ['frozen.sh'], { cwd: d, encoding: 'utf8' });
  return { out: `${r.stdout}${r.stderr}`, d };
}

const plan = (rows) => `# Plan\n\n## §0.3 Roadmap\n\n| ID | Not before | Why |\n|---|---|---|\n| S9 | 2999-01-01 | not frozen scope, another table |\n\n## §0.4 Frozen scope\n\nIn scope, but not to be built before its date.\n\n| ID | Not before | Why |\n|---|---|---|\n${rows}\n## §0.5 Decisions\n\n| ID | Decision | Argued in | Date |\n|---|---|---|---|\n| D-1 | 2999-01-01 | §0.2 | |\n`;

for (const sh of shells) {
  test(`${sh}: a row dated in the future is frozen, a past one is buildable`, () => {
    const { out } = run(sh, plan('| S4 | 2999-02-01 | partner API goes live then |\n| US-7 | 2999-03-01 | embargo |\n| S2 | 2000-01-01 | contract signed |\n'));
    assert.match(out, /^frozen: S4 until 2999-02-01$/m, out);
    assert.match(out, /^frozen: US-7 until 2999-03-01$/m, out);
    assert.doesNotMatch(out, /S2|S9|D-1/, out);
    assert.match(out, /^frozen check done$/m, out);
  });

  test(`${sh}: a row whose date can't be read counts as frozen`, () => {
    const { out } = run(sh, plan('| S5 | next spring | waiting on legal |\n'));
    assert.match(out, /^frozen: S5 \(unreadable date: next spring\)$/m, out);
  });

  test(`${sh}: no §0.4 rows means nothing is frozen`, () => {
    const { out } = run(sh, plan(''));
    assert.doesNotMatch(out, /^frozen:/m, out);
    assert.match(out, /^frozen check done$/m, out);
  });

  test(`${sh}: a missing README stops the check`, () => {
    const { out } = run(sh, undefined);
    assert.match(out, /^STOP: /m, out);
    assert.doesNotMatch(out, /frozen check done/, out);
  });

  test(`${sh}: a hostile ID is printed, never run`, () => {
    const { out, d } = run(sh, plan('| S$(touch PWNED) | 2999-01-01 | x |\n'));
    assert.match(out, /frozen: S\$\(touch PWNED\) until 2999-01-01/, out);
    assert.ok(!fs.existsSync(path.join(d, 'PWNED')));
  });
}
