import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { afkMergeText, newRunScript } from './helpers/afk-merge.mjs';

// Questions are policy that agents follow, so these pin the policy's wording where every skill
// that applies it can find it: the definition, the verdict rule and the override.
const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const rubric = read('skills/adversarial-reviewer/SKILL.md');
const review = read('skills/pr-review/SKILL.md');
const afk = read('skills/afk-merge/SKILL.md');
const merge = read('skills/merge-pr/SKILL.md');
const planClose = read('skills/merge-pr/plan-close.md');
const production = read('skills/merge-pr/production.md');
const readme = read('README.md');
const OVERRIDE_LINE = 'Questions: do not block merge';

test('the rubric marks every question blocker: true|false, intent first', () => {
  assert.match(rubric, /blocker: true\|false/);
  const def = rubric.slice(rubric.indexOf('**Blocker questions.**'));
  assert.ok(rubric.includes('**Blocker questions.**'), 'the rubric defines blocker questions');
  assert.ok(def.indexOf('intent') < def.indexOf('polish'), 'intent comes first');
});

test('a blocker question fails the review unless the no-block override is set', () => {
  const verdict = review.slice(review.indexOf('11. **Synthesize.**'), review.indexOf('## Output'));
  assert.match(verdict, /blocker question/);
  assert.match(verdict, /no-block override/);
  for (const doc of [review, afk, readme]) {
    assert.ok(doc.includes(OVERRIDE_LINE), 'documents the plan line');
    assert.ok(doc.includes('--no-question-block'), 'documents the argument');
  }
});

test('afk-merge keeps the override across a compact, in its authorizations', () => {
  assert.match(newRunScript, /question-block: blocking \| overridden \(--no-question-block\)/);
  assert.match(afk, /while `authorizations\.question-block` says `overridden`/);
  assert.match(afk, /decisions I made without you/i);
});

test('merge-pr no longer parses questions, and lists them after the merge', () => {
  const gate = merge.slice(merge.indexOf('**Review passed on this head.**'), merge.indexOf('4. **Local production-build gate'));
  assert.doesNotMatch(gate, /answered|Questions for the human section/);
  assert.match(merge, /\*\*Non-blocking questions\*\*/);
});

