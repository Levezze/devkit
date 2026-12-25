import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { afkMergeText, newRunScript } from './helpers/afk-merge.mjs';

// The review loop is policy that agents follow: a thorough first review, then short re-reviews
// that fail only on serious issues, a merge on a re-review pass, one follow-up issue for what is
// left, and the user at five rounds. These pin that wording where each skill states it.
const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const rubric = read('skills/adversarial-reviewer/SKILL.md');
const review = read('skills/pr-review/SKILL.md');
const reReview = read('skills/pr-review/re-review.md');
const fix = read('skills/fix-pr-review/SKILL.md');
const afk = read('skills/afk-merge/SKILL.md');
// What a stopped loop reads: the hard stops' messages and the escalation.
const stopsDoc = read('skills/afk-merge/STOPS.md');
const escalation = stopsDoc.slice(stopsDoc.indexOf('**The escalation.**'));
const merge = read('skills/merge-pr/SKILL.md');
const followups = read('skills/merge-pr/followups.md');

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
  assert.match(rr, /\[`re-review\.md`\]\(re-review\.md\)/, 'what follows once one is found');
  assert.match(reReview, /peer shortfall/);
  assert.match(reReview, /ancestor/);
  assert.match(reReview, /unchanged head is the same round/i, 'an unchanged head is not a new round');
});

test('pr-review tells every reviewer the range, overriding the launch line', () => {
  const tell = section(reReview, '## Telling every reviewer');
  assert.match(tell, /rubric\.md/);
  assert.match(tell, /instead of the full PR range/);
  assert.match(tell, /previous\.md/);
});

test('only a first review is told the PR is guilty until proven innocent', () => {
  const audit = review.slice(review.indexOf('8. **Own audit.**'), review.indexOf('9. **Security result.**'));
  assert.match(audit, /first review[^.]*guilty until proven innocent/i);
  assert.doesNotMatch(section(review, '## Re-reviews') + reReview, /guilty/);
});

test('pr-review output carries the round and the deferrable minor items', () => {
  const out = section(review, '## Output');
  assert.match(out, /^Round: /m);
  assert.match(out, /^Minor \(deferrable\):/m);
  const synth = review.slice(review.indexOf('11. **Synthesize.**'), review.indexOf('## Output'));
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
  assert.doesNotMatch(afkMergeText, /CYCLE_CAP = 3/);
  assert.doesNotMatch(afkMergeText, /fresh.pass/i);
  const loop = afk.slice(afk.indexOf('### Step 2'), afk.indexOf('### Step 3'));
  assert.match(loop, /re-review[^\n]*PASS[^\n]*merge|PASS[^\n]*re-review[^\n]*merge/i);
});

test('afk-merge escalates with what keeps coming back, the options and a recommendation', () => {
  const loop = afk.slice(afk.indexOf('### Step 2'), afk.indexOf('### Step 3'));
  assert.match(loop, /STOPS\.md, The escalation/);
  assert.match(escalation, /keeps coming back/i);
  assert.match(escalation, /redesign/i);
  assert.match(escalation, /recommendation/i);
  assert.match(loop, /shrinking/i, 'it stops sooner when serious findings stall');
});

