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

// A question can quote a machine-local rule or a private plan; a PR comment can be public.
test('the PR comment carries question ids and neutral summaries, never the question text', () => {
  const step = review.slice(review.indexOf('10. **Questions.**'), review.indexOf('11. **Synthesize.**'));
  assert.match(step, /`Q<k>`/);
  assert.match(step, /no URLs/);
  assert.match(step, /the id alone/);
  assert.match(step, /never the question text/);
  const fix = read('skills/fix-pr-review/SKILL.md');
  assert.doesNotMatch(fix, /questions stay in the PR comment/);
});

// A resume follows next-action alone, so every line that can send it to a fix round must rule
// out both hard stops; and an explicit --no-question-block is how the user lifts the second one.
test('afk-merge resume never fixes past a hard stop, and takes a rerun with --no-question-block', () => {
  const loop = afk.slice(afk.indexOf('### Step 2'), afk.indexOf('elif not actionable'));
  const toFix = loop.split('\n').filter((l) => /\/fix-pr-review|actionable = true/.test(l) && /FAIL/.test(l) && !/STOPPED/.test(l));
  assert.ok(toFix.length >= 3, toFix.join('\n'));
  for (const l of toFix) {
    assert.match(l, /peer shortfall/, l);
    assert.match(l, /blocker/, l);
  }
  const resume = afk.slice(afk.indexOf('**If both pass:**'), afk.indexOf('## Preconditions'));
  assert.match(resume, /--no-question-block/);
  assert.match(resume, /question-block: overridden/);
  assert.match(resume, /every other (grant|authorization)/);
});

// implement applies the same policy from the building side: it records questions where
// fix-pr-review does, in its format, and an AFK run writes the plan line and never stops.
test('implement records blocker questions in fix-pr-review\'s format and, AFK, writes the plan line', () => {
  const impl = read('skills/implement/SKILL.md');
  assert.match(impl, /blocker: true/);
  assert.match(impl, /fix-pr-review\/SKILL\.md/, 'points at fix-pr-review for the format');
  assert.match(impl, /assumed: <option> — <why>/);
  assert.ok(impl.includes(OVERRIDE_LINE), 'writes the plan line');
  assert.match(impl, /--no-question-block/);
  assert.match(impl, /## Assumptions & Deviations/);
  assert.match(impl, /\/afk-merge/);
});

// A later session, merge-pr --production included, finds the questions through the PR body.
test('afk-merge and merge-pr report the PR\'s Assumptions & Deviations and the plan\'s open questions', () => {
  const state = afk.slice(afk.indexOf('<!-- afk-merge run-state -->'), afk.indexOf('log:'));
  assert.match(state, /questions-file:/);
  const report = afk.slice(afk.indexOf('## Final report'), afk.indexOf('## Safety invariants'));
  assert.match(report, /Assumptions & Deviations/);
  assert.match(report, /open questions/i);
  const modeA = merge.slice(merge.indexOf('11. **Final state.**'), merge.indexOf('## Mode B'));
  const modeB = merge.slice(merge.indexOf('20. **Final report.**'), merge.indexOf('## Anti-patterns'));
  for (const step of [modeA, modeB]) {
    assert.match(step, /Assumptions & Deviations/);
    assert.match(step, /open questions/i);
  }
});

test('no skill still says the plan line is added by hand', () => {
  for (const doc of [review, afk, readme]) assert.doesNotMatch(doc, /until (then|one does),? (it is )?add(ed)? (it )?by hand/i);
});

// A partial slice ships with a Not built section; a story deferred there for frozen scope or a
// human step is reported as deferred, not as a gap that fails the review.
test('a story the PR lists as not built, frozen or needing a human, is deferred, not a failure', () => {
  for (const doc of [rubric, review]) {
    assert.match(doc, /deferred \(<reason>\)/);
    assert.match(doc, /## Not built/);
  }
});

// A unit skipped only because it depends on a frozen or human unit carries that root reason, so
// the review defers its story instead of failing a partial slice in an unattended run.
test('a story skipped through a dependency on a deferred unit is deferred too', () => {
  for (const doc of [rubric, review]) assert.match(doc, /Depends on/);
  assert.match(read('skills/implement/pr-body.md'), /\(via U<n>\.<u>\)/);
});

test('implement writes the intent, not-built, docs and questions-file parts of the PR body', () => {
  const impl = read('skills/implement/SKILL.md') + read('skills/implement/pr-body.md');
  for (const part of ['## How this meets your intent', '## Not built', 'Docs: updated', 'Docs: no impact', 'isCrossRepository', 'Questions file:']) {
    assert.ok(impl.includes(part), part);
  }
  assert.match(impl, /`external`/);
});

test('merge-pr reports a fully built slice whose plan status never reached done', () => {
  const step = merge.slice(merge.indexOf('11. **Final state.**'), merge.indexOf('## Mode B'));
  assert.match(step, /`done`/);
  assert.match(step, /Not built/);
  assert.match(step, /never commits/i);
});
