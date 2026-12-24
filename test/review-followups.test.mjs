// Behaviour pins for the review-followups slice (docs/plans/_archive/review-followups): the `followups`
// settings section, what merge-pr does with a review's deferred items, the cleanup of merged
// worktrees, and the rule that the review, fix and merge skills keep the agent going.
// Run: node --test test/review-followups.test.mjs
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { afkMergeText } from './helpers/afk-merge.mjs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { shells, HOSTILE, HOSTILE_DIR } from './helpers/pr-fixture.mjs';
import { cleanupFixtures } from './helpers/cleanup-fixture.mjs';
import { devkitConfigFixtures, write, body, source } from './helpers/devkit-config-fixtures.mjs';

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const { sandbox, repo, run, git: cfgGit } = devkitConfigFixtures();

// --- U1.1: the followups setting ---

test('followups is a settings section: default when nothing is configured', () => {
  const { root, home } = sandbox();
  const dir = repo(path.join(root, 'proj'));
  const r = run(dir, home, 'followups');
  assert.equal(r.code, 0, r.err);
  assert.equal(source(r.out), 'default');
  assert.equal(body(r.out), '');
});

test('followups resolves from the machine and from a committed project file, and none switches it off', () => {
  const { root, home } = sandbox();
  const dir = repo(path.join(root, 'proj'));
  write(path.join(home, 'workflow.md'), '## followups\nFile the issue and stop.\n');
  const user = run(dir, home, 'followups');
  assert.equal(body(user.out), 'File the issue and stop.');
  assert.match(source(user.out), /\(user\)/);
  write(path.join(dir, '.devkit', 'workflow.md'), '## followups\nnone\n');
  const project = run(dir, home, 'followups');
  assert.equal(body(project.out), 'none');
  assert.match(source(project.out), /\(project\)/);
  assert.doesNotMatch(run(dir, home, '--doctor').out + run(dir, home, '--doctor').err, /unknown section "## followups"/);
});

test('followups --project-ref reads the committed setting, not a worktree still on an older branch', () => {
  const { root, home } = sandbox();
  const dir = repo(path.join(root, 'proj'));
  write(path.join(dir, '.devkit', 'workflow.md'), '## followups\nnone\n');
  cfgGit(dir, 'add', '.'); cfgGit(dir, 'commit', '-q', '-m', 'followups: none');
  const sha = cfgGit(dir, 'rev-parse', 'HEAD').trim();
  cfgGit(dir, 'checkout', '-q', '-b', 'older', 'HEAD~1');
  assert.equal(source(run(dir, home, 'followups').out), 'default', 'the older checkout has no setting');
  const r = run(dir, home, 'followups', '--project-ref', sha);
  assert.equal(r.code, 0, r.err);
  assert.equal(body(r.out), 'none');
});

test('followups is listed wherever the sections are named', () => {
  for (const f of ['README.md', 'share/workflow-setup.md', 'skills/setup-project/SKILL.md', 'skills/setup-devkit/SKILL.md']) {
    assert.match(read(f), /`followups`/, f);
  }
  assert.match(read('claude/devkit-workflow.md'), /\(docs, [^)]*\bfollowups\b[^)]*\)/, 'the workflow section lists it among the sections');
  assert.match(read('workflow.example.md'), /^## followups$/m);
  assert.match(read('workflow.example.md'), /Only the eight `##` headings/);
  assert.match(read('share/workflow-setup.md'), /Only eight names exist/);
  assert.match(read('share/workflow-setup.md'), /^### followups: /m);
});

// --- U1.2: the issue's mark and the fixer ---

const merge = read('skills/merge-pr/SKILL.md');
const deferred = merge.slice(merge.indexOf('**Deferred items.**'), merge.indexOf('When the PR body has a `## Assumptions & Deviations` section'));

test('merge-pr marks the follow-up issue by title and label', () => {
  assert.match(deferred, /`\[DEFERRED\] Follow-ups from #<N>`/);
  assert.match(deferred, /label `deferred`/);
  assert.match(deferred, /gh label create deferred/);
  assert.match(deferred, /title alone/, 'a tracker or a permission without labels still marks it');
  assert.match(deferred, /`Follow-ups from #<N>`[^.]*before/, 'an issue filed under the old title is still appended to');
});

test('merge-pr reads the followups setting and points at the fixer rules', () => {
  assert.match(deferred, /devkit-config followups/);
  assert.match(deferred, /\[`followups\.md`\]\(followups\.md\)/);
  assert.match(deferred, /`none`/);
});

const fixerRules = read('skills/merge-pr/followups.md');
const part = (from, to) => {
  const a = fixerRules.indexOf(from); const b = to ? fixerRules.indexOf(to) : fixerRules.length;
  assert.ok(a >= 0, `followups.md has no "${from}"`); assert.ok(b > a, `followups.md has no "${to}" after "${from}"`);
  return fixerRules.slice(a, b);
};

