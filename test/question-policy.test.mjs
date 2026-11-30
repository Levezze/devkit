import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// Questions are policy that agents follow, so these pin the policy's wording where every skill
// that applies it can find it: the definition, the verdict rule and the override.
const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const rubric = read('skills/adversarial-reviewer/SKILL.md');
const review = read('skills/pr-review/SKILL.md');
const afk = read('skills/afk-merge/SKILL.md');
const merge = read('skills/merge-pr/SKILL.md');
const readme = read('README.md');
const OVERRIDE_LINE = 'Questions: do not block merge';

test('the rubric marks every question blocker: true|false, intent first', () => {
  assert.match(rubric, /blocker: true\|false/);
  const def = rubric.slice(rubric.indexOf('**Blocker questions.**'));
  assert.ok(rubric.includes('**Blocker questions.**'), 'the rubric defines blocker questions');
  assert.ok(def.indexOf('intent') < def.indexOf('polish'), 'intent comes first');
});

test('a blocker question fails the review unless the no-block override is set', () => {
  const verdict = review.slice(review.indexOf('11. **Synthesize.**'), review.indexOf('### Resuming'));
  assert.match(verdict, /blocker question/);
  assert.match(verdict, /no-block override/);
  for (const doc of [review, afk, readme]) {
    assert.ok(doc.includes(OVERRIDE_LINE), 'documents the plan line');
    assert.ok(doc.includes('--no-question-block'), 'documents the argument');
  }
});

test('afk-merge keeps the override across a compact, in its authorizations', () => {
  const state = afk.slice(afk.indexOf('authorizations:'), afk.indexOf('state:'));
  assert.match(state, /question-block:/);
  assert.match(afk, /decisions I made without you/i);
});

test('merge-pr no longer parses questions, and lists them after the merge', () => {
  const gate = merge.slice(merge.indexOf('**Review passed on this head.**'), merge.indexOf('4. **Local production-build gate'));
  assert.doesNotMatch(gate, /answered|Questions for the human section/);
  assert.match(merge, /non-blocking questions/);
});

test('the carry-forward machinery is gone', () => {
  for (const doc of [review, afk, merge, read('skills/fix-pr-review/SKILL.md')]) {
    assert.doesNotMatch(doc, /- answered:|answer:` line|carry(ing)? forward/i);
  }
});