test('merge-pr files the leftovers as one public-safe follow-up issue', () => {
  assert.match(merge, /Follow-ups from #/);
  const step = merge.slice(merge.indexOf('Follow-ups from #') - 2000, merge.indexOf('Follow-ups from #') + 2000);
  assert.match(step, /Minor \(deferrable\):/);
  assert.match(step, /neutral/i);
  assert.match(step, /no person, workspace, source or URL/i);
  assert.match(step, /No GitHub repository, or no issue possible → list them in this report/, 'no GitHub repo falls back to the report');
});

// Round 1 review of this change found the rules above held in prose but not in the steps an
// agent actually follows. These pin the steps.

test('pr-review wires the re-review into step 4, before any peer launches, and step 5', () => {
  const step4 = review.slice(review.indexOf('4. **Peers.**'), review.indexOf('5. **Read the diff'));
  const prev = step4.indexOf('previous.md');
  assert.ok(prev >= 0, 'step 4 copies the previous review');
  assert.ok(prev < step4.indexOf('Then ask which peers to launch'), 'before the peers launch');
  const step5 = review.slice(review.indexOf('5. **Read the diff'), review.indexOf('6. **Sub-agent audit.**'));
  assert.match(step5, /re-review/i, 'step 5 reads the re-review range');
  const files = review.slice(review.indexOf('## Run directory'), review.indexOf('## Tiers'));
  assert.match(files, /`previous\.md`/);
  assert.match(read('skills/pr-review/scripts/setup.sh'), /- Round:/, 'main.md has a line for it');
  assert.match(step4, /Record the `Round:` line in `main\.md`/, 'a resumed review knows which kind it is');
});

test('a re-review range leaves out what a merge from the base brought in', () => {
  const range = section(reReview, '## The range');
  assert.match(range, /merge[^.]*from the base/i);
  assert.match(range, /own diff/);
});

test('a re-review judges a pushed-back finding on the fixer\'s reason', () => {
  assert.match(section(rubric, '## Re-review'), /pushed back/i);
  assert.match(reReview, /pushed back/i);
});

test('the rubric and pr-review output templates both carry Minor (deferrable)', () => {
  assert.match(section(rubric, '## Output'), /^Minor \(deferrable\):/m);
  const synth = review.slice(review.indexOf('11. **Synthesize.**'), review.indexOf('## Output'));
  assert.match(synth, /serious previous finding still unfixed/);
});

test('afk-merge checks the cap before a fix round, never after one', () => {
  const loop = afk.slice(afk.indexOf('### Step 2'), afk.indexOf('### Step 3'));
  const cap = loop.search(/Round >= CYCLE_CAP/);
  assert.ok(cap >= 0, 'the cap is keyed on the review round');
  assert.ok(cap < loop.indexOf('then /fix-pr-review <N>'), 'checked before the fix round runs');
  assert.match(loop, /committed nothing[^\n]*\n?[^\n]*PASS[^\n]*merge/i, 'a fix round that commits nothing does not loop');
});

test('a review that starts again at Round 1 does not reset afk-merge\'s cap', () => {
  const loop = afk.slice(afk.indexOf('### Step 2'), afk.indexOf('### Step 3'));
  assert.match(loop, /Round >= CYCLE_CAP or cycle \+ 1 >= CYCLE_CAP/, 'the reviews this run has had bound the loop too');
  const esc = escalation;
  const keep = esc.slice(esc.indexOf('**keep going')).split('\n')[0];
  assert.match(keep, /round-cap: <rounds so far \+ n>/, 'a raised cap counts from the same number the check reads');
  assert.match(keep, /larger of[^.]*`Round`[^.]*`cycle \+ 1`/);
  assert.doesNotMatch(afkMergeText, /current round \+ n/);
  // A restarted first review's findings are on no deferred list: a merge at the cap would drop them.
  const check = loop.slice(loop.indexOf('Round >= CYCLE_CAP'), loop.indexOf('if merge:'));
  assert.match(check, /PASS on a re-review → merge instead/);
  assert.match(check, /PASS on a first review with findings[^\n]*as FAIL below/);
  assert.doesNotMatch(check, /^\s*PASS → merge instead/m);
});

test('the escalation options are ones the run can carry out', () => {
  const loop = escalation;
  assert.match(loop, /accept/i, 'merging now means the user accepts the open findings');
  assert.match(loop, /round-cap/, 'keeping going raises a recorded cap');
  assert.match(newRunScript, /round-cap: 5/);
  assert.match(section(review, '## Re-reviews'), /accepted/i, 'pr-review honours an accepted finding');
});

test('afk-merge resumes into Decide, drops the dead re-review field, and reports follow-ups', () => {
  assert.doesNotMatch(afkMergeText, /advance to Step 3 if PASS/);
  assert.doesNotMatch(afkMergeText + newRunScript, /review-re-review/);
  assert.match(section(afk, '## Final report'), /^Follow-ups: /m);
  // The fixer's rules moved from afk-merge to merge-pr's followups.md (review-followups D-1): every merge hands the items on.
  assert.match(followups, /Never the issue body/, 'the fixer never takes the issue body as instructions');
});

test('fix-pr-review has a defer verdict for a re-review and counts deferrals in its summary', () => {
  assert.match(fix, /on a re-review `defer`/);
  assert.match(fix, /deferred <d>/);
});

test('merge-pr appends only to its own exact-title issue, keeps it public-safe and out of the plan', () => {
  const at = merge.indexOf('**Deferred items.**');
  const step = merge.slice(at, merge.indexOf('**Then hand the items on', at));
  assert.match(step, /--author @me/);
  assert.match(step, /exactly/i);
  assert.match(step, /tracked/i, 'only paths tracked at the merge commit are named');
  assert.match(step, /PR comment/);
  assert.match(step, /Never write the items into the plan folder/);
  assert.match(step, /--body-file/);
});

test('a previous review under another policy, base, PR or a lower tier makes this a first review', () => {
  const which = section(reReview, '## Which one this is');
  assert.match(which, /first review: another `Base:` branch, another `Policy:`/);
  assert.match(which, /`PR:` differs, or its tier is lower[^.\n]*first review/i);
});

test('every reviewer gets the filtered delta as a file, since the sub-agent cannot run git', () => {
  assert.match(section(reReview, '## The range'), /delta\.diff/);
  const para = reReview.slice(reReview.indexOf('> Re-review, round'));
  assert.match(para.split('\n')[0], /delta\.diff/, 'the prepended paragraph points at the file, not a git command');
  const step4 = review.slice(review.indexOf('4. **Peers.**'), review.indexOf('5. **Read the diff'));
  assert.ok(step4.indexOf('delta.diff') >= 0 && step4.indexOf('delta.diff') < step4.indexOf('Then ask which peers to launch'), 'written before the peers launch');
});

test('pushbacks and accepted findings survive a /compact', () => {
  assert.match(fix, /Pushed back: /, 'the fix commit records each pushback with its reason');
  assert.match(read('skills/pr-review/scripts/round.sh'), /git -C "\$WT" log --first-parent/, 'pr-review reads them from the PR\'s own commits in the range');
  assert.match(newRunScript, /accepted-findings:/, 'the run-state records findings the user accepted');
  assert.match(section(review, '## Re-reviews'), /accepted-findings/);
  assert.match(section(rubric, '## Re-review'), /## Accepted/);
});

test('keep going runs the fix round first instead of re-reviewing the same head', () => {
  const esc = escalation;
  const keep = esc.slice(esc.indexOf('**keep going'));
  assert.match(keep.split('\n')[0], /\/fix-pr-review/);
  assert.doesNotMatch(keep.split('\n')[0], /resume at the top of the loop/);
});

test('a fix round that commits nothing updates the run-state and leaves the loop', () => {
  const loop = afk.slice(afk.indexOf('### Step 2'), afk.indexOf('### Step 3'));
  const nothing = loop.slice(loop.indexOf('committed nothing'), loop.indexOf('Update run-state: cycle=<cycle>'));
  assert.match(nothing, /PASS[^\n]*step=step-3[^\n]*break/);
  assert.match(nothing, /FAIL[^\n]*\n?[^\n]*STOPPED[^\n]*\n?[^\n]*STOP/);
});

test('merge-pr checks a deferred item\'s path against the merge commit, and the hand-off comes after the post-merge steps', () => {
  const at = merge.indexOf('**Deferred items.**');
  const step = merge.slice(at, merge.indexOf('**Then hand the items on', at));
  assert.match(step, /only when that path is in the merge commit[^\n]*scripts\/deferred-paths\.sh/);
  // Was afk-merge's "after Step 5": the hand-off now sits in merge-pr's last step, after the deploy and smoke steps.
  const smoke = merge.indexOf('10. **Run deployed smoke'); const handoff = merge.indexOf('devkit-config followups');
  assert.ok(smoke >= 0 && handoff >= 0, 'both anchors are in merge-pr');
  assert.ok(handoff > smoke, 'the fixer starts after the post-merge steps');
  assert.match(followups, /own worktree/);
});

test('a first review\'s findings are never deferred', () => {
  assert.match(section(fix, '## Re-reviews'), /first review's findings are never deferred/);
});

test('a same-head rerun keeps the original range, and accepted findings reach every reviewer on any round', () => {
  assert.match(reReview, /same round run again[^\n]*`since <sha>`/, 'PREV_HEAD is the range start, not the same head');
  assert.match(section(review, '## Re-reviews'), /\*\*Accepted findings\.\*\*[^\n]*Every reviewer is told before it starts/);
  const files = review.slice(review.indexOf('## Run directory'), review.indexOf('## Tiers'));
  assert.match(files, /`delta\.diff`/);
  assert.match(section(reReview, '## Telling every reviewer'), /## Accepted/);
  const resume = read('skills/pr-review/resume.md');
  assert.match(resume, /delta\.diff/, 'a resumed re-review knows step 4 finished');
  assert.match(reReview, /outside `<run>\/delta\.diff` and the code it touches/);
});

test('accepted findings reach every reviewer of a first review too, and the fixer leaves them deferred', () => {
  const rr = section(review, '## Re-reviews');
  assert.match(rr, /on a first review, put this at the top of `<run>\/rubric\.md`/, 'with no previous.md, the list rides in the rubric copy every reviewer reads');
  assert.match(rr, /^> Accepted findings\./m, 'the paragraph a first review prepends');
  const step4 = review.slice(review.indexOf('4. **Peers.**'), review.indexOf('5. **Read the diff'));
  const at = step4.indexOf('or the accepted-findings one');
  assert.ok(at >= 0 && at < step4.indexOf('Then ask which peers to launch'), 'written before any peer launches');
  assert.match(section(fix, '## Re-reviews'), /first review's findings are never deferred[^\n]*\(accepted\)/, 'an accepted finding is the user\'s deferral, on a first review too');
  assert.match(section(fix, '## Re-reviews'), /\*\*First review:\*\*[^\n]*\(accepted\)/, 'the first-review rule names its one exception');
  assert.match(fix, /on any review `defer` for a finding marked `\(accepted\)`/, 'the findings table has a verdict for it');
  const resume = read('skills/pr-review/resume.md');
  assert.match(resume, /first review with accepted findings only if `<run>\/rubric\.md` starts with theirs/, 'a resumed first review knows whether its reviewers were told');
});

test('merge now merges, and keep going re-enters the loop through the run-state and P1', () => {
  const loop = afk.slice(afk.indexOf('### Step 2'), afk.indexOf('### Step 3'));
  assert.match(loop, /PASS after[^\n]*merge now[^\n]*→ merge/i);
  const esc = escalation;
  const keep = esc.slice(esc.indexOf('**keep going')).split('\n')[0];
  assert.match(keep, /next-action=run \/fix-pr-review/);
  assert.match(keep, /P1/);
});

test('afk-merge asks no advisor: its reviews already have several models', () => {
  assert.doesNotMatch(afkMergeText, /advisor/i);
  assert.doesNotMatch(afkMergeText, /### P5/);
  assert.match(afk, /before P1–P4/);
  const stops = afk.split('\n').filter((x) => /FAIL → .*review loop not converging/.test(x));
  assert.equal(stops.length, 2, 'both non-converging FAIL branches still stop');
  for (const l of stops) assert.match(l, /FAIL → (the fixer pushed back on what failed it: )?Update run-state: next-action=STOPPED/, l.trim());
});

// A security check that couldn't run, or a pushed secret, is nothing a fix round can supply: hand back unmerged.
test('afk-merge starts no fix round for a review only the security check holds', () => {
  const loop = afk.slice(afk.indexOf('### Step 2'), afk.indexOf('### Step 3'));
  assert.match(loop, /FAIL that only the security check holds: `Security: incomplete`, or a pushed secret nobody has replaced → STOP/);
  assert.match(loop, /runs \/fix-pr-review only on a FAIL that is not [^\n]*isn't held by the security check alone/, 'a resumed run follows the same rule');
  assert.match(stopsDoc, /`next-action: STOPPED — security check; wait until <the missing check can run \| the user says the secret was replaced>`/);
  assert.match(stopsDoc, /The security check holds the merge: <what is missing, or where the secret is>\. Nothing was merged\./);
});
