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

// --- Items deferred in the #40 comments (review rounds 9–12 of #25) ---

const resume = read('share/planner/resume.md');
const views = read('share/planner/views.md');
const planFolder = read('share/planner/plan-folder.md');
const publishing = read('skills/write-a-prd/publishing.md');
const writePrd = read('skills/write-a-prd/SKILL.md');
const roadmap = read('skills/plan-feature/roadmap.md');
const readmeTemplate = read('skills/plan-implementation/templates/README.md');
const setupDevkit = read('skills/setup-devkit/SKILL.md');
const setupProject = read('skills/setup-project/SKILL.md');
const continueStep = section(resume, '6. **Continue.**', '7. **Close**');

test('every planner lookup stops on any failure, not only exit 2', async () => {
  const docs = { opening, views, planFolder, publishing, writePrd, planImpl, planFeature, prdToIssues };
  for (const [name, text] of Object.entries(docs)) {
    for (const line of text.split('\n').filter(l => /exit 2/i.test(l))) {
      assert.match(line, /any other failure/, `${name}: ${line.trim().slice(0, 80)}`);
    }
  }
  assert.match(section(opening, 'Run: ~/.config/devkit/bin/devkit-config', '```\n\nRun every'), /resolver/, 'names the missing resolver');
  const { getAllItems, withPrerequisites } = await import('../src/packages.js');
  for (const skill of ['plan-feature', 'plan-implementation', 'prd-to-issues', 'write-a-prd', 'pseudocode']) {
    for (const env of ['claude', 'codex']) {
      const files = withPrerequisites(getAllItems([env]).filter(i => i.src === `skills/${skill}`));
      assert.ok(files.some(f => f.src === 'bin/devkit-config.mjs'), `${skill} on ${env} installs without the resolver`);
    }
  }
});

test('a frozen story is owned by a slice, so it is not lost when its date passes', () => {
  const draft = section(planFeature, '## 3. Draft slices', '## 4. Roadmap');
  assert.match(draft, /frozen[^.]*Later slice/i);
  assert.doesNotMatch(draft, /covered by a slice, frozen,/, 'frozen is no longer an alternative to a slice');
  const owners = section(planImpl, '3. **Owners.**', 'Then cold-read');
  assert.match(owners, /frozen[^.]*Later slice/i);
  assert.doesNotMatch(owners, /has a slice, is frozen,/);
});

test('resume has an all-done branch after pending views and before promote', () => {
  const done = continueStep.indexOf('**Every slice is `done` or `dropped`**');
  assert.ok(done > continueStep.indexOf('**A view is pending**'), 'after the pending-view branch');
  assert.ok(done < continueStep.indexOf('→ promote'), 'before promote');
  assert.match(continueStep.slice(done, continueStep.indexOf('\n   - ', done + 1)), /§0\.1[^\n]*complete/);
  assert.match(readmeTemplate, /\*\*Step:\*\*[^\n]*\| complete[ |>]/, 'the §0.1 Step line can say complete');
});

test('setup skills offer links only for the user or personal file (already on main)', () => {
  assert.match(section(setupDevkit, '## 3. Other machine-wide defaults', '## 4.'), /`links` is machine-only/);
  assert.match(section(setupProject, '## 3. Interview', '## 4.'), /`links` for the personal file only/);
});

test('resume picks up a planned Now slice whose design was never approved', () => {
  const planned = continueStep.slice(continueStep.indexOf('A `planned` slice'), continueStep.indexOf('**A view is pending**'));
  assert.match(planned, /first of `plan-implementation` steps 1–5/);
  for (const check of ['walkthrough: none', '§3.n.10', '`designed`']) assert.ok(planned.includes(check), `step completion check: ${check}`);
  assert.match(section(planImpl, '## 1. Code plan', '## 2. Walkthrough'), /already there[^.]*revised in place/);
});