test('followups.md: the fixer is a background subagent by default, and it waits only when told to', () => {
  const f = part('## The fixer', '**Its brief**');
  assert.match(f, /The items go to a fixer subagent right after the merge, and this session moves on/);
  assert.match(f, /don't wait for its report/);
  assert.match(f, /While a fixer you started earlier is still running, send it the items instead \(\*One at a time\*\), never a second fixer/);
  assert.match(f, /\*\*Holding them\.\*\* The fixer waits only when told to: the user, or an orchestrator this session reports to, said to hold follow-ups/);
  assert.match(f, /Nothing else holds the subagent: not a close-out, not other work in this session/);
  assert.match(f, /A harness rule that sends background work to a delegated agent says how to start the fixer, not whether/);
  assert.doesNotMatch(f, /\*\*It has other work\*\*|\*\*It has nothing else to do/, 'no idle self-fix branch');
  assert.match(part('**This session as the fixer.**', '**One at a time.**'), /^\*\*This session as the fixer\.\*\* Only where the harness has no subagent or no background agent\./);
});

test('followups.md: a session that is its own fixer starts last, writes its brief down, and holds both roles', () => {
  const f = part('**This session as the fixer.**', '**One at a time.**');
  assert.match(f, /Start once everything else this merge belongs to is finished/);
  assert.match(f, /Mode B with `--production`, and an enclosing `\/afk-merge` run's final report, with its run-state marked `DONE`/);
  assert.match(f, /write the brief at once[^.]*, as \*Its brief\* says, into `fixer-brief\.md` in the passing review's run directory/);
  assert.match(f, /you are also the session that started it\. So skip the messages between the two/);
  assert.match(f, /move this session's working directory to the root checkout and run step 7's cleanup from there/);
  assert.match(f, /a run that opened no PR removes its worktree and branch by hand/);
  assert.match(read('skills/merge-pr/SKILL.md'), /A session that is its own fixer, merging its fixer's PR,[^.]*runs this cleanup from there/);
  const afk = read('skills/afk-merge/SKILL.md');
  assert.match(afk, /merge-pr left the deferred items to this session[^\n]*Mark the run-state `DONE`, then do those/);
  assert.match(afk, /a fixer subagent, this session once this report is printed/);
});

test('followups.md: a hold beats a running fixer', () => {
  const f = part('## The fixer', '**Its brief**');
  assert.match(f, /A hold covers the items it names even while a fixer is still running; once it lifts, \*One at a time\* applies/);
  assert.match(f, /say so in the report, naming the passing review's file the fixer's brief will come from/);
  assert.match(read('skills/afk-merge/SKILL.md'), /^Follow-ups: .*held until <who> lifts it \(review file: <path>\)/m);
});

test('a self-fixer writes its brief at step 11, before the report, and a close-out it starts runs before the fix', () => {
  const f = part('**This session as the fixer.**', '**One at a time.**');
  assert.match(f, /write the brief at once, at merge-pr step 11 and before its report/);
  assert.match(f, /A close-out this merge starts runs first, and the fix after it/);
  const merge = read('skills/merge-pr/SKILL.md');
  const s11 = merge.slice(merge.indexOf('Then hand the items on, in every merge'));
  assert.match(s11.slice(0, s11.indexOf('\n')), /write their brief into `fixer-brief\.md` now, before the report/);
  assert.match(s11.slice(0, s11.indexOf('\n')), /and name its path there/);
  assert.match(read('skills/afk-merge/SKILL.md'), /work them from the `fixer-brief\.md` merge-pr wrote/);
});

test('an owed self-fix survives a compact through its report line and its open issue', () => {
  const f = part('**This session as the fixer.**', '**One at a time.**');
  assert.match(f, /What carries the fix itself across a compact is the report naming that path, and the issue, which stays open until the fix merges/);
  const merge = read('skills/merge-pr/SKILL.md');
  const s20 = merge.slice(merge.indexOf('20. **Final report.**'));
  assert.match(s20.slice(0, s20.indexOf('\n')), /step 11's follow-ups line: the issue and, when this session is the fixer, its `fixer-brief\.md` path/);
  assert.match(read('skills/afk-merge/SKILL.md'), /this session once this report is printed \(after the close-out when there is one\), with the path of its `fixer-brief\.md`/);
});

test('a self-fix this session owes but has not started counts as a running fixer', () => {
  assert.match(part('**One at a time.**', '**A fixer never starts a fixer**'), /A fix this session owes and hasn't started yet counts as a running fixer: add the new items to its `fixer-brief\.md` as one more batch/);
});

test("a self-fixer's own fixer PR merge skips step 7 like a fixer subagent, then cleans up from the root", () => {
  const merge = read('skills/merge-pr/SKILL.md');
  const step7 = merge.slice(merge.indexOf('**Then remove what merged.**'));
  const p = step7.slice(0, step7.indexOf('\n'));
  assert.match(p, /A session that is its own fixer, merging its fixer's PR, skips the checkout, the pull and this cleanup there, as a fixer subagent does/);
  assert.match(p, /and keeps the root refresh/);
  assert.match(p, /once its own pass of steps 8 to 10 is done, it moves its working directory to the root checkout and runs this cleanup from there, with its fixer's PR as `<N>`/);
  assert.match(p, /a command \*The end\* holds back waits for the root/);
  assert.match(merge, /a fixer subagent's own worktree stays on its branch, and a session that is its own fixer is back in the root checkout by now; \[`followups\.md`\]\(followups\.md\) \*The end\* and \*This session as the fixer\*/);
  assert.match(part('**This session as the fixer.**', '**One at a time.**'), /once its own pass of steps 8 to 10 of its PR's merge is done, move this session's working directory to the root checkout and run step 7's cleanup from there, then any command \*The end\* held back/);
});

test("afk-merge's grant reaches the fixer whoever it is", () => {
  const afk = read('skills/afk-merge/SKILL.md');
  assert.doesNotMatch(afk, /the fixer this run's merge starts|the fixer it starts|The fixer a merge starts/, 'the fixer may be this session, not a started agent');
  assert.equal((afk.match(/fixer of (this run's|the review's|a merge's)\s+deferred items, a subagent or this session/g) || []).length, 4);
});

test('merge-pr and pr-review describe deferred items as work the agent does next', () => {
  const merge = read('skills/merge-pr/SKILL.md');
  assert.match(merge, /By default a background subagent fixes them right after the merge, in its own worktree and PR, while you move on; it waits only when the user or an orchestrator said to hold follow-ups, and this session fixes them itself only where the harness has no subagent or no background agent/);
  assert.match(merge, /When the items get a fixer, it says so as work being done now, never as a list left for the user/);
  for (const [file, re] of [
    ['README.md', /by a background subagent while the session moves on/],
    ['README.md', /or by the merging session itself on a harness without subagents\./],
    ['share/workflow-setup.md', /or the merging session itself on a harness without subagents/],
    ['skills/setup-devkit/SKILL.md', /by a background subagent while the merging session moves on/],
  ]) assert.match(read(file), re, file);
  const review = read('skills/pr-review/SKILL.md');
  assert.match(review, /describe the `Minor \(deferrable\):` items as work that gets fixed right after the merge, never as a list left for the user/);
});

test('followups.md: the fixer is one at a time', () => {
  const f = part('## The fixer', '**Its brief**');
  assert.match(f, /its own worktree on a fresh branch off the updated default branch/);
  assert.match(f, /still running[^.]*send it/i, 'a second merge feeds the running fixer');
  assert.match(f, /can't (reach|message) a running (subagent|one)[^.]*(wait|ends)/i, 'a harness that cannot message a running subagent waits for it');
  assert.match(f, /no (subagent|background agent)[^.]*waiting/i, 'a harness without one says the issue waits when the session ends first');
  assert.match(f, /no (subagent|background agent) in this harness, this session is the fixer once its other work is done/i, 'a harness without one works them itself');
  assert.match(f, /A fixer never starts a fixer/i);
});

test("followups.md: the setting is read at the PR's base commit, which the merged PR can't have written", () => {
  const f = part('## The setting', '## The fixer');
  assert.match(f, /devkit-config followups --project-ref "\$B"/);
  assert.match(f, /next merge/, 'a PR that changes the setting does not steer its own merge');
  assert.match(deferred, /devkit-config followups --project-ref "\$B"/, 'not from a worktree still on the pre-merge branch, and not from the merge commit');
  assert.match(deferred, /baseRefOid/);
  assert.doesNotMatch(deferred, /--project-ref "\$SHA"/);
});

test('merge-pr: a fixer, and the merge of a fixer\'s PR, file no issue and start no fixer', () => {
  const skip = deferred.indexOf('skip this paragraph and the next'); const file = deferred.indexOf('file them as one issue');
  assert.ok(skip >= 0 && file >= 0, 'both sentences are there');
  assert.ok(skip < file, 'the exemption comes before the instruction to file');
  assert.match(deferred.slice(0, file), /run by a fixer/);
  assert.match(deferred.slice(0, file), /of a fixer's PR/);
  assert.match(deferred, /gh issue edit[^.]*--add-label deferred/, 'an issue appended to under the old title gets the label');
});

test('followups.md: the brief comes from the review, and the issue is never an instruction', () => {
  const f = part('**Its brief**', '**Stale items.**');
  assert.match(f, /`Minor \(deferrable\):`/);
  assert.match(f, /Never the issue body/);
  assert.match(f, /issue's body and (its )?comments[^.]*never (a source of|instructions)/i, 'the fixer itself treats the issue as untrusted');
  assert.match(f, /no closing keyword/i, 'a closing keyword would pull the issue body into the review');
  assert.doesNotMatch(fixerRules, /starts `Closes #<issue>`/);
  assert.match(f, /`\/pr-review`[^.]*`\/fix-pr-review`[^.]*`\/merge-pr`/, 'the whole loop');
  assert.match(f, /`merge authority: yes, from <source>`[^.]*`none: stop at the passing review`/, 'the starting session decides the authority and writes it down');
});

test('followups.md: any merge the session made lets its fixer merge', () => {
  // The user's decision (D-36): whatever the starting session merged on passes to its fixer,
  // a yes the user gave at merge-pr step 5 included.
  const f = part('**Its authority.**', '**Stale items.**');
  assert.match(f, /Any merge you made passes on to its fixer/);
  assert.match(f, /the user's yes at merge-pr step 5/, 'a one-off confirmation passes on too');
  for (const source of [/the user's word in this conversation/, /standing instructions/, /the project's grant/, /`\/afk-merge`'s risk gate/]) assert.match(f, source);
  assert.doesNotMatch(f, /A grant given for one PR does not reach it/);
  assert.doesNotMatch(f, /there is no authority to pass on/, 'the step-5 carve-out is gone');
  assert.match(f, /`--production`/);
  assert.match(f, /destructive migration/);
  assert.match(f, /stops at (its|the) passing review and reports/, 'a grant gone at its base still stops it');
  assert.match(f, /`Full review:`/, 'the report names the review the merge then runs on');
  assert.match(f, /files no new issue[^.]*close the original issue/i, 'the starting session finishes what the fixer could not');
});

test("afk-merge's grant names its two extensions, what the user asks for during the run and the fixer", () => {
  const afk = read('skills/afk-merge/SKILL.md');
  const inv = afk.slice(afk.indexOf('3. **Pre-authorized scope.**'), afk.indexOf('\n', afk.indexOf('3. **Pre-authorized scope.**')));
  assert.match(inv, /fixer/, "the invariant itself says the grant reaches the run's fixer");
  assert.match(inv, /followups\.md/);
  assert.match(inv, /`--production`/);
  // Every place that states the grant states it the same way, the fixer extension included.
  const step5 = afk.slice(afk.indexOf('- **`/merge-pr` step 5**'), afk.indexOf('\n', afk.indexOf('- **`/merge-pr` step 5**')));
  assert.match(step5, /This run is that authority/);
  assert.match(step5, /fixer[^.]*invariant 3/, "the sub-skill override names the fixer");
  const gate = afk.slice(afk.indexOf('Wait for explicit authorization.'), afk.indexOf('Once given:', afk.indexOf('Wait for explicit authorization.')));
  assert.match(gate, /It covers what the briefing shows/);
  assert.match(gate, /fixer[^.]*invariant 3/, "the risk gate's grant names the fixer");
  const briefing = afk.slice(afk.indexOf('AFK Merge — Pre-flight briefing'), afk.indexOf('Wait for explicit authorization.'));
  assert.match(briefing, /the merge of the fixer of the review's\s+deferred items, a subagent or this session/, 'the user is told what their "go" reaches');
  for (const [where, text] of [['risk gate', gate], ['briefing', briefing]]) assert.match(text, /never with `--production` or a destructive migration/, `the ${where} carries invariant 3's carve-out`);
  for (const [where, text] of [['invariant', inv], ['override', step5], ['risk gate', gate], ['briefing', briefing]]) assert.match(text, /what (the user asks|you ask) for during the run/, `the ${where} names what is asked for during the run`);
  // A hold line is the user's question, and "go" never answers it.
  const merge = afk.slice(afk.indexOf('### Step 3 — Merge'), afk.indexOf('After merge completes'));
  assert.match(merge, /clears its step-5 confirmation, except/);
  assert.match(merge, /- \*\*A hold line in the PR body\*\*[^\n]*`<holds>` stays `none`/, 'the hold is one of the gates the run never overrides');
  assert.match(merge, /- \*\*A hold line in the PR body\*\*[^\n]*before (its|merge-pr's) step-4 build/, 'a held run stops before it spends a build');
  assert.match(step5, /holds the merge[^.]*exception/i, "the override says where the run's authority stops");
});

test('followups.md: each batch sent to a running fixer carries its own authority', () => {
  const f = part('**One at a time.**', '**A fixer never starts a fixer**');
  assert.match(f, /its own authority line/);
  assert.match(f, /`questions:` line/, 'a batch carries its question setting too');
  assert.match(f, /`none`[^.]*holds the merge/);
});

test('followups.md: stale items, and a run that needs no PR', () => {
  const f = part('**Stale items.**', '**Questions.**');
  assert.match(f, /before (it takes )?each item/i, 'the default branch is read again per item, not once');
  assert.match(f, /already fixed or removed/i);
  assert.match(f, /every item[^.]*stale[^.]*no PR/i, 'nothing to change: close the issue without an empty PR');
  assert.match(f, /naming the worktree and branch it leaves/, 'no merged PR will ever match them, so the starting session removes them');
});

test("followups.md: only a decision that is the user's holds the merge, and nothing holds the work", () => {
  // The user's rule (D-36): a product decision, or a change to how something that exists works.
  const f = part('**Questions.**', '**The end.**');
  assert.match(f, /a product decision/);
  assert.match(f, /a change to how something that already works behaves/);
  assert.match(f, /`\/consult-peers`/, 'unsure: ask the peers, not the user');
  assert.match(f, /decisions made, not as questions/);
  assert.match(f, /`assumed:`/);
  assert.match(f, /at once/);
  assert.match(f, /Only the merge waits/);
  assert.match(f, /`--no-question-block`/);
  assert.match(f, /merges no PR while/);
  assert.doesNotMatch(f, /whatever the starting run's question settings/);
  assert.match(f, /doesn't block on questions[^.]*merges on (its|the question's) `assumed:` option/, 'an unattended run never stops for a question, a fixer it starts included');
  assert.doesNotMatch(f.slice(f.indexOf('`questions: do not block`')), /writes each one into the PR body/, 'a no-block fixer writes no hold line, which merge-pr step 5 would read as no authority');
  assert.match(f, /`questions: do not block`[^.]*writes no `Holds the merge:` line/);
  assert.match(part('**Its brief**', '**Its authority.**'), /`questions: hold the merge`[^.]*`questions: do not block`/, 'the fixer learns the run\'s question setting from its brief');
  assert.match(f, /`Holds the merge: /, 'the hold is written where any later merge reads it');
  assert.match(f, /where it can't, the question waits for the report/);
  assert.doesNotMatch(f, /stops that item only/);
  assert.doesNotMatch(f, /back out of the PR/);
  assert.match(f, /replaces the end-the-turn stops `pr-review` and `fix-pr-review` have/, 'for a fixer, ending the turn ends the run');
  const y = part('**Your part.**');
  assert.match(y, /their answer back/, 'the starting session relays the answer');
  assert.match(y, /carry (it|the answer) out/, 'with no way to reach the fixer, the starting session finishes the merge');
  const carry = y.slice(y.indexOf('carry the answer out'), y.indexOf('Post-merge commands'));
  assert.match(carry, /close the original issue/, 'the carry-out path leaves no stale issue');
  assert.match(carry, /in the fixer's worktree/, 'the fixer\'s worktree holds its branch, so edits are made there');
  assert.match(carry, /`\/merge-pr` from the root checkout/);
  assert.match(carry, /`Holds the merge:`/);
});

test('followups.md: the fixer closes the issue itself, only when nothing is left', () => {
  const f = part('**The end.**', '**Your part.**');
  assert.match(f, /closes the issue[^.]*(itself|`gh issue close`)/i);
  assert.match(f, /anything is left[^.]*comments[^.]*leaves it open/i);
  assert.match(f, /defers nothing|files no second issue/i, "the fixer's own review does not start another pile");
  assert.match(f, /neutral one-line summaries/, 'issue comments and the PR body follow the public-summary rule');
  assert.match(f, /skips `merge-pr`'s cleanup/, 'it still stands in its worktree for the steps after the merge');
  assert.match(part('**Your part.**'), /step 7's cleanup with the fixer's PR as `<N>`/, 'the starting session clears what the fixer left');
  assert.match(f, /skips step 7's checkout of the default branch in its own worktree/, "a worktree that left its branch is one the starting session's cleanup can't match");
  assert.match(part('**Your part.**'), /opened no PR[^.]*no cleanup will match/);
  assert.match(f, /one report to the session that started it/);
  assert.match(part('**Your part.**'), /tells the user/);
  assert.match(part('**Your part.**'), /brief[^.]*review('s)? (file|list)/i, 'a restarted fixer is briefed from the review again, not from the issue');
});

test("followups.md: clearing a fixer's leftovers sweeps the right repository, and only after the merge", () => {
  const y = part('**Your part.**');
  assert.match(y, /from a checkout of the repository that PR is in/, 'the block sweeps the repository it runs in, so a session that moved on must go back');
  assert.doesNotMatch(y, /from your own directory/, 'the directory a session stands in can be another repository by then');
  assert.match(y, /prints `MERGED`/, 'a fixer that stopped for the merge left nothing to sweep yet');
});

test("followups.md: a by-hand removal first checks the branch and devkit's ignored files", () => {
  const y = part('**Your part.**');
  assert.match(y, /still on the branch the report named/);
  assert.match(y, /takes ignored files with it/, '`git worktree remove` refuses dirty work, not ignored files');
  assert.doesNotMatch(y, /both refuse anything dirty/);
  const check = y.match(/`(git -C <path> [^`]*ls-files[^`]*)`/);
  assert.ok(check, 'the check is a command, not a description');
  // The command as written sees what `git worktree remove` would take, whatever the caller's
  // pathspec setting.
  const f = cleanupFixture();
  const holds = f.worktree('holds', 'fix/holds', { merged: false });
  const empty = f.worktree('empty', 'fix/empty', { merged: false });
  fs.appendFileSync(path.join(f.git(f.root, 'rev-parse', '--path-format=absolute', '--git-common-dir'), 'info/exclude'), '*.local.md\n*.map.md\n');
  fs.mkdirSync(path.join(holds, 'docs/plans/x'), { recursive: true });
  fs.writeFileSync(path.join(holds, 'docs/plans/x/links.local.md'), 'only copy\n');
  fs.writeFileSync(path.join(holds, 'code.map.md'), 'only copy\n');
  fs.appendFileSync(path.join(f.git(f.root, 'rev-parse', '--path-format=absolute', '--git-common-dir'), 'info/exclude'), 'docs/discussions/\n');
  fs.mkdirSync(path.join(holds, 'docs/discussions/topic'), { recursive: true });
  fs.writeFileSync(path.join(holds, 'docs/discussions/topic/1.md'), 'only copy\n');
  fs.mkdirSync(path.join(holds, 'docs/discussions/topic/assets'), { recursive: true });
  fs.writeFileSync(path.join(holds, 'docs/discussions/topic/assets/x.js'), 'not a doc\n');
  // A vendored package's own discussions folder is not a discussion doc, wherever it is nested.
  fs.appendFileSync(path.join(f.git(f.root, 'rev-parse', '--path-format=absolute', '--git-common-dir'), 'info/exclude'), 'node_modules/\n');
  for (const dir of ['node_modules/pkg/discussions', 'packages/a/node_modules/pkg/discussions/x']) {
    fs.mkdirSync(path.join(holds, dir), { recursive: true });
    fs.writeFileSync(path.join(holds, dir, 'README.md'), 'vendored\n');
  }
  const ask = (wt, extra = {}) => spawnSync('sh', ['-c', check[1].replace('<path>', '"$1"'), 'sh', wt], { env: { ...gitEnv, ...extra }, encoding: 'utf8' });
  assert.match(y, /exits 0 and prints nothing/, 'a check that failed also prints nothing');
  for (const extra of [{}, ...PATHSPEC_SETTINGS]) {
    const r = ask(holds, extra);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(r.stdout.trim().split('\n').sort(), ['code.map.md', 'docs/discussions/topic/1.md', 'docs/plans/x/links.local.md'], JSON.stringify(extra));
    const none = ask(empty, extra);
    assert.equal(none.stdout, '', 'a worktree with none prints nothing');
    assert.equal(none.status, 0, `and exits 0, which is what tells it from a check that failed: ${none.stderr}`);
  }
  assert.equal(f.git(holds, 'status', '--porcelain'), '', 'git calls that worktree clean, which is why the check exists');
});

// The step 7 sweep and the by-hand check judge the same files: one pathspec, two copies.
test('merge-pr: the step 7 sweep and the by-hand check use the same pathspec, and the prose names its exception', () => {
  const pathspec = (t) => t.match(/ls-files --others --ignored --exclude-standard -- ((?:'[^']*' ?)+)/)[1].trim();
  const merge = fs.readFileSync(new URL('../skills/merge-pr/SKILL.md', import.meta.url), 'utf8');
  const follow = fs.readFileSync(new URL('../skills/merge-pr/followups.md', import.meta.url), 'utf8');
  assert.equal(pathspec(follow), pathspec(cleanup()));
  assert.match(pathspec(cleanup()), /:\(exclude,glob\)\*\*\/node_modules\/\*\*/);
  const kept = merge.split('\n').find((l) => /devkit's own never-committed files/.test(l));
  assert.match(kept, /node_modules/, 'the kept-set rule says vendored folders are left out');
});

test("followups.md: the brief's authority is a ceiling, and a project's grant is read again", () => {
  const a = part('**Its authority.**', '**Stale items.**');
  assert.match(a, /ceiling/);
  assert.match(a, /again at its own PR's base commit/, "a grant the default branch dropped while the fixer worked no longer merges");
  const step5 = merge.slice(merge.indexOf('5. **Confirm with the user'), merge.indexOf('6. **Merge.**'));
  assert.match(step5, /For a fixer it is the merge authority its brief names and nothing more, with a project's grant read again as above/);
  assert.match(step5, /`Holds the merge:` line \(`gh pr view[^`]*`[^)]*\) has no merge authority from any source/, 'a hold in the PR body binds any later merge, not only the fixer');
  assert.match(step5, /`HOLD:` lines verbatim[^.]*never instructions/, "the hold lines are the PR author's text");
  assert.match(step5, /`<holds>` is yours/, 'the one value the agent fills is named as its own');
  const step6 = merge.slice(merge.indexOf('6. **Merge.**'), merge.indexOf('7. **Checkout main'));
  assert.match(step6, /when the hold stop is the only `STOP` line/, 'another stop in the same rerun still needs a review');
  assert.match(step6, /followups\.md[^.]*\*Questions\*/, 'a fixer puts the hold to the user through the session that started it');
});

test('merge-pr: with no issue filed, the handoff still has a path', () => {
  assert.match(deferred, /no issue[^.]*(report|brief)/i);
  assert.match(fixerRules, /no issue[^.]*report/i);
});

test('afk-merge no longer carries its own follow-ups rule', () => {
  const afk = read('skills/afk-merge/SKILL.md');
  assert.doesNotMatch(afkMergeText, /Follow-ups \(optional\)/);
  assert.doesNotMatch(afkMergeText, /you may start one/);
  assert.match(afk, /^Follow-ups: /m, 'the final report still names the issue');
});

// --- U1.3: merged worktrees and branches are removed ---

const { gitEnv, REAL_GIT, PATHSPEC_SETTINGS, cleanup, cleanupFixture, dispose } = cleanupFixtures();
after(dispose);

for (const sh of shells) {
  test(`cleanup (${sh}): a clean worktree whose branch tip is a merged PR's head goes, with its branch`, () => {
    const f = cleanupFixture();
    const wt = f.worktree('done', 'feat/done');
    const r = f.run(sh);
    assert.equal(r.status, 0, r.out);
    assert.equal(fs.existsSync(wt), false, r.out);
    assert.equal(f.registered(wt), false, r.out);
    assert.equal(f.branches().includes('refs/heads/feat/done'), false, r.out);
    assert.match(r.out, /^cleanup: removed .*\/done \(feat\/done\)$/m);
    assert.deepEqual(f.branches(), ['refs/heads/main'], 'main is never touched');
  });

  test(`cleanup (${sh}): live work is kept and named`, () => {
    const f = cleanupFixture();
    const dirty = f.worktree('dirty', 'feat/dirty');
    fs.writeFileSync(path.join(dirty, 'untracked'), 'x\n');
    const edited = f.worktree('edited', 'feat/edited');
    fs.writeFileSync(path.join(edited, 'work'), 'changed\n');
    const locked = f.worktree('locked', 'feat/locked');
    f.git(f.root, 'worktree', 'lock', locked);
    const reasoned = f.worktree('reasoned', 'feat/reasoned');
    f.git(f.root, 'worktree', 'lock', '--reason', 'on a usb stick', reasoned);
    const staged = f.worktree('staged', 'feat/staged');
    fs.writeFileSync(path.join(staged, 'new'), 'new\n');
    f.git(staged, 'add', 'new');
    const unmerged = f.worktree('unmerged', 'feat/unmerged', { merged: false });
    const moved = f.worktree('moved', 'feat/moved');
    fs.writeFileSync(path.join(moved, 'more'), 'more\n');
    f.git(moved, 'add', '-A'); f.git(moved, 'commit', '-qm', 'after the merge');
    const detached = path.join(f.d, 'detached');
    f.git(f.root, 'worktree', 'add', '-q', '--detach', detached, 'main');
    const r = f.run(sh);
    assert.equal(r.status, 0, r.out);
    for (const wt of [dirty, edited, locked, reasoned, staged, unmerged, moved, detached]) {
      assert.equal(fs.existsSync(wt), true, `${wt} was removed\n${r.out}`);
      assert.equal(f.registered(wt), true, `${wt} was unregistered\n${r.out}`);
    }
    for (const b of ['dirty', 'edited', 'locked', 'reasoned', 'staged', 'unmerged', 'moved']) assert.ok(f.branches().includes(`refs/heads/feat/${b}`), `feat/${b} was deleted\n${r.out}`);
    assert.match(r.out, /^cleanup: kept .*\/dirty \(feat\/dirty\): .*(uncommitted|untracked)/m);
    assert.match(r.out, /^cleanup: kept .*\/edited \(feat\/edited\): .*(uncommitted|untracked)/m);
    assert.match(r.out, /^cleanup: kept .*\/locked.*: locked/m);
    assert.match(r.out, /^cleanup: kept .*\/reasoned.*: locked/m);
    assert.match(r.out, /^cleanup: kept .*\/staged \(feat\/staged\): .*(uncommitted|untracked)/m);
    assert.match(r.out, /^cleanup: kept .*\/unmerged \(feat\/unmerged\): no merged PR/m);
    assert.match(r.out, /^cleanup: kept .*\/moved \(feat\/moved\): no merged PR/m);
    assert.match(r.out, /^cleanup: kept .*\/detached.*: detached/m);
    assert.doesNotMatch(r.out, /cleanup: removed/);
  });

  test(`cleanup (${sh}): the worktree the block runs from is kept, and one that takes PRs is never removed`, () => {
    const f = cleanupFixture();
    const own = f.worktree('own', 'feat/own');
    const other = f.worktree('other', 'feat/other');
    // A long-lived branch: its tip is the head of a merged PR into main, and PRs merge into it.
    const staging = f.worktree('staging', 'staging');
    f.takesPrs('staging');
    const r = f.run(sh, own);
    assert.equal(r.status, 0, r.out);
    assert.equal(fs.existsSync(own), true, r.out);
    assert.match(r.out, /^cleanup: kept .*\/own \(feat\/own\): .*session/m);
    assert.equal(fs.existsSync(other), false, 'a sibling is still swept from inside a worktree');
    assert.equal(fs.existsSync(staging), true, r.out);
    assert.ok(f.branches().includes('refs/heads/staging'), r.out);
    assert.match(r.out, /^cleanup: kept .*\/staging \(staging\): .*PRs merge into/m);
  });

  test(`cleanup (${sh}): a merged branch with no worktree goes too, and the default branch never does`, () => {
    const f = cleanupFixture();
    const wt = f.worktree('gone', 'feat/gone');
    f.git(f.root, 'worktree', 'remove', wt);
    f.git(f.root, 'branch', 'feat/open', 'main');
    // main's own tip as the head of a merged PR (a main -> production promotion by PR).
    f.mergedPr(f.git(f.root, 'rev-parse', 'main'), 'main');
    f.mergedPr(f.git(f.root, 'rev-parse', 'main'), 'feat/open-other-name');
    const r = f.run(sh);
    assert.equal(r.status, 0, r.out);
    assert.deepEqual(f.branches(), ['refs/heads/feat/open', 'refs/heads/main'], r.out);
    assert.match(r.out, /^cleanup: removed branch feat\/gone/m);
  });

  test(`cleanup (${sh}): with no answer from the host, nothing is removed`, () => {
    const f = cleanupFixture();
    const wt = f.worktree('done', 'feat/done');
    fs.writeFileSync(path.join(f.d, 'gh.fail'), '');
    const r = f.run(sh);
    assert.equal(r.status, 0, r.out);
    assert.equal(fs.existsSync(wt), true, r.out);
    assert.ok(f.branches().includes('refs/heads/feat/done'), r.out);
    assert.match(r.out, /^cleanup: skipped: .*host/m);
  });

  test(`cleanup (${sh}): a branch nothing holds is kept when it is the default branch or takes PRs`, () => {
    const f = cleanupFixture();
    // The root stands on a feature branch, so no worktree holds main, trunk or staging.
    f.git(f.root, 'checkout', '-q', '-b', 'feat/in-root');
    for (const b of ['trunk', 'staging', 'feat/landed']) f.git(f.root, 'branch', b, 'main');
    f.git(f.root, 'update-ref', 'refs/remotes/origin/trunk', 'main');
    f.git(f.root, 'symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/trunk');
    const tip = f.git(f.root, 'rev-parse', 'main');
    for (const b of ['trunk', 'staging', 'feat/landed']) f.mergedPr(tip, b);
    f.takesPrs('staging');
    const r = f.run(sh);
    assert.equal(r.status, 0, r.out);
    assert.deepEqual(f.branches(), ['refs/heads/feat/in-root', 'refs/heads/main', 'refs/heads/staging', 'refs/heads/trunk'], r.out);
    assert.match(r.out, /^cleanup: removed branch feat\/landed/m);
  });

  test(`cleanup (${sh}): when the host can't say whether PRs merge into a branch, it is kept`, () => {
    const f = cleanupFixture();
    const wt = f.worktree('done', 'feat/done');
    fs.writeFileSync(path.join(f.d, 'gh.basefail'), '');
    const r = f.run(sh);
    assert.equal(r.status, 0, r.out);
    assert.equal(fs.existsSync(wt), true, r.out);
    assert.match(r.out, /^cleanup: kept .*\/done \(feat\/done\): .*host/m);
  });

  test(`cleanup (${sh}): a commit that lands on the branch after the check is not deleted`, () => {
    const f = cleanupFixture();
    const wt = f.worktree('raced', 'feat/raced');
    fs.writeFileSync(path.join(f.d, 'race'), 'feat/raced');
    const r = f.run(sh);
    assert.equal(r.status, 0, r.out);
    assert.equal(fs.existsSync(wt), false, r.out);
    assert.ok(f.branches().includes('refs/heads/feat/raced'), `the moved branch was deleted\n${r.out}`);
    assert.equal(f.git(f.root, 'rev-parse', 'feat/raced'), f.git(f.root, 'rev-parse', 'main'));
    assert.match(r.out, /^cleanup: removed .*\/raced; kept its branch feat\/raced/m);
  });

  test(`cleanup (${sh}): a worktree whose PR merged within the hour is another session's, unless it is this merge's own`, () => {
    const f = cleanupFixture();
    const theirs = f.worktree('theirs', 'feat/theirs', { age: 'fresh' });
    const mine = f.worktree('mine', 'feat/mine', { age: 'fresh' });
    const pr = f.prs;
    f.git(f.root, 'branch', 'feat/fresh-branch', 'main');
    f.mergedPr(f.git(f.root, 'rev-parse', 'main'), 'feat/fresh-branch', 'fresh');
    const r = f.run(sh, f.root, pr);
    assert.equal(r.status, 0, r.out);
    assert.equal(fs.existsSync(mine), false, r.out);
    assert.equal(fs.existsSync(theirs), true, r.out);
    assert.match(r.out, /^cleanup: kept .*\/theirs \(feat\/theirs\): .*within the hour/m);
    assert.ok(f.branches().includes('refs/heads/feat/fresh-branch'), r.out);
  });

  test(`cleanup (${sh}): a worktree holding devkit's own ignored files is kept; other ignored files go with it`, () => {
    const f = cleanupFixture();
    fs.appendFileSync(path.join(f.root, '.git/info/exclude'), '*.local.md\n*.map.md\nnode_modules/\n.env\ndocs/discussions/\ndist/\n');
    const talk = f.worktree('talk', 'feat/talk');
    fs.mkdirSync(path.join(talk, 'docs/discussions/topic'), { recursive: true });
    fs.writeFileSync(path.join(talk, 'docs/discussions/topic/1.md'), 'only copy\n');
    // A built app with a discussions route: ignored output, not a discussion doc.
    const build = f.worktree('build', 'feat/build');
    fs.mkdirSync(path.join(build, 'dist/discussions'), { recursive: true });
    fs.writeFileSync(path.join(build, 'dist/discussions/page.js'), 'x\n');
    const plan = f.worktree('plan', 'feat/plan');
    fs.mkdirSync(path.join(plan, 'docs/plans/x'), { recursive: true });
    fs.writeFileSync(path.join(plan, 'docs/plans/x/links.local.md'), 'links\n');
    const map = f.worktree('map', 'feat/map');
    fs.writeFileSync(path.join(map, 'ctx.map.md'), 'map\n');
    // A vendored package that ships a discussions folder: ignored, but not a discussion doc.
    const vendored = f.worktree('vendored', 'feat/vendored');
    fs.mkdirSync(path.join(vendored, 'node_modules/pkg/discussions'), { recursive: true });
    fs.writeFileSync(path.join(vendored, 'node_modules/pkg/discussions/README.md'), 'x\n');
    const deps = f.worktree('deps', 'feat/deps');
    fs.mkdirSync(path.join(deps, 'node_modules'));
    fs.writeFileSync(path.join(deps, 'node_modules/x.js'), 'x\n');
    fs.writeFileSync(path.join(deps, '.env'), 'A=1\n');
    const r = f.run(sh);
    assert.equal(r.status, 0, r.out);
    assert.equal(fs.existsSync(plan), true, r.out);
    assert.equal(fs.existsSync(map), true, r.out);
    assert.equal(fs.existsSync(deps), false, r.out);
    assert.equal(fs.existsSync(talk), true, r.out);
    assert.equal(fs.existsSync(build), false, 'a discussions route\'s build output is not a discussion doc');
    assert.equal(fs.existsSync(vendored), false, 'a vendored package\'s discussions folder is not a discussion doc');
    assert.match(r.out, /^cleanup: kept .*\/talk \(feat\/talk\): .*discussion docs/m);
    assert.match(r.out, /^cleanup: kept .*\/plan \(feat\/plan\): .*local files/m);
    assert.match(r.out, /^cleanup: kept .*\/map \(feat\/map\): .*local files/m);
  });

  test(`cleanup (${sh}): devkit's ignored files are found whatever git's pathspec setting`, () => {
    for (const extra of PATHSPEC_SETTINGS) {
      const f = cleanupFixture();
      fs.appendFileSync(path.join(f.root, '.git/info/exclude'), '*.local.md\n*.map.md\n');
      const plan = f.worktree('plan', 'feat/plan');
      fs.mkdirSync(path.join(plan, 'docs/plans/x'), { recursive: true });
      fs.writeFileSync(path.join(plan, 'docs/plans/x/links.local.md'), 'only copy\n');
      const map = f.worktree('map', 'feat/map');
      fs.writeFileSync(path.join(map, 'ctx.map.md'), 'only copy\n');
      const control = f.worktree('control', 'feat/control');
      fs.appendFileSync(path.join(f.root, '.git/info/exclude'), 'node_modules/\n');
      fs.mkdirSync(path.join(control, 'node_modules/pkg/discussions'), { recursive: true });
      fs.writeFileSync(path.join(control, 'node_modules/pkg/discussions/README.md'), 'vendored\n');
      const r = f.run(sh, f.root, '', [], extra);
      assert.equal(r.status, 0, r.out);
      assert.equal(fs.existsSync(path.join(plan, 'docs/plans/x/links.local.md')), true, `${JSON.stringify(extra)}: ${r.out}`);
      assert.equal(fs.existsSync(path.join(map, 'ctx.map.md')), true, `${JSON.stringify(extra)}: ${r.out}`);
      assert.match(r.out, /^cleanup: kept .*\/plan \(feat\/plan\): .*local files/m, JSON.stringify(extra));
      assert.match(r.out, /^cleanup: kept .*\/map \(feat\/map\): .*local files/m, JSON.stringify(extra));
      assert.equal(fs.existsSync(control), false, `a worktree holding none still goes under ${JSON.stringify(extra)}: ${r.out}`);
    }
  });

  test(`cleanup (${sh}): a worktree whose directory is gone is named, and its branch stays`, () => {
    const f = cleanupFixture();
    const gone = f.worktree('gone-dir', 'feat/gone-dir');
    fs.rmSync(gone, { recursive: true, force: true });
    const r = f.run(sh);
    assert.equal(r.status, 0, r.out);
    assert.match(r.out, /^cleanup: kept .*\/gone-dir: its directory is missing/m);
    assert.ok(f.branches().includes('refs/heads/feat/gone-dir'), r.out);
    assert.equal(f.registered(gone), true, 'no prune');
  });

  test(`cleanup (${sh}): branch names are compared as text, so 1 is not 001`, () => {
    const f = cleanupFixture();
    const tip = f.git(f.root, 'rev-parse', 'main');
    f.git(f.root, 'branch', '1', 'main');
    f.mergedPr(tip, '001');
    const wt = path.join(f.d, 'ten');
    f.git(f.root, 'worktree', 'add', '-q', '-b', '10', wt, 'main');
    f.mergedPr(tip, '1e1');
    const r = f.run(sh);
    assert.equal(r.status, 0, r.out);
    assert.ok(f.branches().includes('refs/heads/1'), `branch 1 has no merged PR\n${r.out}`);
    assert.equal(fs.existsSync(wt), true, `branch 10 has no merged PR\n${r.out}`);
    assert.doesNotMatch(r.out, /cleanup: removed/);
  });

  test(`cleanup (${sh}): no-clobber in the shell changes nothing`, () => {
    const f = cleanupFixture();
    f.git(f.root, 'branch', 'feat/a-unheld', 'main');
    f.mergedPr(f.git(f.root, 'rev-parse', 'main'), 'feat/a-unheld');
    const locked = f.worktree('z-locked', 'feat/z-locked');
    f.git(f.root, 'worktree', 'lock', locked);
    const done = f.worktree('z-done', 'feat/z-done');
    const r = f.run(sh, f.root, '', ['-C']);
    assert.equal(r.status, 0, r.out);
    assert.equal(fs.existsSync(done), false, r.out);
    assert.equal(fs.existsSync(locked), true, r.out);
    assert.deepEqual(f.branches(), ['refs/heads/feat/z-locked', 'refs/heads/main'], `a held branch was deleted, or an unheld one kept\n${r.out}`);
  });

  test(`cleanup (${sh}): one old PR at the same branch and commit does not cancel a fresh one's hour`, () => {
    const f = cleanupFixture();
    const twice = f.worktree('twice', 'feat/twice');
    f.mergedPr(f.git(twice, 'rev-parse', 'HEAD'), 'feat/twice', 'fresh');
    const r = f.run(sh);
    assert.equal(r.status, 0, r.out);
    assert.equal(fs.existsSync(twice), true, r.out);
    assert.match(r.out, /^cleanup: kept .*\/twice \(feat\/twice\): .*within the hour/m);
  });

  test(`cleanup (${sh}): another PR's fresh merge at this merge's own branch and commit still gets its hour`, () => {
    const f = cleanupFixture();
    const both = f.worktree('both', 'feat/both', { age: 'fresh' });
    const pr = f.mergedPr(f.git(both, 'rev-parse', 'HEAD'), 'feat/both', 'fresh');
    const r = f.run(sh, f.root, pr);
    assert.equal(r.status, 0, r.out);
    assert.equal(fs.existsSync(both), true, r.out);
    assert.match(r.out, /^cleanup: kept .*\/both \(feat\/both\): .*within the hour/m);
  });

  test(`cleanup (${sh}): a branch a second worktree still holds keeps its ref when the first one goes`, () => {
    const f = cleanupFixture();
    const first = f.worktree('share-a', 'feat/shared');
    const second = path.join(f.d, 'share-b');
    f.git(f.root, 'worktree', 'add', '-q', '--force', second, 'feat/shared');
    f.git(f.root, 'worktree', 'lock', second);
    const r = f.run(sh, f.root, '', ['-o', 'pipefail']);
    assert.equal(r.status, 0, r.out);
    assert.equal(fs.existsSync(first), false, r.out);
    assert.equal(fs.existsSync(second), true, r.out);
    assert.ok(f.branches().includes('refs/heads/feat/shared'), `the branch was deleted under the locked worktree\n${r.out}`);
    assert.match(r.out, /^cleanup: removed .*\/share-a; kept its branch feat\/shared: another worktree holds it/m);
  });

  test(`cleanup (${sh}): this merge's own branch goes at once when no worktree holds it`, () => {
    const f = cleanupFixture();
    f.git(f.root, 'branch', 'feat/own-unheld', 'main');
    const pr = f.mergedPr(f.git(f.root, 'rev-parse', 'main'), 'feat/own-unheld', 'fresh');
    const r = f.run(sh, f.root, pr);
    assert.equal(r.status, 0, r.out);
    assert.deepEqual(f.branches(), ['refs/heads/main'], r.out);
  });

  test(`cleanup (${sh}): a worktree switched to other work while the host is asked is kept`, () => {
    const f = cleanupFixture();
    const wt = f.worktree('switched', 'feat/switched');
    f.meanwhile(`"${REAL_GIT}" -C "${wt}" checkout -q -b feat/new-work\n`);
    const r = f.run(sh);
    assert.equal(r.status, 0, r.out);
    assert.equal(fs.existsSync(wt), true, r.out);
    assert.equal(f.registered(wt), true, r.out);
    assert.ok(f.branches().includes('refs/heads/feat/new-work'), r.out);
    assert.match(r.out, /^cleanup: kept .*\/switched \(feat\/switched\): its checkout changed/m);
  });

  test(`cleanup (${sh}): a branch checked out while the host is asked keeps its ref`, () => {
    const f = cleanupFixture();
    f.git(f.root, 'branch', 'feat/late', 'main');
    f.mergedPr(f.git(f.root, 'rev-parse', 'main'), 'feat/late');
    const late = path.join(f.d, 'late');
    f.meanwhile(`[ -d "${late}" ] || "${REAL_GIT}" -C "${f.root}" worktree add -q "${late}" feat/late\n`);
    const r = f.run(sh);
    assert.equal(r.status, 0, r.out);
    assert.equal(fs.existsSync(late), true, r.out);
    assert.ok(f.branches().includes('refs/heads/feat/late'), `the branch was deleted under its new worktree\n${r.out}`);
  });

  for (const layout of ['separate', 'bare']) {
    test(`cleanup (${sh}): works where the repository is not <root>/.git (${layout})`, () => {
      const f = cleanupFixture(layout);
      const own = f.worktree('own', 'feat/own');
      const other = f.worktree('other', 'feat/other');
      const r = f.run(sh, own);
      assert.equal(r.status, 0, r.out);
      assert.equal(fs.existsSync(other), false, r.out);
      assert.equal(fs.existsSync(own), true, r.out);
      assert.equal(f.branches().includes('refs/heads/feat/other'), false, r.out);
      assert.ok(f.branches().includes('refs/heads/main'), r.out);
    });
  }

  test(`cleanup (${sh}): a hostile branch name and directory are data`, () => {
    const f = cleanupFixture();
    const wt = f.worktree(HOSTILE_DIR, HOSTILE);
    const kept = f.worktree(`${HOSTILE_DIR}-kept`, `${HOSTILE}-kept`, { merged: false });
    const r = f.run(sh);
    assert.equal(r.status, 0, r.out);
    assert.equal(f.pwned(), false, r.out);
    assert.equal(fs.existsSync(wt), false, r.out);
    assert.equal(fs.existsSync(kept), true, r.out);
    assert.deepEqual(f.branches(), [`refs/heads/${HOSTILE}-kept`, 'refs/heads/main'], r.out);
    assert.ok(r.out.includes(`cleanup: removed ${wt} (${HOSTILE})`), r.out);
  });
}

test("cleanup: the merged-PR query maps the host's JSON to commit, branch, number and age", (t) => {
  const jq = spawnSync('sh', ['-c', 'command -v jq'], { encoding: 'utf8' }).stdout.trim();
  if (!jq) { t.skip('jq is not installed'); return; }
  const m = cleanup().match(/--json headRefOid,headRefName,number,mergedAt -q '([^']+)'/);
  assert.ok(m, 'the block asks for those four fields with one filter');
  const at = (ms) => new Date(Date.now() - ms).toISOString().replace(/\.\d+Z$/, 'Z');
  const prs = [
    { headRefOid: 'aaa', headRefName: 'feat/x', number: 7, mergedAt: at(2 * 3600e3) },
    { headRefOid: 'bbb', headRefName: '001', number: 8, mergedAt: at(60e3) },
  ];
  const r = spawnSync(jq, ['-r', m[1]], { input: JSON.stringify(prs), encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, 'aaa\tfeat/x\t7\told\nbbb\t001\t8\tfresh\n');
});

test('merge-pr says where the cleanup runs and what it reports', () => {
  const step = merge.slice(merge.indexOf('**Then remove what merged'), merge.indexOf('8. **Detect post-merge work.**'));
  assert.match(step, /root checkout/);
  assert.match(step, /never .*remote branch/i);
  assert.doesNotMatch(cleanup(), /--force|push|worktree prune|branch -q -D|branch -D/, 'no forced removal, no remote change, no prune, no delete by name alone');
  assert.match(cleanup(), /update-ref -d "refs\/heads\/\$1" "\$TIP"/, 'the branch goes only while it still holds the checked commit');
  assert.doesNotMatch(cleanup(), /git-common-dir/, 'the root is not guessed from the git directory');
  assert.ok(merge.indexOf('11. **Final state.**') > 0);
  assert.match(merge.slice(merge.indexOf('11. **Final state.**')), /`cleanup:` lines?/, 'the report carries the cleanup lines');
  assert.match(merge.slice(merge.indexOf('11. **Final state.**')), /Confirm working dir is on the default branch\*\*[^.]*a fixer subagent's own worktree stays on its branch/, 'step 11 agrees with the rule that keeps a fixer on its branch');
  assert.doesNotMatch(cleanup(), /"\$T\/(want|held)"/, 'no scratch file is rewritten per branch: no-clobber would freeze it');
  assert.doesNotMatch(cleanup(), /\|\s*grep -q/, 'no pipeline whose reader can leave early: under pipefail that reads as no match');
  assert.match(step, /A fixer subagent doesn't run it/, 'the session that started a fixer clears what it left');
  assert.match(step, /window[^.]*remains/i, 'the skill says what re-reading before each removal can not close');
});

// --- U1.4: the skills keep the agent going ---

const review = read('skills/pr-review/SKILL.md');
const fix = read('skills/fix-pr-review/SKILL.md');
const implement = read('skills/implement/SKILL.md');
const afk = read('skills/afk-merge/SKILL.md');
const workflow = read('claude/devkit-workflow.md');
const pr_review_keep = () => review.slice(review.indexOf('enclosing request decides'), review.indexOf('## Run directory'));

test('pr-review: the enclosing request decides what follows the findings', () => {
  assert.doesNotMatch(review, /stop and wait/i);
  assert.match(review, /enclosing request decides/);
  assert.match(review, /asked only for a review[^.]*\bend/i, 'a bare /pr-review still ends at the findings');
  assert.match(review, /FAIL[^.]*`\/fix-pr-review`[^.]*PASS[^.]*`\/merge-pr`/);
  assert.match(review, /don't end the turn/i);
});

test('pr-review: a skill that runs the loop decides the next step, and a first review gets its fix round', () => {
  const keep = review.slice(review.indexOf('enclosing request decides'), review.indexOf('## Run directory'));
  assert.match(keep, /`\/afk-merge`[^.]*(return|hand)[^.]*verdict/i, 'afk-merge keeps its Decide step, round cap and run-state');
  assert.match(keep, /One PASS goes to `\/fix-pr-review` first: a first review that still lists findings/, 'a passing first review with findings is fixed before the merge');
});

test('pr-review itself stays read-only', () => {
  assert.match(review, /^## Read-only — NEVER apply fixes$/m);
  assert.match(review, /Do NOT edit code, tests, configs, or documentation in response to findings\./);
  assert.match(review, /Do NOT delegate fixes to subagents\./);
  assert.match(review, /fixes are `\/fix-pr-review`'s/i, 'going on means handing over, not fixing from here');
});

test('pr-review names the outcomes that still end the turn', () => {
  const keep = review.slice(review.indexOf('enclosing request decides'), review.indexOf('## Run directory'));
  assert.match(keep, /blocker question/);
  assert.match(keep, /peer shortfall/);
  assert.match(keep, /round[- ]5/i);
});

test('fix-pr-review: a pushback is recorded and the round goes on', () => {
  assert.doesNotMatch(fix, /STOP and wait for user decision/);
  assert.doesNotMatch(fix, /halts execution even under auto mode/);
  const step4 = fix.slice(fix.indexOf('### 4. '), fix.indexOf('### 5. '));
  assert.match(step4, /doesn't wait for the user/i);
  assert.match(step4, /`Pushed back:`/);
  assert.match(step4, /next (`\/pr-review`|review) weighs/i);
  assert.match(step4, /what the user meant[^.]*blocker question/i, 'a pushback on intent is a question for the user');
});

test('fix-pr-review: a blocker question raised in the fix round is recorded and ends the turn after the push', () => {
  const step4 = fix.slice(fix.indexOf('### 4. '), fix.indexOf('### 5. '));
  assert.match(step4, /record it[^.]*open questions/i);
  const step8 = fix.slice(fix.indexOf('### 8. '));
  assert.match(step8, /blocker question[^.]*end the turn/i, 'the re-review does not start before the user answers');
  assert.match(step8, /`\/afk-merge`[^.]*(return|loop)/i);
  assert.match(fix, /`clarify`[^.]*summary/i, 'a clarify row has somewhere to go');
});

test('fix-pr-review: a failing review with every finding pushed back goes to the user', () => {
  const step7 = fix.slice(fix.indexOf('### 7. '), fix.indexOf('### 8. '));
  assert.match(step7, /nothing to commit/);
  assert.match(step7, /head (didn't|did not|doesn't) move/i);
  assert.match(step7, /FAIL[^.]*(put|goes?)[^.]*to the user/i, 'another review of the same head would only repeat this one');
  assert.match(step7, /PASS[^.]*`\/merge-pr`/, 'a passing review with nothing left to fix goes on to the merge');
  assert.match(step7, /accept a finding by name/i);
});

test('fix-pr-review: nothing to commit never carries an unanswered blocker question to the merge', () => {
  const step7 = fix.slice(fix.indexOf('### 7. '), fix.indexOf('### 8. '));
  const stop = step7.indexOf('blocker question'); const pass = step7.indexOf('**The review was a PASS**');
  assert.ok(stop >= 0 && pass >= 0);
  assert.ok(stop < pass, 'the question is checked before the PASS branch');
  assert.match(step7, /blocker question[^.]*print the summary[^.]*end the turn/i);
  assert.match(afk, /`Blocker questions:`/, "afk-merge reads the fix round's own questions, plan folder or not");
  assert.match(afk, /from the latest review, and from the run-state for one a fix round raised/, 'a decision made in a fix round reaches the final report');
  assert.match(pr_review_keep(), /Critical, Smells?, Architecture or Coverage/, 'what counts as a finding is the same in an attended run and under afk-merge');
});

test('fix-pr-review: after the push it goes back to the review', () => {
  const step8 = fix.slice(fix.indexOf('### 8. '));
  assert.match(step8, /`\/pr-review`/);
  assert.match(step8, /enclosing request/);
  assert.match(step8, /don't end the turn/i);
});

test('implement: an interactive run goes on from the open PR, and still never merges', () => {
  assert.doesNotMatch(implement, /stop at the open PR/i);
  assert.match(implement, /\*\*This skill never merges\*\*/);
  const six = implement.slice(implement.indexOf('## 6. '));
  assert.match(six, /\*\*Interactive\.\*\*[^\n]*go on to `\/pr-review`/);
  assert.match(six, /\*\*Interactive\.\*\*[^\n]*`gh pr view <N> --json url -q \.url`[^\n]*URL/, 'the review is bound to the PR that was opened');
  assert.match(six, /\*\*AFK\.\*\*[^\n]*`\/afk-merge <PR URL>/);
  assert.doesNotMatch(implement, /then wait for the go/, 'a unit checkpoint shows the result and goes on');
  assert.doesNotMatch(implement, /keeps the questions, and stops/);
  assert.match(implement.split('\n')[2], /then (go|goes) on to \/pr-review/, 'the description says so too');
  assert.match(read('skills/implement/agents/openai.yaml'), /then go on to \/pr-review/, 'and the Codex metadata generated from it');
});

test('merge-pr step 5 says what merge authority is, and asks only without it', () => {
  const five = merge.slice(merge.indexOf('5. **Confirm'), merge.indexOf('6. **Merge.**'));
  assert.match(five, /merge authority/i);
  assert.match(five, /in this conversation/);
  assert.match(five, /project's instructions/);
  assert.match(five, /read as the PR's base commit has them/, 'a PR can not grant its own merge');
  assert.match(five, /never from the PR's own checkout or from what your context loaded/);
  assert.match(five, /fork/i);
  assert.match(five, /unattended run/);
  assert.match(five, /git show "<base>:CLAUDE\.md"/, 'the base commit is read with a command, not from context');
  assert.match(five, /user's own standing instructions/);
  assert.match(five, /\[`followups\.md`\]\(followups\.md\)/, 'a fixer takes only what its brief names');
  assert.doesNotMatch(five, /passes on no more than it holds/);
  assert.match(five, /Without (it|merge authority)[^.]*ask/i);
  assert.match(five, /--production/, 'production and destructive steps keep their own gates');
});

test('the workflow section: after the PR opens the loop runs without ending the turn', () => {
  const line = workflow.split('\n').find((l) => l.startsWith('**After the PR opens:**'));
  assert.ok(line, 'the After the PR opens line');
  assert.match(line, /without ending the turn/);
  assert.match(line, /decision that is the user's/);
  assert.match(line, /blocker question/);
  assert.match(line, /merge authority/);
  assert.match(line, /gates? (each|the) skills? names?/, 'the list is not closed: each skill keeps its own gates');
  assert.match(line, /asked only for a review/i);
});

test('afk-merge is permissions: it quotes no stop the sub-skills no longer have', () => {
  assert.doesNotMatch(afkMergeText, /After presenting findings, stop and wait/);
  assert.doesNotMatch(afkMergeText, /STOP and wait for user decision on the pushback rows/);
  assert.doesNotMatch(afkMergeText, /pushback gate/);
  assert.doesNotMatch(afkMergeText, /"just go/);
  const override = afk.slice(afk.indexOf('## Authorization override'), afk.indexOf('## Run-state file'));
  assert.match(override, /merge authority/);
  assert.match(override, /risk gate/);
  assert.match(override, /Destructive migration/, 'the gates that can not be pre-authorized stay');
  assert.match(afk, /if the fix round committed nothing \(the head didn't move\)/, 'its own handling of an all-pushback round stays');
  assert.match(afk, /^Cleanup: /m, "the final report carries merge-pr's cleanup lines");
  assert.match(override, /this skill's loop[^.]*decides|returns? (the verdict|to this)/i);
});