test('the carry-forward machinery is gone', () => {
  for (const doc of [review, afkMergeText, merge, read('skills/fix-pr-review/SKILL.md')]) {
    assert.doesNotMatch(doc, /- answered:|answer:` line|carry(ing)? forward/i);
  }
});

// A question can quote a machine-local rule or a private plan; a PR comment can be public.
test('the PR comment carries question ids and neutral summaries, never the question text', () => {
  const step = review.slice(review.indexOf('10. **Questions.**'), review.indexOf('11. **Synthesize.**'));
  assert.match(step, /`Q<k>`/);
  assert.match(step, /no person, workspace, source or URL/);
  assert.match(step, /the id alone/);
  assert.match(step, /never the question text/);
  const fix = read('skills/fix-pr-review/SKILL.md');
  assert.doesNotMatch(fix, /questions stay in the PR comment/);
});

// A resume follows next-action alone, so every line that can send it to a fix round must rule
// out both hard stops; and an explicit --no-question-block is how the user lifts the second one.
test('afk-merge resume never fixes past a hard stop, and takes a rerun with --no-question-block', () => {
  const loop = afk.slice(afk.indexOf('### Step 2'), afk.indexOf('### Step 3'));
  const toFix = loop.split('\n').filter((l) => /\/fix-pr-review|actionable = true/.test(l) && /FAIL/.test(l) && !/STOPPED/.test(l));
  assert.ok(toFix.length >= 1, 'the next-action a resume follows');
  for (const l of toFix) {
    assert.match(l, /peer shortfall/, l);
    assert.match(l, /blocker/, l);
  }
  const resume = read('skills/afk-merge/RESUME.md');
  assert.match(resume, /--no-question-block/);
  assert.match(resume, /question-block: overridden/);
  assert.match(resume, /every other (grant|authorization)/);
});

// implement applies the same policy from the building side: it records questions where
// fix-pr-review does, in its format, and an AFK run writes the plan line and never stops.
test('implement records blocker questions in fix-pr-review\'s format and, AFK, writes the plan line', () => {
  const impl = read('skills/implement/SKILL.md') + read('skills/implement/planned-slice.md');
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
  assert.match(newRunScript, /questions-file: pending/);
  const report = afk.slice(afk.indexOf('## Final report'), afk.indexOf('## Safety invariants'));
  assert.match(report, /Assumptions & Deviations/);
  assert.match(report, /open questions/i);
  const modeA = merge.slice(merge.indexOf('11. **Final state.**'), merge.indexOf('## Mode B'));
  const modeB = production.slice(production.indexOf('20. **Final report.**'));
  for (const step of [modeA, modeB]) {
    assert.match(step, /Assumptions & Deviations/);
    assert.match(step, /open questions/i);
  }
});

test('no skill still says the plan line is added by hand', () => {
  for (const doc of [review, afkMergeText, readme]) assert.doesNotMatch(doc, /until (then|one does),? (it is )?add(ed)? (it )?by hand/i);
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
  assert.match(rubric, /Depends on/);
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
  assert.match(step, /`Slice:` line[^\n]*\[`plan-close\.md`\]\(plan-close\.md\)/, 'step 11 sends a slice there');
  assert.match(planClose, /`done`/);
  assert.match(planClose, /Not built/);
  assert.match(planClose, /Nothing here commits to the default branch/i);
});

// Round 2: resume, scoped deferral, a per-run plan line, the canonical questions path, the tracker
// at close, /pr's partial-slice mode, afk-merge's unreadable state and the slice-issue link.
const impl = () => read('skills/implement/SKILL.md') + read('skills/implement/planned-slice.md');
const body = () => read('skills/implement/pr-body.md');

test('implement resumes an in-progress slice without rebuilding its built units', () => {
  const s = impl();
  assert.match(s, /already built/);
  assert.match(s, /fresh branch off the updated default branch/);
});

test('a Not built unit defers only its own work; every buildable unit is still verified', () => {
  // The rubric owns what a Not built unit defers; pr-review's verdict step sends the reader there.
  assert.match(review, /`## Not built` counts as the rubric's \*\*Output\*\* says/);
  assert.match(rubric, /every buildable unit's acceptance checks/i);
  assert.match(rubric, /any story the unit carries/);
});

test('an interactive run removes a leftover plan line in its status commit', () => {
  const status = impl().slice(impl().indexOf('**Status.**'), impl().indexOf('## While you build'));
  assert.ok(status.includes(OVERRIDE_LINE), status);
  assert.match(status, /[Ii]nteractive/);
  assert.match(status, /remove/);
});

test('Questions file names the canonical path for a local plan, none only without one', () => {
  const b = body();
  assert.match(b, /whether or not this build asked anything/);
  assert.match(b, /`none` only for a plan-less fix/);
  for (const doc of [afk, planClose]) assert.match(doc, /no open entries/);
});

// The tracker flips to done only after the merge (merge-pr step 11), never from the closing commit.
test('the external tracker reaches done after the merge, not at the closing commit', () => {
  const close = impl().slice(impl().indexOf('## The closing commit'), impl().indexOf('## The report'));
  assert.match(close, /in review/);
  assert.match(close, /merge-pr/);
  assert.match(planClose, /views\.md/);
  assert.match(planClose, /unreachable/);
});

test('/pr keeps a caller body\'s Part of and never adds Closes for that issue', () => {
  const step = read('skills/pr/SKILL.md');
  assert.match(step, /Part of <issue>/);
  assert.match(step, /never add(s)? `Closes`/);
});

test('afk-merge records an unreadable Questions file line and reports it', () => {
  assert.match(newRunScript, /questions-file:.*unreadable/);
  assert.match(afk, /Set `questions-file:`[^\n]*`unreadable`/);
  const report = afk.slice(afk.indexOf('## Final report'), afk.indexOf('## Safety invariants'));
  assert.match(report, /unreadable/);
});

test('the PR body names the slice issue only when it is shareable', () => {
  const b = body();
  assert.match(b, /`share:`/);
  assert.match(b, /slice issue kept private/);
});

test('a resumed slice whose units are all built still opens its PR, and closes the slice', () => {
  const s = impl();
  assert.match(s, /every remaining unit is already built/);
  for (const doc of [s, body()]) assert.match(doc, /every unit of the slice, in this run or an earlier one/);
});

test('a story with one unit deferred and another built is judged on the built units', () => {
  assert.match(rubric, /partly deferred/);
});

// Round 3.
test('a Not built unit backed by §0.4 is deferred only while its row is still frozen', () => {
  assert.match(rubric, /still frozen/);
});

test('built units are recorded in the design doc inside each unit commit, and resume reads that record', () => {
  const s = impl();
  assert.match(s, /`Built:`/);
  assert.match(s, /in the unit commit itself/);
  assert.doesNotMatch(s, /unit commits \(`U<n>\.<u>` in their messages\)/);
});

test('unshipped commits are delivered; a done slice on an unmerged branch resumes at push and PR', () => {
  const s = impl();
  assert.match(s, /no unshipped commits/);
  assert.match(s, /`done` only on an unmerged feature branch/);
});

test('an open PR for the same head and base is updated, not recreated', () => {
  assert.match(impl(), /gh pr edit/);
});

test('a local plan always names its questions file, even before it exists', () => {
  assert.match(body(), /even before the file exists/);
  assert.match(body(), /`<plan>\/questions\.md`/);
});

test('implement marks the plan line it writes; an interactive run removes only a marked line', () => {
  const s = impl();
  assert.ok(s.includes('<!-- written by implement --afk -->'));
  assert.match(s, /unmarked line is the user's/);
});

// pr-review checks the PR body as well as the diff: the intent section /implement writes, and
// the Docs: line against the docs the diff makes stale. Both live in the rubric, the one file
// every reviewer (peers and sub-agent included) reads, and both land where the verdict counts.
test('the rubric checks the intent section of an /implement PR and docs drift, as smells', () => {
  const intent = rubric.slice(rubric.indexOf('### Intent'), rubric.indexOf('### Patch smell'));
  assert.match(intent, /## How this meets your intent/);
  assert.match(intent, /`Questions file:`/, 'an /implement PR is recognised by the line pr-body.md always writes');
  assert.match(intent, /[Dd]ocs drift/);
  assert.match(intent, /`Docs:`/);
  assert.match(intent, /README/);
  assert.match(intent, /CLAUDE\.md/);
  assert.match(intent, /Smells/, 'says which output category the findings land in');
  assert.match(intent, /`Docs: no impact`/, 'a tiny fix with a plausible no-impact line passes');
  for (const doc of [rubric, review]) {
    const block = doc.slice(doc.indexOf('Intent conformance:'));
    assert.match(block, /- Intent section: /);
    assert.match(block, /- Docs: /);
  }
  assert.match(readme, /How this meets your intent/);
  assert.match(readme, /docs drift/i);
});

// Round 1 of #47's review: what "covers" means for the Docs: line, an unverified outcome when no
// independent request exists, a skips value, and Not built stories that the intent section may omit.
test('the Docs: line covers drift only by naming the updated doc or a concrete out-of-scope reason', () => {
  const intent = rubric.slice(rubric.indexOf('### Intent'), rubric.indexOf('### Patch smell'));
  assert.match(intent, /covers/);
  assert.match(intent, /concrete reason/);
  assert.match(intent, /bare `Docs: no impact` passes when no doc is stale/);
  assert.match(intent, /deferred/);
  const body = read('skills/implement/pr-body.md');
  assert.match(body, /reason is optional when no doc is stale/);
});

test('a plan-less intent section with no independent request is unverified, not a finding', () => {
  for (const doc of [rubric, review]) {
    assert.match(doc, /Intent section: [^\n]*skips <US-n or D-n>/);
    assert.match(doc, /Intent section: [^\n]*unverified \(no independent request\)/);
  }
  const intent = rubric.slice(rubric.indexOf('### Intent'), rubric.indexOf('### Patch smell'));
  assert.match(intent, /unverified/);
  assert.match(intent, /not a finding/);
  assert.match(intent, /## Not built/);
  const sources = review.slice(review.indexOf('1. **Intent sources.**'), review.indexOf('2. **Project rules.**'));
  assert.match(sources, /## Request/);
});

// #44 follow-ups.
test('the PR header has its own case for a slice with no published issue', () => {
  const b = body();
  const header = b.slice(b.indexOf('Tier: <'), b.indexOf('## How this meets your intent'));
  assert.match(header, /No slice issue/, header);
  const rule = b.slice(b.indexOf('**Slice issue.**'), b.indexOf('**`Docs:`**'));
  assert.match(rule, /No slice issue/, rule);
  // A link kept private lives only in the link library, so `No slice issue` comes after all three
  // places are checked: the Published: line, the slice's key in links.local.md, an issue given.
  assert.match(rule, /`Published:` line/, rule);
  assert.match(rule, /`S<n>` key in `<plan>\/links\.local\.md`/, rule);
  assert.match(rule, /an issue you were given/, rule);
  assert.match(rule, /[Oo]nly when none of them names one, write `No slice issue`/, rule);
  assert.match(b, /references the slice issue, when it has one, as `Part of`/);
  assert.match(impl(), /A partial slice with a published issue references it as `Part of`/);
});

test('implement says how a hosted plan records built units and what to do when no unit is ready', () => {
  const s = impl();
  const step3 = s.slice(s.indexOf('3. **Commit**'), s.indexOf('4. **Checkpoint.**'));
  assert.match(step3, /run-local `Built:` record/, step3);
  assert.match(step3, /never (to|in) the hosted plan/, step3);
  const units = s.slice(s.indexOf('**Buildable units.**'), s.indexOf('**Status.**'));
  assert.match(units, /`next: stop: no unit is ready/, units);
  assert.match(units, /more than one open PR/, units);
});

test('a local plan without a planner README keeps its Built: line and questions.md; with no README at all nothing is frozen', () => {
  const s = impl();
  const load = s.slice(s.indexOf('**Find the plan.**'), s.indexOf('**Eligible.**'));
  assert.match(load, /planner plan/, load);
  assert.match(load, /local plan without a planner README/, load);
  assert.match(load, /`Built:` line/, load);
  assert.match(load, /`<plan>\/questions\.md`/, load);
  assert.match(load, /No plan files here/, load);
  const frozen = s.slice(s.indexOf('**Frozen scope (D-10).**'), s.indexOf('**Already built.**'));
  assert.match(frozen, /local plan with no `README\.md` file has no §0\.4: nothing is frozen/, frozen);
  const eligible = s.slice(s.indexOf('**Eligible.**'), s.indexOf('**Frozen scope (D-10).**'));
  assert.match(eligible, /no §0\.3/, eligible);
  assert.doesNotMatch(s, /a plan with no local README still needs/);
});