test('a pending publish view counts only artifacts the publish config produces', () => {
  const pending = section(continueStep, '**A view is pending**', '**Every slice is');
  assert.match(pending, /produces/);
});

test('a tracker kept in the plan folder is written locally, never held for a push', () => {
  const tracking = section(views, '## Tracking', '## Publishing');
  assert.match(tracking, /STATUS\.md/);
  assert.match(tracking, /never[^.]*pending/);
});

test('slices from an older PRD cite its own story labels and headings', () => {
  const step = section(prdToIssues, '### 1. Locate the PRD', '### 2.');
  assert.match(step, /no `US-n`/);
  assert.match(step, /own (story )?labels/);
});

test('from-plan publishing and link rules read the owning repo, not a docs checkout', () => {
  const where = section(publishing, '## Where to', '## Steps');
  assert.match(where, /owns the work/);
  assert.match(where, /docs checkout/);
  assert.match(where, /ask/);
  const links = section(planFolder, '## Link library', null);
  assert.match(links, /devkit-config links`[^\n]*owns the work/);
});

test('an outside PRD is a parent through the link library PRD key', () => {
  const tpl = section(prdToIssues, '## Parent PRD', '## What to build');
  assert.match(tpl, /`PRD` key/);
  assert.match(tpl, /outside/);
});

test('a retried publish looks up an item the stopped run created before recording it', () => {
  const create = section(publishing, '5. **Create after approval**', '6. **Record each view.**');
  assert.match(create, /search/);
  assert.match(create, /slice ID/);
  assert.match(create, /ask/);
});

test('publish and tracking in the same repo share one S<n> issue, in either order', () => {
  const tracking = section(views, '## Tracking', '## Publishing');
  assert.match(tracking, /same repo/);
  assert.match(tracking, /`S<n> tracker`[^.]*`S<n>`|`S<n>`[^.]*`S<n> tracker`/);
  assert.match(tracking, /either order|whichever/);
  assert.match(section(publishing, '5. **Create after approval**', '6. **Record each view.**'), /`S<n> tracker`/);
});

test('link rules break a tie fail-closed, and the roadmap cells match the link library', () => {
  const links = section(planFolder, '## Link library', null);
  assert.match(links, /same prefix[^.]*`private:` wins/);
  for (const [name, text] of [['roadmap.md', section(roadmap, '| *Tracker* |', '\n\n')], ['README template', section(readmeTemplate, 'Status is one of:', '\n')]]) {
    assert.match(text, /cleared for sharing/, `${name} says when a cell may hold the link`);
  }
});

test('plan-implementation views step handles docs: none before the from-plan file checks', () => {
  const step = section(planImpl, '## 5. Views', '## 6. Close');
  assert.match(step, /`docs: none`/);
  assert.match(step, /where to save/);
});

// --- PR #62 review round 1 ---

const workflowSetup = read('share/workflow-setup.md');

test('the all-done branch is gated, and its close keeps Next action: none', () => {
  const done = continueStep.slice(continueStep.indexOf('**Every slice is `done` or `dropped`**'), continueStep.indexOf('→ promote'));
  assert.match(done, /at least one slice row/);
  assert.match(done, /§2\.3[^.]*in-scope/, 'XL: open §2.3 work keeps the plan open');
  assert.match(done, /leave the plan open/);
  assert.match(done, /cancellation/, 'an outstanding cancellation runs before completion');
  assert.match(done, /even outside Now/);
  assert.match(section(resume, '7. **Close**', null), /`complete`[^.]*only[^.]*report/);
});

test('a retried publish matches a PRD by link and type, and needs S<n> only for slices', () => {
  const create = section(publishing, '5. **Create after approval**', '6. **Record each view.**');
  assert.match(create, /canonical plan link/);
  assert.match(create, /same kind of document/);
  assert.match(create, /for a slice only/);
});

test('docs: none picks artifacts from the publish config before saving, and never cites a missing design', () => {
  for (const [name, step] of [['plan-feature', section(planFeature, '## 5. Publish', '## 6. Tracking')], ['plan-implementation', section(planImpl, '## 5. Views', '## 6. Close')]]) {
    assert.match(step, /before saving anything/, name);
    assert.match(step, /only for saved `slice\.md` files/, name);
    assert.match(step, /design: conversation-only/, name);
  }
  assert.match(section(planImpl, '## 5. Views', '## 6. Close'), /every Now slice step 4 changed/);
});

test('an outside PRD with no prd.md is cited by key or left out, never by a missing path', () => {
  const tpl = section(prdToIssues, '## Parent PRD', '## What to build');
  assert.match(tpl, /outside PRD with no `prd\.md`[^)]*never a path/);
});

test('a revised Blocked by graph with a cycle is a question, not an accepted change', () => {
  const slices = section(planImpl, '2. **Slices.**', '3. **Owners.**');
  assert.match(slices, /cycle[^.]*Q[^.]*never an accepted change/);
});

test('the workflow-setup links shape states the same-prefix tie-breaker', () => {
  assert.match(section(workflowSetup, '### links:', '### review-peers:'), /equal-length `share:`\/`private:` pair resolves to `private:`/);
});

// --- PR #62 review round 2 ---

test('a planned slice resumes only after its new answers are applied, its walk covers the scope, and step 4 is signed off', () => {
  const planned = continueStep.slice(continueStep.indexOf('A `planned` slice'), continueStep.indexOf('**A view is pending**'));
  assert.match(planned, /step 3's \*Going back\*/, 'answers from step 5 are applied before step 3 counts');
  assert.match(planned, /`pseudocode`'s \*Done when\*[^.]*\*Walk\* scope/, 'step 2 is checked by unit coverage');
  assert.match(planned, /checkpoint reply[^.]*`transcript\.md`/, 'step 4 needs the recorded sign-off');
  assert.match(planned, /checkpoint card again/, 'a delta without sign-off re-presents the checkpoint');
});

test('the all-done branch checks delivery, detects cancellations as prd-to-issues does, and updates tracking', () => {
  const done = continueStep.slice(continueStep.indexOf('**Every slice is `done` or `dropped`**'), continueStep.indexOf('→ promote'));
  assert.match(done, /unmerged branch[^.]*delivery[^.]*leave the plan open/, 'done only on an unmerged branch keeps the plan open');
  assert.match(done, /default branch/);
  assert.match(done, /`S<n>` key/, 'a link-library key marks a published slice');
  assert.match(done, /step 5's search/, 'so does the interrupted-create search');
  assert.match(done, /deferred, declined or failed[^.]*next action[^.]*leave the plan open/);
  assert.match(done, /\*each checkpoint and close\*[^.]*pending view in §0\.1, keeping `none`/);
  assert.match(section(resume, '7. **Close**', null), /left open[^.]*full close/);
});

test('docs: none never cites a missing prd.md as a parent', () => {
  for (const [name, step] of [['plan-feature', section(planFeature, '## 5. Publish', '## 6. Tracking')], ['plan-implementation', section(planImpl, '## 5. Views', '## 6. Close')]]) {
    assert.match(step, /Parent PRD: conversation-only/, name);
  }
});

// --- PR #62 review round 3 ---

const rounds = read('share/planner/rounds.md');

test('a stored next action past a design checkpoint needs the recorded ✅ sign-off', () => {
  assert.match(continueStep, /moves a slice past its step-4 checkpoint[^.]*`✅`[^.]*`transcript\.md`/);
  assert.match(continueStep, /checkpoint card again instead/);
  const planned = continueStep.slice(continueStep.indexOf('A `planned` slice'), continueStep.indexOf('**A view is pending**'));
  assert.match(planned, /`✅` checkpoint reply[^)]*`❌ stop`/, 'a stop reply is not sign-off');
  const checkpoint = section(rounds, '## Cold read and checkpoint', null);
  assert.match(checkpoint, /record it in `transcript\.md`/);
  assert.match(checkpoint, /`❌ stop` does not/);
});

test('a recovered issue for a dropped slice is adopted under S<n> before it is cancelled', () => {
  const done = continueStep.slice(continueStep.indexOf('**Every slice is `done` or `dropped`**'), continueStep.indexOf('→ promote'));
  assert.match(done, /search match[^.]*under `S<n>` in the link library, then run `prd-to-issues`/);
  const mode = section(prdToIssues, '- **From a plan**', '\n\n');
  assert.match(mode, /step 5's search/);
  assert.match(mode, /never a new issue/);
});

test('a plan the all-done check leaves open keeps the next action that check chose', () => {
  const done = continueStep.slice(continueStep.indexOf('**Every slice is `done` or `dropped`**'), continueStep.indexOf('→ promote'));
  assert.match(done, /record its delivery[^.]*as the README's \*Next action\*/);
  assert.match(section(resume, '7. **Close**', null), /keeping the next action[^.]*instead of recomputing/);
});

// --- #71 (deferred from #70's review) ---

test('a local scratch copy of a design counts as conversation-only in both planners', () => {
  for (const [name, step] of [['plan-feature', section(planFeature, '## 5. Publish', '## 6. Tracking')], ['plan-implementation', section(planImpl, '## 5. Views', '## 6. Close')]]) {
    assert.match(step, /local scratch copy is not a durable link/, name);
  }
});

// --- #65 (deferred from #62's round-3 review) ---

const allDone = continueStep.slice(continueStep.indexOf('**Every slice is `done` or `dropped`**'), continueStep.indexOf('→ promote'));

test('a plan kept outside the work\'s repository proves delivery by the merged PR, not by its own branch', () => {
  assert.match(allDone, /shared docs repository[^.]*before the implementation PR merges/, 'a done row can land in the docs repo first');
  assert.match(allDone, /hosted plan has no branch/);
  assert.match(allDone, /merged in the repository that owns the slice/);
  assert.match(allDone, /`MERGED`/, 'the state it has to read');
  assert.match(allDone, /can't be verified[^.]*\*Next action\*[^.]*leave the plan open/);
  assert.ok(allDone.indexOf('unmerged branch') < allDone.indexOf('shared docs repository'), 'the branch test comes first, for a plan in the work\'s own repository');
});

// The check has to be one an agent in a later session can carry out: which slices it is for, where
// the owning repository and the PR come from, and an action for each state it can read.
test('the merged-PR check says which slices, where the PR is found, and what each state means', () => {
  const ext = allDone.slice(allDone.indexOf('shared docs repository'), allDone.indexOf('A `dropped` slice'));
  assert.match(ext, /a multi-repo plan holds slices other repositories own/, 'per slice, not per plan');
  assert.match(ext, /README §0\.2 \*Repos\* names it/, 'where the owning repository comes from');
  assert.match(ext, /every PR that delivered the slice reads `MERGED`/, 'a slice delivered in parts');
  assert.match(ext, /default branch and none is open/);
  assert.match(ext, /published issue \(`S<n>` in the link library\)/, 'a durable source for the PR');
  assert.match(ext, /tracker item \(`S<n> tracker`\)/);
  assert.match(ext, /--head <branch> --state all/, 'a merged PR is not in the default listing');
  assert.match(ext, /ask the user for the PR URL/);
  assert.match(ext, /open, or closed without merging → record its delivery[^.]*\*Next action\*[^.]*leave the plan open/, 'verified and not delivered has its own action');
  assert.ok(ext.indexOf('closed without merging') < ext.indexOf("can't be verified"));
});

test('a design saved under docs: none cites no unsaved walkthrough or PRD', () => {
  for (const [name, step] of [['plan-feature', section(planFeature, '## 5. Publish', '## 6. Tracking')], ['plan-implementation', section(planImpl, '## 5. Views', '## 6. Close')]]) {
    const saved = step.slice(step.indexOf('A saved `design.md`'));
    assert.ok(step.includes('A saved `design.md`'), `${name}: no rule for a saved design's own links`);
    assert.match(saved, /`walkthrough\.md`[^.]*`\.\.\/\.\.\/prd\.md`/, `${name}: names both header links`);
    assert.match(saved, /ask whether to save/, name);
    assert.match(saved, /`walkthrough: conversation-only`/, name);
    assert.match(saved, /`PRD: conversation-only`/, name);
    assert.match(saved, /`\/implement` reads the walkthrough through its link/, `${name}: says why the link matters`);
    assert.match(saved, /`slice\.md`, `walkthrough\.md` and `\.\.\/\.\.\/prd\.md`/, `${name}: names every header link`);
    assert.match(saved, /`walkthrough: none` line is not one: leave it/, `${name}: a slice with no walkthrough keeps its line`);
    assert.match(saved, /already saved → point the link at where it was saved/, `${name}: no second copy, no false conversation-only`);
    assert.match(saved, /ask whether to save it, and where/, `${name}: the user picks the place`);
    assert.match(saved, /approved durable link under `PRD`, else `PRD: conversation-only`/, `${name}: a published PRD is linked, not called conversation-only`);
  }
  const rule = (step) => step.slice(step.indexOf('A saved `design.md`'), step.indexOf('Saved slices without a saved `prd.md`'));
  assert.equal(rule(section(planFeature, '## 5. Publish', '## 6. Tracking')), rule(section(planImpl, '## 5. Views', '## 6. Close')), 'both planners carry the rule in the same words');
});

