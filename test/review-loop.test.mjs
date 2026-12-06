import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// The review loop is policy that agents follow: a thorough first review, then short re-reviews
// that fail only on serious issues, a merge on a re-review pass, one follow-up issue for what is
// left, and the user at five rounds. These pin that wording where each skill states it.
const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const rubric = read('skills/adversarial-reviewer/SKILL.md');
const review = read('skills/pr-review/SKILL.md');
const fix = read('skills/fix-pr-review/SKILL.md');
const afk = read('skills/afk-merge/SKILL.md');
const merge = read('skills/merge-pr/SKILL.md');

const section = (doc, heading) => {
  const start = doc.indexOf(heading);
  assert.ok(start >= 0, `has ${heading}`);
  const next = doc.indexOf('\n## ', start + heading.length);
  return doc.slice(start, next < 0 ? undefined : next);
};

test('the rubric defines a re-review: re-check the previous findings first, then the delta', () => {
  const rr = section(rubric, '## Re-review');
  assert.match(rr, /previous review/i);
  assert.match(rr, /still unfixed/i, 'unfixed findings stay in the review');
  assert.ok(rr.search(/still unfixed/i) < rr.search(/only these fail/i), 'the re-check comes before the delta rule');
  assert.match(rr, /git diff <sha>\.\.<head>|since the previous review/i);
});

test('a re-review fails only on the serious list; the rest is Minor and never fails', () => {
  const rr = section(rubric, '## Re-review');
  for (const item of [/user story/i, /intent/i, /real bug/i, /security/i, /data loss/i, /red CI/i, /exported contract/i, /nothing calls it yet/i]) {
    assert.match(rr, item);
  }
  assert.match(rr, /Minor \(deferrable\):/);
  assert.match(rr, /never fail/i);
  const verdict = rubric.slice(rubric.indexOf('**Blocker questions.**'));
  assert.match(verdict, /re-review/i, 'the verdict rule points at the re-review exception');
});

test('pr-review finds the previous review the way merge-pr does, and skips a shortfall', () => {
  const rr = section(review, '## Re-reviews');
  assert.match(rr, /Full review:/);
  assert.match(rr, /review-findings-file/);
  assert.match(rr, /peer shortfall/);
  assert.match(rr, /ancestor/);
  assert.match(rr, /unchanged/i, 'an unchanged head is not a new round');
});

test('pr-review tells every reviewer the range, overriding the launch line', () => {
  const rr = section(review, '## Re-reviews');
  assert.match(rr, /rubric\.md/);
  assert.match(rr, /instead of the full PR range/);
  assert.match(rr, /previous\.md/);
});

test('only a first review is told the PR is guilty until proven innocent', () => {
  const audit = review.slice(review.indexOf('8. **Own audit.**'), review.indexOf('9. **Peer results.**'));
  assert.match(audit, /first review[^.]*guilty until proven innocent/i);
  assert.doesNotMatch(section(review, '## Re-reviews'), /guilty/);
});

test('pr-review output carries the round and the deferrable minor items', () => {
  const out = section(review, '## Output');
  assert.match(out, /^Round: /m);
  assert.match(out, /^Minor \(deferrable\):/m);
  const synth = review.slice(review.indexOf('11. **Synthesize.**'), review.indexOf('### Resuming'));
  assert.match(synth, /Minor \(deferrable\)/, 'synthesis says Minor items do not fail');
});

test('pr-review sends the user the situation at round 5', () => {
  const rr = section(review, '## Re-reviews');
  assert.match(rr, /round 5/i);
  assert.match(rr, /redesign/i);
});

test('fix-pr-review fixes everything on a first review and may defer on a re-review', () => {
  assert.match(fix, /first review[^.]*small/i);
  const defer = section(fix, '## Re-reviews');
  assert.match(defer, /defer/i);
  assert.match(defer, /cheap/i);
  assert.match(defer, /the more rounds/i);
  assert.match(defer, /next review re-checks/i, 'the next review keeps deferred items, nothing else records them');
});

test('afk-merge merges on a re-review pass, with no fresh pass and a cap of 5', () => {
  assert.match(afk, /CYCLE_CAP = 5/);
  assert.doesNotMatch(afk, /CYCLE_CAP = 3/);
  assert.doesNotMatch(afk, /fresh.pass/i);
  const loop = afk.slice(afk.indexOf('### Step 2'), afk.indexOf('### Step 3'));
  assert.match(loop, /re-review[^\n]*PASS[^\n]*merge|PASS[^\n]*re-review[^\n]*merge/i);
});

test('afk-merge escalates with what keeps coming back, the options and a recommendation', () => {
  const loop = afk.slice(afk.indexOf('### Step 2'), afk.indexOf('### Step 3'));
  assert.match(loop, /keeps coming back/i);
  assert.match(loop, /redesign/i);
  assert.match(loop, /recommendation/i);
  assert.match(loop, /shrinking/i, 'it stops sooner when serious findings stall');
});

test('merge-pr files the leftovers as one public-safe follow-up issue', () => {
  assert.match(merge, /Follow-ups from #/);
  const step = merge.slice(merge.indexOf('Follow-ups from #') - 2000, merge.indexOf('Follow-ups from #') + 2000);
  assert.match(step, /Minor \(deferrable\):/);
  assert.match(step, /neutral/i);
  assert.match(step, /no URL/i);
  assert.match(step, /final report/i, 'no GitHub repo falls back to the report');
});
