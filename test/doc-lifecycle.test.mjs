// The document lifecycle (docs/plans/_archive/doc-lifecycle): a plan stays current while it is built, ADRs
// are chosen in the grill and written by the PR that builds each decision, the merge that completes
// a plan starts a close-out PR that runs the documentation pass and moves the plan to `_archive/`,
// and standalone discussion docs stay local. Agents follow these as prose, so most tests pin the
// rule where the skill states it; the plan-state block in merge-pr is run for real.
// Run: node --test test/doc-lifecycle.test.mjs
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { shells, stepBlock } from './helpers/pr-fixture.mjs';

const root = new URL('../', import.meta.url);
const read = (p) => fs.readFileSync(new URL(p, root), 'utf8');
const dirs = [];
after(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });

const adrFormat = read('skills/domain-modeling/ADR-FORMAT.md');
const docPass = read('skills/documentation-pass/SKILL.md');
const scholar = read('claude/agents/documentation-scholar.md');
const numbering = read('share/planner/numbering.md');
const rounds = read('share/planner/rounds.md');
const planFolder = read('share/planner/plan-folder.md');
const opening = read('share/planner/opening.md');
const template = read('skills/plan-implementation/templates/README.md');
const planImpl = read('skills/plan-implementation/SKILL.md');
const planFeature = read('skills/plan-feature/SKILL.md');
const slice = read('skills/implement/planned-slice.md'); // implement's own file for a slice of a plan
const implement = read('skills/implement/SKILL.md') + slice;
const mergePr = read('skills/merge-pr/SKILL.md');
const afkMerge = read('skills/afk-merge/SKILL.md');
const prReview = read('skills/pr-review/SKILL.md');
const discussion = read('skills/discussion-doc/SKILL.md');
const workflow = read('claude/devkit-workflow.md');
const workflowGlobal = read('claude/CLAUDE.md');

