import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { isolatedGitEnv } from './helpers/git-env.mjs';
import { prFixture, setGh, setIssues, pushCommit, runScript, pwned, shells, stepBlock, upperSchemeRemote, installDevkitConfig, HOSTILE } from './helpers/pr-fixture.mjs';

const skill = fs.readFileSync(process.env.MERGE_PR_SKILL || new URL('../skills/merge-pr/SKILL.md', import.meta.url), 'utf8');
const review = fs.readFileSync(new URL('../skills/pr-review/SKILL.md', import.meta.url), 'utf8');

const isolated = isolatedGitEnv('merge-gate-home-');
installDevkitConfig(isolated.home);
const fixtures = [];
after(() => { isolated.cleanup(); for (const f of fixtures) fs.rmSync(f.d, { recursive: true, force: true }); });

// The base's review policy as pr-review records it: its step 0 setup, then the capture block that
// follows it, run as documented. merge-pr must reach the same hash on its own.
function reviewPolicy(f, sh = shells[0]) {
  const run = fs.mkdtempSync(path.join(f.d, 'run-'));
  const fill = (block) => block.replaceAll('<pr>', '7').replaceAll('<run>', run);
  const setup = runScript(f, sh, 'setup.sh', fill(stepBlock(review, '0. **Set up.**', '1. **Intent sources.**')), f.wt);
  assert.doesNotMatch(setup, /STOP/, setup);
  const out = runScript(f, sh, 'policy.sh', fill(stepBlock(review, '0. **Set up.**', '1. **Intent sources.**', 1)), f.wt);
  assert.doesNotMatch(out, /STOP/, out);
  const policy = fs.readFileSync(path.join(run, 'pr/POLICY'), 'utf8').trim();
  assert.match(policy, /^[0-9a-f]{40,64}$/, policy);
  return { policy, run };
}

// A PR #7 fixture, its review policy taken before the test changes anything. `before` runs first,
// to give the base a state the review then sees.
function fixture(before = () => {}) {
  const f = prFixture(isolated.env);
  fixtures.push(f);
  before(f);
  Object.assign(f, reviewPolicy(f));
  return f;
}

// The review file merge-pr reads, in the review's run directory as pr-review writes it. Each part
// can be overridden to model a stale or malformed review.
function writeFinal(f, { verdict = 'Verdict: PASS', url = 'https://example.invalid/acme/web/pull/7', head = f.head, base = `Base: main @ ${f.mb}`, policy = `Policy: ${f.policy}`, security = 'Security: pass', questions = '## Questions for the human\n- none\n' } = {}) {
  const finalMd = path.join(f.run, 'final.md');
  fs.writeFileSync(finalMd, `PR #7 — Review\n\n${verdict}\n\nPR: ${url}\n\nReviewed head: ${head}\n\n${base}\n\n${policy}\n\n${security}\n\nRe-review: REDUNDANT — x\n\nCritical (must fix before merge):\n\n${questions}\nNotes:\n- codex: 0 findings folded\n`);
  return finalMd;
}

// A commit on the PR's base branch that the PR now targets.
function advanceBase(f, file, content) {
  setGh(f, { baseRefOid: pushCommit(f, 'main', 'refs/heads/main', file, content) });
}

