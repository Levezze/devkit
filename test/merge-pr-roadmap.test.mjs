// merge-pr step 11 checks a fully built slice's §0.3 row after the merge. A plan with no roadmap
// (no README at the merge commit, or a README without the planner's §0.3 table) has no row to
// update, so only a table whose row is missing or not `done` is flagged.
// Run: node --test test/merge-pr-roadmap.test.mjs
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { shells, stepBlock } from './helpers/pr-fixture.mjs';

const skill = fs.readFileSync(new URL('../skills/merge-pr/SKILL.md', import.meta.url), 'utf8');
const block = stepBlock(skill, '**Roadmap row.**', '## Mode B');
const dirs = [];
after(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });

const ROADMAP = (rows) => `# Plan\n\n## §0.2 Stories\n\n| Slice | Status |\n|---|---|\n| S1 | planned |\n\n## §0.3 Roadmap\n\n\`\`\`mermaid\nflowchart TD\n\`\`\`\n\n| Slice | Bucket | Stories | Blocked by | Status | Tracker | Published |\n|---|---|---|---|---|---|---|\n${rows}\n## §0.4 Frozen scope\n\nnone\n`;

// README is the file the plan-file block printed, or null when it said there was none.
function roadmap(sh, readme, slice) {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'merge-roadmap-')));
  dirs.push(d);
  let file = '';
  if (readme !== null) { file = path.join(d, 'README $(touch PWNED).md'); fs.writeFileSync(file, readme); }
  const args = path.join(d, 'args');
  fs.writeFileSync(args, `${file}\n${slice}\n`);
  const script = path.join(d, 'roadmap.sh');
  fs.writeFileSync(script, block.replaceAll('<args>', args));
  const res = spawnSync(sh, [script], { cwd: d, encoding: 'utf8' });
  assert.ok(!fs.existsSync(path.join(d, 'PWNED')), 'a path or slice ran as shell');
  return `${res.stdout}${res.stderr}`;
}

for (const sh of shells) {
  test(`${sh}: no README at the merge commit is no roadmap, not a stale row`, () => {
    assert.match(roadmap(sh, null, 'S1'), /^roadmap: none \(no plan README\)$/m);
  });

  test(`${sh}: a README without the planner's §0.3 table is no roadmap`, () => {
    for (const readme of ['# Plan\n\nNotes only.\n', '# Plan\n\n## §0.3 Roadmap\n\nTBD\n', '# Plan\n\n| Slice | Status |\n|---|---|\n| S1 | planned |\n']) {
      assert.match(roadmap(sh, readme, 'S1'), /^roadmap: none \(no §0\.3 table\)$/m, readme);
    }
  });

  test(`${sh}: the slice's row is read from the §0.3 table only`, () => {
    const readme = ROADMAP('| S1 | Now | US-1 | — | done | — | — |\n| [S12](slices/S12-x/slice.md) | Now | US-2 | S1 | in progress | — | — |\n');
    assert.match(roadmap(sh, readme, 'S1'), /^roadmap: S1 done$/m);
    assert.match(roadmap(sh, readme, 'S12'), /^roadmap: S12 in progress$/m);
    assert.match(roadmap(sh, readme, 'S2'), /^roadmap: S2 has no row$/m);
  });

  test(`${sh}: an escaped pipe in a cell doesn't shift the Status column`, () => {
    const readme = ROADMAP('| S1 | Now | US-1 \\| US-2 | — | done | — | — |\n');
    assert.match(roadmap(sh, readme, 'S1'), /^roadmap: S1 done$/m);
  });

  test(`${sh}: a second table under §0.3 doesn't override the roadmap row`, () => {
    const readme = `# Plan\n\n## §0.3 Roadmap\n\n| Slice | Bucket | Status |\n|---|---|---|\n| S1 | Now | in progress |\n\n| Slice | Status |\n|---|---|\n| S1 | done |\n| S2 | done |\n`;
    assert.match(roadmap(sh, readme, 'S1'), /^roadmap: S1 in progress$/m);
    assert.match(roadmap(sh, readme, 'S2'), /^roadmap: S2 has no row$/m);
  });

  // A path that looks like an awk assignment (`x=y.md`) is still read as the README.
  test(`${sh}: a README path with an = in it is read as a file`, () => {
    const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'merge-roadmap-')));
    dirs.push(d);
    fs.writeFileSync(path.join(d, 'x=y.md'), ROADMAP('| S1 | Now | US-1 | — | done | — | — |\n'));
    fs.writeFileSync(path.join(d, 'args'), 'x=y.md\nS1\n');
    fs.writeFileSync(path.join(d, 'roadmap.sh'), block.replaceAll('<args>', path.join(d, 'args')));
    const res = spawnSync(sh, [path.join(d, 'roadmap.sh')], { cwd: d, encoding: 'utf8', input: '', timeout: 10000 });
    assert.match(`${res.stdout}${res.stderr}`, /^roadmap: S1 done$/m);
  });

  test(`${sh}: a slice ID that isn't S<n> stops, and is never run`, () => {
    for (const slice of ['S1$(touch PWNED)', 'S1 ', '', '../S1']) {
      assert.match(roadmap(sh, ROADMAP('| S1 | Now | US-1 | — | done | — | — |\n'), slice), /^STOP: not a slice ID/m, slice);
    }
  });
}

test('step 11 flags only a row that is missing or not done, never a plan with no roadmap', () => {
  const step = skill.slice(skill.indexOf('11. **Final state.**'), skill.indexOf('## Mode B'));
  assert.match(step, /`roadmap: none/);
  assert.match(step, /has no row/);
});