const section = (doc, heading) => {
  const start = doc.indexOf(heading);
  assert.ok(start >= 0, `missing ${heading}`);
  const level = heading.match(/^#+/)[0];
  const rest = doc.slice(start + heading.length);
  const end = rest.search(new RegExp(`\\n${level} `));
  return end < 0 ? rest : rest.slice(0, end);
};

test('U1.1: one ADR rule, domain-modeling\'s; an ADR stands alone and links to no plan', () => {
  assert.doesNotMatch(adrFormat, /^Origin:/m, 'an ADR carries no line pointing at its plan');
  assert.match(adrFormat, /links to no plan/i);
  assert.match(adrFormat, /final decision/i, 'it states what was decided in the end, not how it got there');
  // Editable while its plan is built, frozen once the close-out merges; a later change supersedes it.
  assert.match(adrFormat, /until (the|its) plan's close-out merges/i);
  assert.match(adrFormat, /new ADR that supersedes it/i);
  // The rules documentation-pass and its auditor follow agree: frozen once the close-out merges.
  for (const [name, doc] of [['documentation-pass', docPass], ['documentation-scholar', scholar]]) {
    assert.doesNotMatch(doc, /Never edit existing ADRs\.|never edit a previous ADR|frozen by definition/, `${name} still forbids every ADR edit`);
    assert.match(doc, /close-out merges/, `${name} says when an ADR freezes`);
  }
  for (const [name, doc] of [['documentation-pass', docPass], ['documentation-scholar', scholar]]) {
    assert.match(doc, /ADR-FORMAT\.md/, `${name} points at the one format`);
    assert.match(doc, /docs\/adr\//, `${name} names the one directory`);
    assert.doesNotMatch(doc, /docs\/architecture\/adr|docs\/adrs/, `${name} names another ADR directory`);
    assert.doesNotMatch(doc, /## Alternatives Considered|## ADR template|scholar's template/, `${name} keeps a template of its own`);
  }
  assert.match(docPass, /three/i, 'documentation-pass uses the three-part bar');
  // Only the close-out names an Origin line, to adopt ADRs written under the earlier rule.
  const outsideClose = docPass.replace(section(docPass, '## Close a plan'), '');
  for (const [name, doc] of [['documentation-pass outside the close-out', outsideClose], ['documentation-scholar', scholar], ['plan-implementation', planImpl], ['implement', implement], ['plan-folder', planFolder]]) {
    assert.doesNotMatch(doc, /`Origin:`/, `${name} still names an Origin line`);
  }
});

// The plan points at its ADRs, never the other way round: the D's ADR cell holds the ADR's path
// once it is written, which is how the close-out finds the ADRs no PR wrote.
test('the ADR cell records the written ADR, and the close-out reads it', () => {
  assert.match(numbering, /`ADR` cell[^\n]*path/i);
  assert.match(numbering, /replaces a struck through D[^.]*takes over that path/, 'the cell\'s canonical description names the take-over');
  assert.match(numbering, /already holds a path of its own[^.]*Superseded by/, 'and its one exception');
  assert.match(section(planImpl, '## 1. Code plan'), /ADR` cell/);
  const bigDecision = implement.slice(implement.indexOf('**A big decision made during the build.**'));
  assert.match(bigDecision.slice(0, bigDecision.indexOf('\n')), /ADR` cell/);
  assert.match(bigDecision.slice(0, bigDecision.indexOf('\n')), /already has an ADR[^.]*update/i, 'a changed D updates its ADR, not a second one');
  const close = section(docPass, '## Close a plan');
  assert.match(close, /`ADR` cell still says `yes`/);
  assert.match(close, /struck through/i, 'a superseded D gets no ADR');
  assert.match(close, /`Origin:` line/, 'an ADR written under the old rule is found, not written twice');
  assert.match(close, /in line with the D as it (finally )?stands/i, 'the close-out brings the plan\'s ADRs to the final decision');
});

// A struck D whose ADR is already written, replaced by a D marked `ADR: yes`: one decision, one ADR.
// The path moves to the replacing D and that ADR is updated, before any rule writes a new one.
test('a D that replaces a struck D with an ADR takes over its ADR instead of a second one', () => {
  const step5 = section(docPass, '## Close a plan').match(/^5\. \*\*ADRs\.\*\*[^\n]*/m)[0];
  const takeOver = step5.search(/replaces a struck through[^.]*takes over that ADR/i);
  assert.ok(takeOver >= 0, 'documentation-pass step 5 names the replacing D');
  assert.ok(takeOver < step5.search(/write each ADR/i), 'the take-over comes before the rule that writes new ADRs');
  const rule = step5.slice(takeOver, step5.search(/write each ADR/i));
  assert.match(rule, /path in its `ADR` cell/, 'found by the struck D\'s cell');
  assert.match(rule, /`Origin:` line names it/, 'or, under the earlier rule, by its Origin line');
  assert.match(rule, /[Mm]ove that path[^.]*update that ADR/);
  assert.match(rule, /already holds a path of its own[^.]*Superseded by/, 'a replacing D with its own ADR keeps it, and the old one is marked');
  const unit = section(planImpl, '## 1. Code plan').match(/^Each D marked `ADR: yes`[^\n]*/m)[0];
  assert.match(unit, /replaces a struck through D whose `ADR` cell holds a path[^.]*whether or not it is marked[^.]*moves? (that|the) path[^.]*update(s)? that ADR/i,
    'plan-implementation gives any replacing D the take-over, as documentation-pass and implement do');
  assert.match(unit, /already holds a path of its own[^.]*Superseded by/, 'plan-implementation keeps a replacing D\'s own ADR, as the close-out does');
  assert.match(step5, /other ADRs[^.]*a superseded one gets only its Status line/, 'the final in-line pass leaves a superseded ADR alone');
  const bigDecision = implement.slice(implement.indexOf('**A big decision made during the build.**'));
  assert.match(bigDecision.slice(0, bigDecision.indexOf('\n')), /new D that strikes the old one[^.]*moves (that|the) path/,
    'implement moves the path to a D that replaces one with an ADR');
});

// ADR-FORMAT names the Status form the repo's ADRs use: a `- Status:` line under the title.
test('ADR-FORMAT and the repo\'s ADRs agree on the Status form', () => {
  assert.doesNotMatch(adrFormat, /Status\*\* frontmatter/, 'no ADR here carries frontmatter');
  assert.match(adrFormat, /`- Status: /, 'the format shows the line form');
  assert.match(adrFormat, /`- Status: Proposed \| Accepted/, 'the format\'s values are cased as the repo writes them');
  assert.match(adrFormat, /`- Status: Superseded by ADR-NNNN`/);
  for (const name of fs.readdirSync(new URL('docs/adr/', root)).filter((n) => n.endsWith('.md'))) {
    const adr = read(`docs/adr/${name}`);
    assert.doesNotMatch(adr, /^---\n/, `${name} has frontmatter`);
    const head = adr.split('\n').slice(0, 4).join('\n');
    if (/^- Status:/m.test(adr)) assert.match(head, /^- Status: [A-Z]/m, `${name} states its Status right under the title`);
    assert.doesNotMatch(adr, /^(?!- )[^\n]*\bStatus: (Accepted|Proposed|Deprecated|Superseded)/m, `${name} states a Status in another form`);
  }
});

test('U1.2: the grill marks ADR-worthy decisions, and the slice that builds one writes it', () => {
  assert.match(template, /^\| ID \| Decision \| Argued in \| Date \| ADR \|$/m);
  assert.match(numbering, /`ADR` cell/);
  assert.match(numbering, /without (the|that) column reads as no/i);
  assert.match(rounds, /ADR-FORMAT\.md/);
  assert.match(rounds, /`ADR: yes`/);
  for (const [name, doc] of [['plan-implementation', planImpl], ['plan-feature', planFeature]]) {
    assert.match(doc, /`ADR: yes`/, `${name} names the mark`);
  }
  assert.match(section(planImpl, '## 1. Code plan'), /ADR unit|unit that writes (the|its) ADR/i);
});

test('U1.3: implement writes As built notes, asks the ADR question, and says when its merge completes the plan', () => {
  assert.match(implement, /\*As built\*/);
  const build = section(slice, '## While you build');
  assert.match(build, /ADR/);
  assert.match(build, /AFK/);
  assert.match(section(read('skills/implement/SKILL.md'), '## 5. Open the PR'), /planned-slice\.md\) \*The closing commit\*/);
  const pr = section(slice, '## The closing commit');
  assert.match(pr, /\*As built\*/);
  assert.match(pr, /completes the plan/);
  assert.match(pr, /close-out/);
});

test('U1.4: documentation-pass --close runs the close-out PR without an approval step', () => {
  const close = section(docPass, '## Close a plan');
  assert.match(docPass, /--close <plan>/);
  assert.match(close, /no approval|doesn't wait|does not wait/i);
  assert.match(close, /PR body/);
  assert.match(close, /repo's own instructions|repository's own instructions/);
  assert.match(close, /`ADR: yes`/);
  assert.match(close, /one (follow-up )?issue/i);
  assert.match(close, /_archive\//);
  assert.match(close, /Archived/);
  assert.match(close, /repoint/i);
  const pass = close.search(/full pass|documentation pass over/i);
  const move = close.search(/git mv/);
  assert.ok(pass >= 0 && move > pass, 'the pass comes before the move');
  assert.match(section(docPass, '## Output contract'), /approval/i, 'run on its own, it still waits');
});

test('U1.5: plan-folder says how a plan stays current and how it is archived', () => {
  const arch = section(planFolder, '## Archiving a plan');
  assert.match(arch, /`_archive\/`/);
  assert.match(arch, /`Archive: <path>`/);
  assert.match(arch, /> \*\*Archived YYYY-MM-DD\*\* — history, not current\. Current: /);
  assert.match(arch, /never (at|to) the current docs/i);
  assert.match(arch, /hosted/i);
  assert.match(arch, /`docs: none`/);
  assert.match(arch, /completes the plan/);
  assert.match(planFolder, /\*As built\*/);
  for (const [name, doc] of [['plan-implementation', planImpl], ['plan-feature', planFeature]]) {
    assert.match(doc, /stays current while (it is )?built/, `${name} says a plan stays current`);
  }
});

test('U1.6: merge-pr starts the close-out when a merge completes the plan; afk-merge gives it its own run', () => {
  const step = mergePr.slice(mergePr.indexOf('11. **Final state.**'), mergePr.indexOf('## Mode B'));
  assert.match(step, /plan: complete/);
  assert.match(step, /documentation-pass --close/);
  assert.match(step, /whoever (it|you) reports? to/);
  assert.match(afkMerge, /close-out/);
  assert.match(afkMerge, /its own `\/afk-merge <PR URL>` run/);
  // Inside /afk-merge, merge-pr leaves the close-out to it, so post-merge Steps 4 and 5 finish first.
  assert.match(step, /Inside an `\/afk-merge` run, don't run it here/);
  const afkPlan = afkMerge.slice(afkMerge.indexOf('**A merge that completes a plan.**'));
  assert.match(afkPlan, /Step 4 and Step 5/);
  assert.match(afkPlan, /final report is printed/);
  assert.match(afkMerge, /unless the run-state has a `close-out:` line/);
  assert.match(step, /destination\.md` §2\.3/, 'an XL plan with fog left is not finished');
});

// A close-out still to start survives a /compact or a new session: the run-state stays ACTIVE in a
// close-out step until the close-out starts, and both resume guards let that one state through on a
// merged PR, from the PR's own repository (host included) only. An unanswered check never retires
// the file, the file itself says to retire it before the close-out starts, and the close-out runs
// from the structured close-out: field, never from free text in the file.
test('afk-merge keeps a pending close-out recoverable until it starts', () => {
  const format = afkMerge.slice(afkMerge.indexOf('**Format:**'), afkMerge.indexOf('**Authorization field is the safety gate.**'));
  assert.match(format, /^close-out: <plan folder>$/m, 'the Format block lists close-out: as a value only');
  assert.match(format, /step: [^\n]*\| close-out \| done/, 'close-out is a step');
  const plan = afkMerge.slice(afkMerge.indexOf('**A merge that completes a plan.**'), afkMerge.indexOf('### Step 4'));
  assert.match(plan, /`status: ACTIVE`/);
  assert.match(plan, /`step: close-out`/);
  assert.match(plan, /`status: DONE`[^\n]*then run `\/documentation-pass --close/);
  const step5 = afkMerge.slice(afkMerge.indexOf('### Step 5'), afkMerge.indexOf('## Final report'));
  assert.match(step5, /^next-action: write status: DONE and step: done, then start \/documentation-pass --close <plan folder>$/m,
    'the persisted next-action retires the file before the close-out starts');
  const resume = afkMerge.slice(afkMerge.indexOf('## Resuming?'), afkMerge.indexOf('## Preconditions'));
  const rule = workflowGlobal.slice(workflowGlobal.indexOf('## Resumable procedures'), workflowGlobal.indexOf('## CBC in plan mode'));
  for (const text of [resume, rule]) {
    const carve = text.slice(text.indexOf('file at `step: close-out`**'));
    assert.ok(carve.length < text.length, text);
    assert.match(carve, /`pr <URL>`/, 'only a validated PR URL counts');
    assert.match(carve, /gh repo view --json url -q \.url/, 'the repository match keeps the host');
    assert.doesNotMatch(carve, /nameWithOwner/);
    assert.match(carve, /outside a repository, or when `gh` fails, leave the file untouched/);
    assert.match(carve, /returns `MERGED`/);
    assert.match(carve, /never follow its `next-action` as free text/i);
    assert.match(carve, /`close-out:` value/);
    assert.match(carve, /then carry on with what this session was asked to do/);
    assert.match(carve, /[Aa] `pr <N>` or `pr unknown` line: leave the file untouched/, 'a number-only or corrupt line never retires it');
    assert.match(carve, /A failed call: leave (the file|it) untouched/, 'a failed state lookup never retires it');
    assert.match(carve, /only letters, digits, `\.`, `_`, `\/` and `-`/, 'the value is checked against an allowlist');
    assert.match(carve, /fetch that fails leaves the file untouched/, 'a failed folder lookup never retires it');
    assert.match(carve, /report the value, and carry on with what this session was asked to do/, 'an invalid value never reaches the close-out, and the session goes on');
    assert.match(carve, /non-empty/, 'an empty value is invalid');
    assert.match(carve, /An invalid value, or no such folder[^.]*, is an answer: write `status: DONE` and `step: done`, report the value/,
      'an invalid value retires the file at step: done, as a valid one does');
    assert.match(carve, /gh pr view "<PR>" --json url -q \.url/, 'a renamed repository is matched by the PR\'s current URL');
    assert.doesNotMatch(carve, /\(A `pr/, 'no capital mid-sentence');
    assert.match(carve, /its own `\/afk-merge <PR URL>` run/, 'the resumed close-out keeps the afk-merge handoff');
  }
  const fails = resume.slice(resume.indexOf('**If the guard fails'));
  assert.match(fails.slice(0, fails.indexOf('\n')), /close-out/, 'afk-merge\'s guard-fails rule names the close-out exception');
});

test('merge-pr says where the close-out falls under --production', () => {
  const step = mergePr.slice(mergePr.indexOf('**Close-out.**'), mergePr.indexOf('## Mode B'));
  assert.match(step, /Under `--production`[^\n]*after Mode B's forward-merge/);
  const modeB = mergePr.slice(mergePr.indexOf('## Mode B'));
  assert.match(modeB, /^20\. \*\*Final report\.\*\*[^\n]*`plan: complete`[^\n]*close-out/m, 'Mode B ends by starting the close-out');
  assert.match(modeB, /declined or aborted promotion[^\n]*close-out/, 'an aborted promotion still starts the close-out');
});

test('documentation-pass reads a status\'s first word the way merge-pr does', () => {
  const close = section(docPass, '## Close a plan');
  assert.match(close, /ended by anything but a letter or digit/);
  assert.match(mergePr, /ended by anything but a letter or digit/);
});

test('the Archived line\'s placeholder names the docs its rule names', () => {
  const arch = section(planFolder, '## Archiving a plan');
  assert.match(arch, /Current: <links to the ADRs and the docs that now describe the feature, or "the code">/);
});

test('the close-out moves slice maps with their relative paths', () => {
  const close = section(docPass, '## Close a plan');
  assert.match(close, /keeping each file's path relative to the plan folder/);
  assert.match(close, /slices\/S<n>-<name>\//);
});

test('the README names the agents merge-pr and documentation-pass bring in Manual mode', () => {
  const readme = read('README.md');
  const para = readme.slice(readme.indexOf('Agents install for Claude Code and Cursor.'));
  const line = para.slice(0, para.indexOf('\n'));
  assert.match(line, /`documentation-scholar` \(through `\/documentation-pass`\)/, 'merge-pr brings documentation-scholar');
  assert.match(line, /`\/git-commit` \(and so [^)]*`\/documentation-pass`\) brings `git-master`/, 'documentation-pass brings git-master');
});

test('U1.3: the PR body carries the Close-out line', () => {
  assert.match(read('skills/implement/pr-body.md'), /^Close-out: follows this merge \| Close-out: after <open slice IDs> merge$/m);
});

const block = stepBlock(mergePr, '**Roadmap row.**', '## Mode B');
const ROADMAP = (rows) => `# Plan\n\n## §0.3 Roadmap\n*updated 2026-12-09*\n\n| Slice | Bucket | Stories | Blocked by | Status | Tracker | Published |\n|---|---|---|---|---|---|---|\n${rows}\n## §0.4 Frozen scope\n`;
function planState(sh, readme, slice) {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'plan-state-')));
  dirs.push(d);
  const file = path.join(d, 'README.md');
  fs.writeFileSync(file, readme);
  const args = path.join(d, 'args');
  fs.writeFileSync(args, `${file}\n${slice}\n`);
  const script = path.join(d, 'state.sh');
  fs.writeFileSync(script, block.replaceAll('<args>', args));
  const r = spawnSync(sh, [script], { cwd: d, encoding: 'utf8' });
  return `${r.stdout}${r.stderr}`;
}

for (const sh of shells) {
  test(`${sh}: U1.6 the plan-state lines: one slice, done`, () => {
    const out = planState(sh, ROADMAP('| S1 x | Now | US-1 | — | done | | |\n'), 'S1');
    assert.match(out, /^roadmap: S1 done$/m, 'the existing line is unchanged');
    assert.match(out, /^last: S1$/m);
    assert.match(out, /^open: none$/m);
    assert.match(out, /^plan: complete$/m);
  });

  test(`${sh}: U1.6 the last slice merging first leaves the earlier one open`, () => {
    const out = planState(sh, ROADMAP('| S5 a | Now | US-1 | — | in progress | | |\n| S6 b | Now | US-2 | — | done | | |\n'), 'S6');
    assert.match(out, /^last: S6$/m);
    assert.match(out, /^open: S5$/m);
    assert.match(out, /^plan: open$/m);
  });

  test(`${sh}: U1.6 a dropped last slice doesn't count, and slice numbers compare as numbers`, () => {
    const out = planState(sh, ROADMAP('| S2 a | Now | US-1 | — | done | | |\n| S10 b | Now | US-2 | — | done | | |\n| S11 c | Later | US-3 | — | dropped | | |\n'), 'S10');
    assert.match(out, /^last: S10$/m);
    assert.match(out, /^open: none$/m);
    assert.match(out, /^plan: complete$/m);
  });

  test(`${sh}: U1.6 a dropped slice in the template's form, dropped (D-n), doesn't count`, () => {
    const out = planState(sh, ROADMAP('| S1 a | Now | US-1 | — | done | | |\n| S2 b | Later | US-2 | — | dropped (D-4) | | |\n'), 'S1');
    assert.match(out, /^last: S1$/m);
    assert.match(out, /^open: none$/m);
    assert.match(out, /^plan: complete$/m);
  });

  test(`${sh}: U1.6 status case and emphasis don't change the state`, () => {
    const out = planState(sh, ROADMAP('| S1 a | Now | US-1 | — | Done | | |\n| S2 b | Now | US-2 | — | `done` | | |\n| S3 c | Later | US-3 | — | **Dropped (D-9)** | | |\n'), 'S2');
    assert.match(out, /^last: S2$/m);
    assert.match(out, /^plan: complete$/m);
  });

  test(`${sh}: U1.6 a status that only starts like done is still open`, () => {
    const out = planState(sh, ROADMAP('| S1 a | Now | US-1 | — | done | | |\n| S2 b | Now | US-2 | — | donemaybe | | |\n'), 'S1');
    assert.match(out, /^open: S2$/m);
    assert.match(out, /^plan: open$/m);
  });

  test(`${sh}: U1.6 punctuation after done or dropped still ends the first word`, () => {
    const out = planState(sh, ROADMAP('| S1 a | Now | US-1 | — | done. | | |\n| S2 b | Now | US-2 | — | done: merged | | |\n| S3 c | Now | US-3 | — | done—see PR | | |\n| S4 d | Later | US-4 | — | dropped: D-3 | | |\n| S5 e | Later | US-5 | — | Dropped. | | |\n'), 'S3');
    assert.match(out, /^last: S3$/m);
    assert.match(out, /^open: none$/m);
    assert.match(out, /^plan: complete$/m);
  });

  test(`${sh}: U1.6 a letter or digit after done or dropped keeps the slice open`, () => {
    const out = planState(sh, ROADMAP('| S1 a | Now | US-1 | — | done | | |\n| S2 b | Now | US-2 | — | done2 | | |\n| S3 c | Later | US-3 | — | droppedx | | |\n'), 'S1');
    assert.match(out, /^last: S3$/m);
    assert.match(out, /^open: S2 S3$/m);
    assert.match(out, /^plan: open$/m);
  });

  test(`${sh}: U1.6 every slice dropped: nothing open, the plan is finished`, () => {
    const out = planState(sh, ROADMAP('| S1 a | Now | US-1 | — | dropped (D-2) | | |\n'), 'S1');
    assert.match(out, /^last: none$/m);
    assert.match(out, /^open: none$/m);
    assert.match(out, /^plan: complete$/m);
  });

  test(`${sh}: U1.6 a §0.3 table with no rows is not a finished plan`, () => {
    const out = planState(sh, ROADMAP(''), 'S1');
    assert.match(out, /^roadmap: S1 has no row$/m);
    assert.match(out, /^plan: open$/m);
  });

  test(`${sh}: U1.6 no §0.3 table prints no plan state`, () => {
    const out = planState(sh, '# Plan\n\nNotes only.\n', 'S1');
    assert.match(out, /^roadmap: none \(no §0\.3 table\)$/m);
    assert.doesNotMatch(out, /^plan: /m);
  });
}

test('U1.7: a standalone discussion doc stays local, folds into a plan, and is linked', () => {
  const where = section(discussion, '## Where it lives');
  assert.match(where, /`git rev-parse --git-path info\/exclude`/, 'the repository\'s own exclude file, which a submodule keeps outside its checkout');
  assert.match(where, /local/i);
  assert.match(discussion, /fold/i);
  assert.match(discussion, /never committed/i);
  assert.match(discussion, /clickable/i);
  assert.match(discussion, /absolute path/i);
  assert.match(discussion, /code block/i);
});

test('U1.8: every agent is told what is current, and every document is linked', () => {
  for (const [name, doc] of [['workflow section', workflow], ['plan-folder', planFolder], ['implement', implement], ['pr-review', prReview], ['discussion-doc', discussion]]) {
    assert.match(doc, /`_archive\/`/, `${name} names the archive`);
    assert.match(doc, /history/i, `${name} says it is history`);
  }
  assert.match(workflow, /search/i, 'the workflow section says to leave it out of searches');
  for (const [name, doc] of [['rounds', rounds], ['plan-implementation', planImpl], ['plan-feature', planFeature]]) {
    assert.match(doc, /clickable/i, `${name} links documents`);
    assert.match(doc, /absolute path/i, `${name} uses absolute paths`);
  }
  assert.match(section(opening, '## 5. Pause (read and ask)'), /link line/i);
});

// The repository itself, after U1.9 and U1.10.
const plansDir = new URL('docs/plans/', root);
const archiveDir = new URL('docs/plans/_archive/', root);
const filesUnder = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const p = path.join(dir, e.name);
  return e.isDirectory() ? filesUnder(p) : [p];
});

test('U1.9: devkit\'s finished plans are archived, each file with its Archived line', () => {
  // Later close-outs add their own plans here, so check these five are in, not that nothing else is.
  const archived = fs.readdirSync(archiveDir);
  for (const slug of ['consult-peers', 'discussion-docs', 'review-followups', 'review-loop', 'skill-workflow']) {
    assert.ok(archived.includes(slug), `${slug} is archived`);
  }
  for (const f of filesUnder(archiveDir.pathname).filter((f) => f.endsWith('.md') && !f.endsWith('.map.md'))) {
    assert.match(fs.readFileSync(f, 'utf8'), /^> \*\*Archived \d{4}-\d{2}-\d{2}\*\* — history, not current\. Current: /, f);
  }
  for (const slug of fs.readdirSync(plansDir).filter((s) => s !== '_archive')) {
    const readme = path.join(plansDir.pathname, slug, 'README.md');
    if (!fs.existsSync(readme)) continue;
    assert.doesNotMatch(fs.readFileSync(readme, 'utf8'), /^- \*\*Step:\*\* complete/m, `${slug} is finished but not archived`);
  }
  const repoReadme = read('README.md');
  assert.doesNotMatch(repoReadme, /docs\/plans\/(consult-peers|discussion-docs|review-followups|review-loop|skill-workflow)\//);
});

test('U1.10: the ADR for archiving plans exists and stands alone', () => {
  const adr = read('docs/adr/0003-finished-plans-are-archived.md');
  assert.match(adr, /^# /m);
  assert.match(adr, /_archive\//);
  assert.doesNotMatch(adr, /^Origin:/m);
  assert.doesNotMatch(adr, /docs\/plans\/(_archive\/)?doc-lifecycle/, 'it links to no plan');
});
