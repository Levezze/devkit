import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { shells, stepBlock } from './helpers/pr-fixture.mjs';

// discussion-doc owns how discussion documents are written and cited. Agents follow it as prose,
// so these pin the rules where the skill states them, the pointers that make other skills defer
// to it, and that its per-section date line leaves the planner's mechanical readers working.
const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const skill = read('skills/discussion-doc/SKILL.md');
const template = read('skills/discussion-doc/template.md');

test('the skill can be invoked on its own, with one level and no plan', () => {
  assert.match(skill, /^name: discussion-doc$/m);
  assert.match(skill, /^description: .*write.* up/im);
  assert.match(skill, /single level|one level/i);
  assert.match(skill, /no plan/i);
});

test('an index is the document key, then the section, and is never renumbered', () => {
  assert.match(skill, /2a\.3/);
  assert.match(skill, /letter/i, 'a letter tells siblings at one level apart');
  assert.match(skill, /`0`/, 'a level added above takes 0');
  assert.match(skill, /never renumber/i);
  assert.match(skill, /\(removed/);
});

test('documents link up and down, across repos too', () => {
  assert.match(template, /^Up: /m);
  assert.match(template, /^Down: /m);
  assert.match(skill, /<repo>:<path>/);
});

test('every document and every section carries its last-updated date, below the heading', () => {
  assert.match(template, /^Updated: /m);
  assert.match(template, /^## 1\.1 .*\n\*updated \d{4}-\d{2}-\d{2}\*/m);
  assert.match(skill, /never in the heading/i);
});

test('readable by default: mermaid with a plain-text line, path:line instead of pasted code', () => {
  assert.match(skill, /mermaid/);
  assert.match(skill, /(do|does)(n't| not) render mermaid/i);
  assert.match(skill, /`path:line`/);
});

test('the chat cites the index and quotes the lines it means', () => {
  const chat = skill.slice(skill.indexOf('## In the conversation'));
  assert.ok(chat.length > 30, 'has an In the conversation section');
  assert.match(chat, /quote/i);
  assert.match(chat, /index/i);
});

test('the planners and the other skills defer to discussion-doc', () => {
  for (const p of [
    'share/planner/numbering.md',
    'share/planner/plan-folder.md',
    'share/planner/rounds.md',
    'skills/plan-implementation/SKILL.md',
    'skills/plan-feature/SKILL.md',
    'skills/pseudocode/SKILL.md',
    'skills/grilling/SKILL.md',
    'skills/diagnosing-bugs/SKILL.md',
  ]) assert.match(read(p), /discussion-doc/, `${p} points at discussion-doc`);
  assert.match(read('share/planner/numbering.md'), /never renumbered/i, 'the planner keeps its § numbers');
});

test('docs: none writes the documents to a local file instead of pasting them into the chat', () => {
  const where = read('share/planner/plan-folder.md');
  assert.doesNotMatch(where, /show each document \(maps included\) in full in the conversation/);
  assert.match(where, /`none`[^\n]*local/);
});

// D-6: a date line under a heading must not hide the tables the planner's readers parse.
const dated = (doc) => doc.replace(/^(## §0\.[34] .*)$/gm, '$1\n*updated 2026-12-07*');
const dirs = [];
after(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });
const tmp = (prefix) => { const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix))); dirs.push(d); return d; };

const frozen = stepBlock(read('skills/implement/SKILL.md'), '**Frozen scope (D-10).**', '**Status.**');
const roadmapBlock = stepBlock(read('skills/merge-pr/SKILL.md'), '**Roadmap row.**', '## Mode B');
const README = dated('# Plan\n\n## §0.3 Roadmap\n\n| Slice | Bucket | Stories | Blocked by | Status | Tracker | Published |\n|---|---|---|---|---|---|---|\n| S1 | Now | US-1 | — | done | | |\n\n## §0.4 Frozen scope\n\n| ID | Not before | Why |\n|---|---|---|\n| S2 | 2999-01-01 | later |\n\n## §0.5 Decisions\n');

for (const sh of shells) {
  test(`${sh}: implement still reads §0.4 with a date line under its heading`, () => {
    const d = tmp('dd-frozen-');
    fs.writeFileSync(path.join(d, 'README.md'), README);
    fs.writeFileSync(path.join(d, 'frozen.sh'), frozen);
    const r = spawnSync(sh, ['frozen.sh'], { cwd: d, encoding: 'utf8', env: { ...process.env, IMPLEMENT_TODAY: '2026-12-07' } });
    assert.match(`${r.stdout}${r.stderr}`, /^frozen: S2 until 2999-01-01$/m);
  });

  test(`${sh}: merge-pr still reads the §0.3 row with a date line under its heading`, () => {
    const d = tmp('dd-roadmap-');
    const file = path.join(d, 'README.md');
    fs.writeFileSync(file, README);
    const args = path.join(d, 'args');
    fs.writeFileSync(args, `${file}\nS1\n`);
    fs.writeFileSync(path.join(d, 'roadmap.sh'), roadmapBlock.replaceAll('<args>', args));
    const r = spawnSync(sh, [path.join(d, 'roadmap.sh')], { cwd: d, encoding: 'utf8' });
    assert.match(`${r.stdout}${r.stderr}`, /^roadmap: S1 done$/m);
  });
}
