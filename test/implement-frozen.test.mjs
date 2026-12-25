import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runSkillScript, script, shells } from './helpers/scripts.mjs';

// implement reads README §0.4 Frozen scope mechanically (plan-feature/roadmap.md fixes its shape)
// and never builds a row whose Not before date is still ahead (D-10).
const FROZEN = script('skills/implement/scripts/frozen.sh');
const dirs = [];
after(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });

// The check reads IMPLEMENT_TODAY when it is set, so every case runs on a fixed day.
const TODAY = '2026-11-30';

function run(sh, readme, today = TODAY) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'implement-frozen-'));
  dirs.push(d);
  if (readme !== undefined) fs.writeFileSync(path.join(d, 'README.md'), readme);
  return { out: runSkillScript(sh, FROZEN, [d], { cwd: os.tmpdir(), env: { ...process.env, IMPLEMENT_TODAY: today } }), d };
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
    assert.doesNotMatch(out, /no frozen-scope table/, out);
    assert.match(out, /^frozen check done$/m, out);
  });

  test(`${sh}: a missing README stops the check`, () => {
    const { out } = run(sh, undefined);
    assert.match(out, /^STOP: /m, out);
    assert.doesNotMatch(out, /frozen check done/, out);
  });

  test(`${sh}: without a plan folder, or with one that isn't there, the check stops`, () => {
    for (const args of [[], [''], [path.join(os.tmpdir(), 'implement-no-such-folder')]]) {
      const out = runSkillScript(sh, FROZEN, args, { cwd: os.tmpdir(), env: { ...process.env, IMPLEMENT_TODAY: TODAY } });
      assert.match(out, /^STOP: no such plan folder$/m, out);
      assert.doesNotMatch(out, /frozen check done/, out);
    }
  });

  test(`${sh}: a row dated today is buildable`, () => {
    const { out } = run(sh, plan(`| S6 | ${TODAY} | ships today |\n| S14 | 2026-12-01 | tomorrow |\n`));
    assert.doesNotMatch(out, /S6/, out);
    assert.match(out, /^frozen: S14 until 2026-12-01$/m, out);
  });

  test(`${sh}: IMPLEMENT_TODAY sets the day the check runs on`, () => {
    const rows = plan('| S4 | 2999-02-01 | x |\n');
    assert.match(run(sh, rows, '2999-01-31').out, /^frozen: S4 until 2999-02-01$/m);
    assert.doesNotMatch(run(sh, rows, '2999-02-01').out, /S4/);
  });

  test(`${sh}: a malformed IMPLEMENT_TODAY stops the check instead of unfreezing rows`, () => {
    for (const bad of ['zzz', '2026-02-30']) {
      const { out } = run(sh, plan('| S4 | 2999-02-01 | x |\n'), bad);
      assert.match(out, /^STOP: /m, out);
      assert.doesNotMatch(out, /frozen check done/, out);
    }
  });

  test(`${sh}: an impossible calendar date counts as frozen`, () => {
    const { out } = run(sh, plan('| S7 | 2026-02-30 | x |\n| S8 | 2026-00-01 | x |\n| S10 | 2026-13-01 | x |\n| S11 | 2026-04-31 | x |\n| S12 | 2027-02-29 | x |\n| S13 | 2028-02-29 | leap day |\n| S15 | 2100-02-29 | century |\n| S16 | 2400-02-29 | quadricentennial |\n'));
    for (const [id, d] of [['S7', '2026-02-30'], ['S8', '2026-00-01'], ['S10', '2026-13-01'], ['S11', '2026-04-31'], ['S12', '2027-02-29'], ['S15', '2100-02-29']]) {
      assert.match(out, new RegExp(`^frozen: ${id} \\(unreadable date: ${d}\\)$`, 'm'), out);
    }
    assert.match(out, /^frozen: S13 until 2028-02-29$/m, out);
    assert.match(out, /^frozen: S16 until 2400-02-29$/m, out);
  });

  test(`${sh}: a §0.4 that is not the planner's frozen-scope table is ignored`, () => {
    const { out } = run(sh, '# Plan\n\n## §0.4 Modules (one PR each)\n\n| ID | Module | Depends on | Status |\n|---|---|---|---|\n| A | resolver | — | merged |\n\n## §0.5 Roadmap\n');
    assert.doesNotMatch(out, /^frozen:/m, out);
    assert.match(out, /^no frozen-scope table$/m, out);
    assert.match(out, /^frozen check done$/m, out);
  });

  test(`${sh}: a hostile ID is printed, never run`, () => {
    const { out, d } = run(sh, plan('| S$(touch PWNED) | 2999-01-01 | x |\n'));
    assert.match(out, /frozen: S\$\(touch PWNED\) until 2999-01-01/, out);
    assert.ok(!fs.existsSync(path.join(d, 'PWNED')));
  });
}
