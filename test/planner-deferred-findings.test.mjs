import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// The planners are policy that agents follow. Each test pins one clause from issue #40 inside the
// step that must carry it, so moving or dropping the clause fails here.
const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const section = (text, start, end) => {
  const from = text.indexOf(start);
  assert.ok(from >= 0, `missing section start: ${start}`);
  const to = end ? text.indexOf(end, from + start.length) : text.length;
  assert.ok(to > from, `missing section end: ${end}`);
  return text.slice(from, to);
};

const planImpl = read('skills/plan-implementation/SKILL.md');
const planFeature = read('skills/plan-feature/SKILL.md');
const prdToIssues = read('skills/prd-to-issues/SKILL.md');
const opening = read('share/planner/opening.md');

test('moving a story rechecks the blockers of the slices that depend on it', () => {
  const step = section(planImpl, '## 4. PRD and slice delta', '## 5. Views');
  const slices = section(step, '2. **Slices.**', '3. **Owners.**');
  assert.match(slices, /\*Blocked by\*/, 'names the Blocked by field');
  assert.match(slices, /depend/, 'rechecks the dependent slices');
  for (const where of ['slice.md', 'roadmap row', 'diagram']) assert.ok(slices.includes(where), `reconciles ${where}`);
  assert.match(slices, /a D\b/, 'a Blocked by change is a D (roadmap.md)');
});

test('from-plan publishing skips unpublished dropped slices and cancels published ones', () => {
  const mode = section(prdToIssues, '- **From a plan**', '\n\n');
  assert.match(mode, /`dropped`/);
  assert.match(mode, /cancellation update/, 'a dropped slice with an issue gets a cancellation update');
  assert.match(mode, /`Published:`/, 'detects an existing issue as publishing.md does');
  assert.match(mode, /\*Updating\*/, 'updates the view in place');
});

test('plan-feature publish step handles docs: none before the from-plan file checks', () => {
  const step = section(planFeature, '## 5. Publish', '## 6. Tracking');
  assert.match(step, /`docs: none`/);
  assert.match(step, /devkit-config publish/, 'looks up publish first');
  assert.match(step, /skip/i, 'skips the modes when publishing is off');
  assert.match(step, /where to save/, 'asks where to save only what publishing needs');
});

test('standalone prd-to-issues gives a pasted PRD a real parent before writing slices', () => {
  const step = section(prdToIssues, '### 1. Locate the PRD', '### 2.');
  const parent = step.slice(step.indexOf('The slices go in'));
  assert.match(parent, /pasted/, 'covers a pasted or in-conversation PRD');
  assert.match(parent, /`prd\.md`/, 'saves it as the parent prd.md');
  assert.match(parent, /durable/, 'or takes a durable parent link');
  assert.match(parent, /Never in a plan file/);
});

test('a planner switch after the card rechecks size, walk scope and the estimate buffer', () => {
  const sw = section(opening, '### Switching planners', '## 3. Intent grill');
  const first = sw.slice(sw.indexOf('1. '), sw.indexOf('\n2. '));
  assert.match(first, /size/, 'rechecks size');
  assert.match(first, /\*Walk\*/, 'rechecks walkthrough scope');
  assert.match(first, /buffer/, 'rechecks the estimate buffer');
  assert.match(first, /user (set|edited|chose)/, 'keeps explicit user overrides');
});