// The documented gate, run as an agent runs it: one shell call with <N> and <final.md> filled in.
function gate(f, sh, opts) {
  const finalMd = writeFinal(f, opts);
  const block = stepBlock(skill, '**Review passed on this head.**', '4. **Local production-build gate');
  assert.equal([...skill.slice(skill.indexOf('**Review passed on this head.**'), skill.indexOf('4. **Local production-build gate')).matchAll(/```bash/g)].length, 1, 'the gate is one block');
  return runScript(f, sh, 'gate.sh', block.replaceAll('<N>', '7').replaceAll('<final.md>', finalMd), f.g);
}

function accepted(out, f) {
  assert.match(out, new RegExp(`accepted head: ${f.head}`), out);
  assert.doesNotMatch(out, /STOP/, out);
}

function refused(out, why) {
  assert.match(out, why, out);
  assert.doesNotMatch(out, /accepted head/, out);
}

for (const sh of shells) {
  test(`${sh}: a hostile branch name is data, and the PR repo is fetched through its matching remote`, () => {
    const f = fixture();
    accepted(gate(f, sh), f);
    assert.ok(!pwned(f), 'the branch name ran as shell');
  });

  // URL schemes are case-insensitive; the remote that names the PR's repository may spell its
  // scheme in capitals, and only that remote can fetch here.
  test(`${sh}: a remote whose URL scheme is in capitals still names the PR's repository`, () => {
    const f = fixture();
    upperSchemeRemote(f);
    accepted(gate(f, sh), f);
  });

  test(`${sh}: non-blocking questions don't hold the merge`, () => {
    const f = fixture();
    accepted(gate(f, sh, { questions: '## Questions for the human\n- blocker: false — Rename the flag? — options: keep / rename (raised by agy)\n' }), f);
  });

  test(`${sh}: with the no-block override, blocker questions and their assumptions pass`, () => {
    const f = fixture();
    accepted(gate(f, sh, { questions: '## Questions for the human\n- blocker: true — Cap retries at 3 or 5? — options: 3 / 5 (raised by codex)\n  assumed: 3, the PRD default\n' }), f);
  });

  // Every PR gets the security check beside its review, so a review that ran without one, or whose
  // check failed or was cut short, doesn't cover the merge.
  for (const [what, security] of [['no security check', ''], ['a failed security check', 'Security: fail'], ['an unfinished security check', 'Security: incomplete'], ['words after the result', 'Security: pass, except for the export route']]) {
    test(`${sh}: a passing review with ${what} is a hard stop`, () => {
      const f = fixture();
      refused(gate(f, sh, { security }), /STOP: the review has no passing security check/);
    });
  }

  test(`${sh}: a review of another PR is a hard stop`, () => {
    const f = fixture();
    refused(gate(f, sh, { url: 'https://example.invalid/acme/api/pull/7' }), /STOP: the review is of another PR/);
  });

  test(`${sh}: an unrelated commit on the base branch does not stale the review`, () => {
    const f = fixture();
    setGh(f, { baseRefOid: pushCommit(f, 'main', 'refs/heads/main', 'unrelated') });
    accepted(gate(f, sh), f);
  });

  // The base's review policy: review-rules and docs resolved at the base, and the PR body's Tier
  // lines. A change there after the review voids its PASS; nothing else on the base does.
  test(`${sh}: the base adding a review rule after the review is a hard stop`, () => {
    const f = fixture();
    advanceBase(f, '.devkit/workflow.md', '## review-rules\nPaths under src/billing/ are always deep.\n');
    refused(gate(f, sh), /STOP: the base's review policy changed after the review/);
  });

  test(`${sh}: the base changing where plans live after the review is a hard stop`, () => {
    const f = fixture((f) => advanceBase(f, '.devkit/workflow.md', '## docs\nPlans live in docs/plans/.\n'));
    advanceBase(f, '.devkit/workflow.md', '## docs\nPlans live in plans/.\n');
    refused(gate(f, sh), /STOP: the base's review policy changed after the review/);
  });

  // Tier lines count however the body formats them, the way pr-review's tier picker reads them.
  test(`${sh}: a PR body raising its tier in a bulleted bold line is a hard stop`, () => {
    const f = fixture();
    setGh(f, { body: 'Fixes the thing.\n\n- **Tier:** deep\n' });
    refused(gate(f, sh), /STOP: the base's review policy changed after the review/);
  });

  test(`${sh}: a PR body reformatting the same tier keeps the review`, () => {
    const f = fixture();
    setGh(f, { body: 'Fixes the thing, reworded.\n\n  - **Tier:** Standard.\n' });
    accepted(gate(f, sh), f);
  });

  // The body's Slice: and Design: lines pick the active slice, whose design doc sets a tier, so
  // pointing them at another slice after the review voids it; reformatting them doesn't.
  const sliced = (design) => `Slice: docs/plans/auto/slices/S1/slice.md\nDesign: ${design}\nTier: standard\n`;
  test(`${sh}: a PR body pointing its Design line at another slice after the review is a hard stop`, () => {
    const f = fixture((f) => setGh(f, { body: sliced('docs/plans/auto/slices/S1/design.md') }));
    setGh(f, { body: sliced('docs/plans/auto/slice.md') });
    refused(gate(f, sh), /STOP: the base's review policy changed after the review/);
  });

  test(`${sh}: a PR body pointing its Slice line at another slice after the review is a hard stop`, () => {
    const f = fixture((f) => setGh(f, { body: sliced('docs/plans/auto/slices/S1/design.md') }));
    setGh(f, { body: sliced('docs/plans/auto/slices/S1/design.md').replace('S1/slice.md', 'S2-other/slice.md') });
    refused(gate(f, sh), /STOP: the base's review policy changed after the review/);
  });

  test(`${sh}: a PR body reformatting its Slice and Design lines keeps the review`, () => {
    const f = fixture((f) => setGh(f, { body: sliced('docs/plans/auto/slices/S1/design.md') }));
    setGh(f, { body: 'Reworded.\r\n\r\n- **Slice:** docs/plans/auto/slices/S1/slice.md\r\n- **design:**  docs/plans/auto/slices/S1/design.md  \r\nTier: standard\r\n' });
    accepted(gate(f, sh), f);
  });

  // The local layers (workflow.local.md) are resolved where the review ran, so merging from
  // another checkout of the repository reads the same local policy.
  const localRules = (dir) => {
    fs.mkdirSync(path.join(dir, '.devkit'), { recursive: true });
    fs.writeFileSync(path.join(dir, '.devkit/workflow.local.md'), '## review-rules\nPaths under src/billing/ are always deep.\n');
  };
  test(`${sh}: the gate reads the local policy from the checkout the review ran in`, () => {
    const f = fixture((f) => localRules(f.wt));
    accepted(gate(f, sh), f);
    assert.ok(!pwned(f));
  });

  test(`${sh}: with the reviewed checkout gone, a different local policy names both checkouts`, () => {
    const f = fixture((f) => localRules(f.wt));
    fs.writeFileSync(path.join(f.run, 'pr/WT'), `${path.join(f.d, 'gone')}\n`);
    const out = gate(f, sh);
    refused(out, /STOP: the review resolved its local policy in .*gone/);
    assert.ok(out.includes(f.g), out);
  });

  // A directory that exists but belongs to another repository is not where the review ran.
  test(`${sh}: a reviewed checkout path that now holds another repository is not read`, () => {
    const f = fixture();
    const other = path.join(f.d, 'other');
    f.git(f.d, 'init', '-q', other);
    localRules(other);
    fs.writeFileSync(path.join(f.run, 'pr/WT'), `${other}\n`);
    accepted(gate(f, sh), f);
  });

  test(`${sh}: with the reviewed checkout gone, the same local policy keeps the review`, () => {
    const f = fixture();
    fs.writeFileSync(path.join(f.run, 'pr/WT'), `${path.join(f.d, 'gone')}\n`);
    accepted(gate(f, sh), f);
  });

  // Without a Slice: or Design: path, step 1 finds the plan through the closing issue or the body's
  // Questions file: line, so those are hashed too: pointing them elsewhere voids the review. An
  // issue is named by its URL, since a number alone is the same in every repository.
  // The fixture PR is in acme/web, so WEB is its base repository and PLANS another one.
  const WEB = 'https://example.invalid/acme/web/issues/';
  const PLANS = 'https://example.invalid/acme/plans/issues/';
  test(`${sh}: a PR body that closes another issue after the review is a hard stop`, () => {
    const f = fixture((f) => setIssues(f, { [`${WEB}5`]: 'Plan: docs/plans/auto' }));
    setIssues(f, { [`${WEB}6`]: 'Plan: docs/plans/auto' });
    refused(gate(f, sh), /STOP: the base's review policy changed after the review/);
  });

  test(`${sh}: the same issue number in another repository after the review is a hard stop`, () => {
    const f = fixture((f) => setIssues(f, { [`${WEB}5`]: 'Plan: docs/plans/auto' }));
    setIssues(f, { [`${PLANS}5`]: 'Plan: docs/plans/auto' });
    refused(gate(f, sh), /STOP: the base's review policy changed after the review/);
  });

  test(`${sh}: the same closing issues in another order keep the review`, () => {
    const f = fixture((f) => setIssues(f, { [`${WEB}5`]: 'five', [`${PLANS}12`]: 'twelve' }));
    setIssues(f, { [`${PLANS}12`]: 'twelve', [`${WEB}5`]: 'five' });
    accepted(gate(f, sh), f);
  });

  // The issue's body can name the design, so editing it to point elsewhere voids the review too.
  test(`${sh}: a closing issue whose body changes after the review is a hard stop`, () => {
    const f = fixture((f) => setIssues(f, { [`${WEB}5`]: 'Design: docs/plans/auto/slices/S1/design.md' }));
    setIssues(f, { [`${WEB}5`]: 'Design: docs/plans/auto/slices/S2-other/design.md' });
    refused(gate(f, sh), /STOP: the base's review policy changed after the review/);
  });

  test(`${sh}: a closing issue unreadable at merge time is a hard stop`, () => {
    const f = fixture((f) => setIssues(f, { [`${WEB}5`]: 'five' }));
    fs.rmSync(path.join(f.d, `gh.issue.${`${WEB}5`.replace(/[^A-Za-z0-9]/g, '_')}`));
    refused(gate(f, sh), /STOP: cannot read issue https:\/\/example\.invalid\/acme\/web\/issues\/5/);
  });

  test(`${sh}: a PR body pointing its Questions file line at another plan after the review is a hard stop`, () => {
    const f = fixture((f) => setGh(f, { body: 'Fixes it.\n\nQuestions file: docs/plans/x/questions.md\n' }));
    setGh(f, { body: 'Fixes it.\n\nQuestions file: docs/plans/auto/questions.md\n' });
    refused(gate(f, sh), /STOP: the base's review policy changed after the review/);
  });

  // An external plan is a marker, not a path: the closing issue still picks it.
  test(`${sh}: an external slice whose closing issue changes after the review is a hard stop`, () => {
    const f = fixture((f) => { setGh(f, { body: 'Slice: external\nDesign: external\n' }); setIssues(f, { [`${WEB}5`]: 'five' }); });
    setIssues(f, { [`${WEB}9`]: 'five' });
    refused(gate(f, sh), /STOP: the base's review policy changed after the review/);
  });

  // A partial slice names its issue with `Part of`, which closes nothing, so it is a selector of its own.
  test(`${sh}: a partial external slice pointing its Part of line at another issue after the review is a hard stop`, () => {
    const f = fixture((f) => { setGh(f, { body: 'Slice: external\nDesign: external\nPart of #12\n' }); setIssues(f, { [`${WEB}12`]: 'twelve', [`${WEB}13`]: 'thirteen' }, []); });
    setGh(f, { body: 'Slice: external\nDesign: external\nPart of #13\n' });
    refused(gate(f, sh), /STOP: the base's review policy changed after the review/);
  });

  test(`${sh}: a Part of issue whose body changes after the review is a hard stop`, () => {
    const f = fixture((f) => { setGh(f, { body: 'Slice: external\nDesign: external\nPart of #12\n' }); setIssues(f, { [`${WEB}12`]: 'Design: S1' }, []); });
    setIssues(f, { [`${WEB}12`]: 'Design: S2' }, []);
    refused(gate(f, sh), /STOP: the base's review policy changed after the review/);
  });

  // An issue outside the PR's base repository is named by the PR's author but would be read with
  // the reviewer's credentials, and a page outside GitHub isn't an issue at all: both are hashed
  // as selector lines, never fetched. The gh stub has no body for them, so a fetch would stop.
  test(`${sh}: a cross-repository closing issue is hashed but its body is never read`, () => {
    const f = fixture((f) => setGh(f, { closingIssuesReferences: `${PLANS}5` }));
    accepted(gate(f, sh), f);
    setGh(f, { closingIssuesReferences: `${PLANS}6` });
    refused(gate(f, sh), /STOP: the base's review policy changed after the review/);
  });

  test(`${sh}: a Part of link outside the base repository is hashed but never read`, () => {
    for (const ref of [`${PLANS}3`, 'https://example.invalid/wiki/slice-1', 'https://example.invalid/acme/web/discussions/4']) {
      const f = fixture((f) => setGh(f, { body: `Slice: external\nDesign: external\nPart of ${ref}\n` }));
      accepted(gate(f, sh), f);
      setGh(f, { body: `Slice: external\nDesign: external\nPart of ${ref}0\n` });
      refused(gate(f, sh), /STOP: the base's review policy changed after the review/);
    }
  });

  test(`${sh}: an unspaced bold Design path that loses its leading underscore after the review is a hard stop`, () => {
    const f = fixture((f) => setGh(f, { body: '**Design:**_docs/plans/s1/design.md\n' }));
    setGh(f, { body: '**Design:**docs/plans/s1/design.md\n' });
    refused(gate(f, sh), /STOP: the base's review policy changed after the review/);
  });

  // A leading underscore is part of the path, not Markdown around the key.
  test(`${sh}: a Design path that loses its leading underscore after the review is a hard stop`, () => {
    const f = fixture((f) => setGh(f, { body: '**Design:** _docs/plans/s1/design.md\n' }));
    setGh(f, { body: '**Design:** docs/plans/s1/design.md\n' });
    refused(gate(f, sh), /STOP: the base's review policy changed after the review/);
  });

  test(`${sh}: an unspaced Design path that loses its leading underscore after the review is a hard stop`, () => {
    const f = fixture((f) => setGh(f, { body: 'Design:_docs/plans/s1/design.md\n' }));
    setGh(f, { body: 'Design:docs/plans/s1/design.md\n' });
    refused(gate(f, sh), /STOP: the base's review policy changed after the review/);
  });

  test(`${sh}: markup around the Design key, bold or underscored, keeps the review`, () => {
    const f = fixture((f) => setGh(f, { body: '_Design:_docs/plans/s1/design.md\n' }));
    setGh(f, { body: '**Design:** docs/plans/s1/design.md\n' });
    accepted(gate(f, sh), f);
  });

  test(`${sh}: the closing issues unreadable at merge time is a hard stop`, () => {
    const f = fixture();
    fs.rmSync(path.join(f.d, 'gh.closingIssuesReferences'));
    refused(gate(f, sh), /STOP: cannot read the PR's closing issues/);
  });

  // A merge queue merges later, against a base this gate never saw, so the policy can't be
  // rechecked at merge time: the gate stops instead.
  test(`${sh}: a base branch with a merge queue is a hard stop`, () => {
    const f = fixture();
    setGh(f, { graphql: 'true' });
    refused(gate(f, sh), /STOP: .*merge queue/);
  });

  // gh defaults to github.com; an Enterprise PR's queue setting lives on its own host, so the query
  // names the host from the verified PR URL. This stub answers only a query sent to that host.
  test(`${sh}: the merge-queue query goes to the PR's own host`, () => {
    const f = fixture();
    const real = fs.readFileSync(path.join(f.d, 'bin/gh'), 'utf8');
    fs.writeFileSync(path.join(f.d, 'bin/gh.real'), real, { mode: 0o755 });
    fs.writeFileSync(path.join(f.d, 'bin/gh'), `#!/bin/sh\nif [ "$1" = api ]; then\n  [ "$2" = --hostname ] && [ "$3" = example.invalid ] || exit 1\nfi\nexec "${f.d}/bin/gh.real" "$@"\n`, { mode: 0o755 });
    accepted(gate(f, sh), f);
  });

  test(`${sh}: an unreadable merge-queue setting is a hard stop`, () => {
    const f = fixture();
    fs.rmSync(path.join(f.d, 'gh.graphql'));
    refused(gate(f, sh), /STOP: .*merge queue/);
  });

  // Step 6 reruns the gate in the merge call itself, so a policy change during the build or the
  // wait for confirmation still stops the merge.
  function merge(f, sh, holds = 'none') {
    fs.writeFileSync(path.join(f.d, 'bin/gh'), `#!/bin/sh\ncase " $* " in *" merge "*) printf '%s\\n' "$*" >> "${f.d}/merged"; exit 0 ;; esac\nfor a in "$@"; do [ -f "${f.d}/gh.$a" ] && exec cat "${f.d}/gh.$a"; done\nexit 1\n`, { mode: 0o755 });
    const finalMd = writeFinal(f);
    const gateBlock = stepBlock(skill, '**Review passed on this head.**', '4. **Local production-build gate');
    const mergeLine = stepBlock(skill, '6. **Merge.**', '7. **Checkout main');
    const out = runScript(f, sh, 'merge.sh', (gateBlock + mergeLine).replaceAll('<N>', '7').replaceAll('<final.md>', finalMd).replaceAll('<holds>', holds), f.g);
    const merged = path.join(f.d, 'merged');
    return { out, merged: fs.existsSync(merged) ? fs.readFileSync(merged, 'utf8') : '' };
  }

  test(`${sh}: step 6 merges the accepted head when nothing changed since the gate`, () => {
    const f = fixture();
    const { out, merged } = merge(f, sh);
    assert.doesNotMatch(out, /STOP/, out);
    assert.match(merged, new RegExp(`pr merge 7 .*--match-head-commit ${f.head}`), merged);
  });

  test(`${sh}: step 6 does not merge when the policy changed after the gate`, () => {
    const f = fixture();
    accepted(gate(f, sh), f);
    advanceBase(f, '.devkit/workflow.md', '## review-rules\nPaths under src/billing/ are always deep.\n');
    const { out, merged } = merge(f, sh);
    assert.match(out, /STOP: the base's review policy changed after the review/, out);
    assert.equal(merged, '', 'merged after the policy changed');
  });

  // A `Holds the merge:` line in the PR body is a question only the user can answer (step 5). The
  // gate reads it however the body formats it, the review still stands, and step 6 merges nothing
  // while the body holds a line step 5 did not put to the user.
  const holdsOf = (out) => (out.match(/^holds: (\S+)$/m) || [])[1];

  test(`${sh}: a PR body with no hold line prints holds: none`, () => {
    const f = fixture();
    const out = gate(f, sh);
    accepted(out, f);
    assert.equal(holdsOf(out), 'none', out);
  });

  for (const line of ['Holds the merge: rename the flag?', '- **Holds the merge:** rename the flag?', '  * holds the merge: rename the flag?', '> Holds the merge: rename the flag?', '1. __Holds the merge__: rename the flag?']) {
    test(`${sh}: the gate reads a hold line written as ${JSON.stringify(line)}`, () => {
      const f = fixture();
      setGh(f, { body: `Works the deferred items.\r\n\r\n${line}\r\nTier: standard\r\n` });
      const out = gate(f, sh);
      accepted(out, f);
      assert.match(out, /^HOLD: .*rename the flag\?$/m, out);
      assert.match(holdsOf(out) || '', /^[0-9a-f]{40,64}$/, out);
    });
  }

  test(`${sh}: a hold line written as a task-list item still holds`, () => {
    const f = fixture();
    setGh(f, { body: 'Works the items.\n\n- [ ] Holds the merge: rename the flag?\nTier: standard\n' });
    const out = gate(f, sh);
    assert.match(out, /^HOLD: .*rename the flag\?$/m, out);
    assert.match(holdsOf(out) || '', /^[0-9a-f]{40,64}$/, out);
  });

  test(`${sh}: a hold line holding shell syntax is printed as data, never run`, () => {
    const f = fixture();
    setGh(f, { body: 'Fixes it.\n\n- Holds the merge: $(touch PWNED) `touch PWNED`; touch PWNED\nTier: standard\n' });
    const out = gate(f, sh);
    assert.match(out, /^HOLD: - Holds the merge: \$\(touch PWNED\) `touch PWNED`; touch PWNED$/m, out);
    const { merged } = merge(f, sh, holdsOf(out));
    assert.match(merged, /pr merge 7 /, merged);
    assert.ok(!pwned(f), 'the hold line ran as shell');
  });

  test(`${sh}: a body it can't read prints no holds value`, () => {
    const f = fixture();
    fs.rmSync(path.join(f.d, 'gh.body'));
    const out = gate(f, sh);
    assert.doesNotMatch(out, /^holds: none$/m, 'an unread body is not a body with no hold');
    assert.match(out, /^holds: unread$/m, out);
  });

  // A grep that fails reading the hold lines (exit 2) is no proof of no hold: the gate stops.
  test(`${sh}: hold lines it can't read stop the gate and the merge`, () => {
    const f = fixture();
    const real = spawnSync('sh', ['-c', 'command -v grep'], { encoding: 'utf8' }).stdout.trim();
    fs.writeFileSync(path.join(f.d, 'bin/grep'), `#!/bin/sh\nfor a in "$@"; do case $a in *'holds the merge'*) exit 2 ;; esac; done\nexec "${real}" "$@"\n`, { mode: 0o755 });
    const out = gate(f, sh);
    refused(out, /STOP: cannot read the PR body's hold lines/);
    assert.match(out, /^holds: unread$/m, out);
    const { out: mout, merged } = merge(f, sh);
    assert.match(mout, /STOP: cannot read the PR body's hold lines/, mout);
    assert.equal(merged, '', 'merged on hold lines it could not read');
  });

  test(`${sh}: an invalid <holds> on a held PR prints only its own stop`, () => {
    const f = fixture();
    setGh(f, { body: 'Fixes the thing.\n\n- Holds the merge: keep the old flag?\nTier: standard\n' });
    const { out, merged } = merge(f, sh, 'garbage');
    assert.equal(out.match(/^STOP: /gm)?.length, 1, out);
    assert.match(out, /STOP: the holds value is neither none nor a digest/, out);
    assert.equal(merged, '');
  });

  for (const [what, value] of [['left unfilled', '<holds>'], ['filled with something other than none or a digest', 'none $(touch PWNED)'], ['filled with a whole HOLD line', 'HOLD: - Holds the merge: x'], ['empty', '']]) {
    test(`${sh}: step 6 merges nothing when <holds> is ${what}`, () => {
      const f = fixture();
      const { out, merged } = merge(f, sh, value);
      assert.match(out, /STOP: the holds value is neither none nor a digest/, out);
      assert.equal(merged, '', 'merged on a holds value step 5 never gave');
      assert.ok(!pwned(f), 'the holds value ran as shell');
    });
  }

  test(`${sh}: a mention of the hold line inside a sentence holds nothing`, () => {
    const f = fixture();
    setGh(f, { body: 'Reads the `Holds the merge:` line in step 5.\n- the `Holds the merge:` check is fragile\nTier: standard\n' });
    const out = gate(f, sh);
    accepted(out, f);
    assert.equal(holdsOf(out), 'none', out);
  });

  test(`${sh}: a PR body that can't be read is no proof of no hold`, () => {
    const f = fixture();
    fs.rmSync(path.join(f.d, 'gh.body'));
    refused(gate(f, sh), /STOP: cannot read the PR body/);
    const { out, merged } = merge(f, sh);
    assert.match(out, /STOP: cannot read the PR body/, out);
    assert.equal(merged, '', 'merged on a body it could not read');
  });

  test(`${sh}: step 6 does not merge when a hold line appeared after step 5`, () => {
    const f = fixture();
    assert.equal(holdsOf(gate(f, sh)), 'none');
    setGh(f, { body: 'Fixes the thing.\n\n- Holds the merge: keep the old flag?\nTier: standard\n' });
    const { out, merged } = merge(f, sh, 'none');
    assert.match(out, /STOP: the PR body holds the merge/, out);
    assert.equal(merged, '', 'merged past a hold line');
  });

  test(`${sh}: step 6 merges a held PR once the user said yes to the lines step 5 showed`, () => {
    const f = fixture();
    setGh(f, { body: 'Fixes the thing.\n\n- Holds the merge: keep the old flag?\nTier: standard\n' });
    const shown = holdsOf(gate(f, sh));
    assert.match(shown, /^[0-9a-f]{40,64}$/);
    const { out, merged } = merge(f, sh, shown);
    assert.doesNotMatch(out, /STOP/, out);
    assert.match(merged, /pr merge 7 /, merged);
  });

  test(`${sh}: step 6 does not merge when the hold lines changed after the user's yes`, () => {
    const f = fixture();
    setGh(f, { body: 'Fixes the thing.\n\n- Holds the merge: keep the old flag?\nTier: standard\n' });
    const shown = holdsOf(gate(f, sh));
    setGh(f, { body: 'Fixes the thing.\n\n- Holds the merge: keep the old flag?\n- Holds the merge: drop the cache?\nTier: standard\n' });
    const { out, merged } = merge(f, sh, shown);
    assert.match(out, /STOP: the PR body holds the merge/, out);
    assert.equal(merged, '', 'merged past a hold the user never saw');
  });

  test(`${sh}: step 6 merges once the answered hold line is removed`, () => {
    const f = fixture();
    setGh(f, { body: 'Fixes the thing.\n\n- Holds the merge: keep the old flag?\nTier: standard\n' });
    const shown = holdsOf(gate(f, sh));
    setGh(f, { body: 'Fixes the thing.\n\nTier: standard\n' });
    const { merged } = merge(f, sh, shown);
    assert.match(merged, /pr merge 7 /, merged);
  });

  test(`${sh}: with project review rules in place, an unrelated base commit keeps the review`, () => {
    const f = fixture((f) => advanceBase(f, '.devkit/workflow.md', '## review-rules\nNo console.log.\n'));
    advanceBase(f, 'unrelated', 'x\n');
    accepted(gate(f, sh), f);
  });

  test(`${sh}: the base changing a section the review doesn't read keeps the review`, () => {
    const f = fixture((f) => advanceBase(f, '.devkit/workflow.md', '## review-rules\nNo console.log.\n'));
    advanceBase(f, '.devkit/workflow.md', '## review-rules\nNo console.log.\n\n## tracking\nnone\n');
    accepted(gate(f, sh), f);
  });

  test(`${sh}: a PR body that raises its Tier line after the review is a hard stop`, () => {
    const f = fixture();
    setGh(f, { body: 'Fixes the thing.\r\n\r\nTier: deep\r\n' });
    refused(gate(f, sh), /STOP: the base's review policy changed after the review/);
  });

  test(`${sh}: a PR body edit that leaves its Tier line alone keeps the review`, () => {
    const f = fixture();
    setGh(f, { body: 'Fixes the thing, reworded.\n\nTier: standard\n' });
    accepted(gate(f, sh), f);
  });

  test(`${sh}: a review with no Policy line is a hard stop`, () => {
    const f = fixture();
    refused(gate(f, sh, { policy: '' }), /STOP: the review has no Policy line/);
  });

  test(`${sh}: a head that moved after the review is a hard stop`, () => {
    const f = fixture();
    setGh(f, { headRefOid: pushCommit(f, HOSTILE, 'refs/pull/7/head', 'late') });
    refused(gate(f, sh), /STOP: the code changed after the review/);
  });

  test(`${sh}: a base that changed after the review is a hard stop`, () => {
    const f = fixture();
    refused(gate(f, sh, { base: `Base: main @ ${f.base.replace(/^./, (c) => (c === '0' ? '1' : '0'))}` }), /STOP: the base changed after the review/);
  });

  test(`${sh}: a PR retargeted to another base branch is a hard stop`, () => {
    const f = fixture();
    f.git(f.bare, 'branch', 'release', f.base);
    setGh(f, { baseRefName: 'release' });
    refused(gate(f, sh), /STOP: the base changed after the review/);
  });

  test(`${sh}: a FAIL verdict is a hard stop`, () => {
    const f = fixture();
    refused(gate(f, sh, { verdict: 'Verdict: FAIL' }), /STOP: the review's verdict is not PASS/);
  });

}

test('every norm() copy in merge-pr and pr-review is the same function, lowercasing before it strips', () => {
  const review = fs.readFileSync(new URL('../skills/pr-review/SKILL.md', import.meta.url), 'utf8');
  const copies = [...`${skill}\n${review}`.matchAll(/^\s*(norm\(\) \{.*\})$/gm)].map((m) => m[1]);
  assert.equal(copies.length, 3, copies.join('\n'));
  assert.equal(new Set(copies).size, 1, copies.join('\n'));
  assert.match(copies[0], /tr 'A-Z' 'a-z' \| sed/);
});

// A SHA can be on several branches and in several workflows, so the latest run for it proves
// nothing about this PR; its own check rollup for the reviewed head does.
test('the CI step gates on the PR\'s own checks for the reviewed head', () => {
  const step = skill.slice(skill.indexOf('3. **Verify'), skill.indexOf('**Review passed on this head.**'));
  assert.match(step, /statusCheckRollup,headRefOid/);
  assert.match(step, /Reviewed head:/);
  assert.match(step, /every applicable check/i);
  assert.doesNotMatch(step, /gh run list[^`]*--commit/);
  assert.doesNotMatch(step, /latest run is SUCCESS/);
});

// The required check the merge step recommends runs on the PR's own events. An issue body is part
// of the policy and editing it is not a PR event, so the step has to say that check won't see it.
test('the merge step says an issue edit never reruns the recommended required check', () => {
  const step = skill.slice(skill.indexOf('6. **Merge.**'), skill.indexOf('7. **Checkout main'));
  const para = step.split('\n').find((l) => /devkit ships no such check/.test(l));
  assert.match(para, /closing or `Part of` issue/);
  assert.match(para, /no pull-request event/);
  assert.match(para, /this skill's own recheck/);
  assert.match(para, /only for an issue in the PR's base repository/, 'the recheck reads no issue elsewhere, as step 3 says');
  assert.ok(para.indexOf('no pull-request event') < para.indexOf('devkit ships no such check'));
});