test('a tracker in the plan folder is the shortcut only where a local plan folder exists', () => {
  const tracking = section(views, '## Tracking', '## Publishing');
  assert.match(tracking, /only for a local plan folder/);
  assert.match(tracking, /`docs: none`[^.]*no `<plan>` folder/);
  assert.match(tracking, /ask the user where to save/);
  assert.match(tracking, /on a no[^.]*`tracking declined`/, 'a no is accepted and recorded');
  const pending = continueStep.slice(continueStep.indexOf('**A view is pending**'), continueStep.indexOf('**Every slice is `done` or `dropped`**'));
  assert.match(pending, /`tracking declined`/, 'resume does not ask again after a no');
});

// The hook runs at every checkpoint, close and promotion, not only on resume: the no has to hold
// where the hook is, or it is asked again at the next one.
test('a declined tracker settles every tracking row, and only a tracker kept as a local file', () => {
  const tracking = section(views, '## Tracking', '## Publishing');
  assert.match(tracking, /recorded `tracking declined` in README §0\.1 \*Views\* settles every row of the table/);
  assert.ok(tracking.indexOf('settles every row of the table') < tracking.indexOf('| When | What |'), 'said before the table it governs');
  assert.match(tracking, /until the user asks for one: then remove the record and follow the table/, 'a later yes does not leave the old no behind, for a tracker per plan or per slice');
  assert.match(tracking, /instructions name a service[^.]*follow them/, 'a no to a local file is not a no to a tracker configured later');
  assert.match(tracking, /unattended run[^.]*writes none[^.]*says so in its report/);
  assert.match(tracking, /`docs: none` or a hosted plan/);
  assert.match(tracking, /scratch README[^.]*holds for this run/, 'docs: none has no plan to resume');
  const pending = continueStep.slice(continueStep.indexOf('**A view is pending**'), continueStep.indexOf('**Every slice is `done` or `dropped`**'));
  assert.match(pending, /`tracking declined`, which settles it \(\[`views\.md`\]\(views\.md\) \*Tracking\*\)/, 'resume points at the rule, it does not carry its own');
});
