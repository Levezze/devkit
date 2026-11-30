import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { isolatedGitEnv } from './helpers/git-env.mjs';
import { prFixture, setGh, pushCommit, runScript, pwned, shells, stepBlock, HOSTILE } from './helpers/pr-fixture.mjs';

const skill = fs.readFileSync(process.env.MERGE_PR_SKILL || new URL('../skills/merge-pr/SKILL.md', import.meta.url), 'utf8');

const isolated = isolatedGitEnv('merge-gate-home-');
const fixtures = [];
after(() => { isolated.cleanup(); for (const f of fixtures) fs.rmSync(f.d, { recursive: true, force: true }); });

function fixture() {
  const f = prFixture(isolated.env);
  fixtures.push(f);
  return f;
}

// The review file merge-pr reads. Each part can be overridden to model a stale or malformed review.
function writeFinal(f, { verdict = 'Verdict: PASS', head = f.head, base = `Base: main @ ${f.mb}`, questions = '## Questions for the human\n- none\n', before = '' } = {}) {
  const finalMd = path.join(f.d, 'final.md');
  fs.writeFileSync(finalMd, `PR #7 — Review\n\n${verdict}\n\nReviewed head: ${head}\n\n${base}\n\nRe-review: REDUNDANT — x\n\nCritical (must fix before merge):\n${before}\n${questions}\nNotes:\n- codex: 0 findings folded\n`);
  return finalMd;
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

  test(`${sh}: questions recorded as answered pass the gate`, () => {
    const f = fixture();
    accepted(gate(f, sh, { questions: '## Questions for the human\n- answered: Cap retries at 3 or 5? — 3 (recorded in questions.md)\n' }), f);
  });

  test(`${sh}: an unrelated commit on the base branch does not stale the review`, () => {
    const f = fixture();
    setGh(f, { baseRefOid: pushCommit(f, 'main', 'refs/heads/main', 'unrelated') });
    accepted(gate(f, sh), f);
  });

  test(`${sh}: a head that moved after the review is a hard stop, even with every question answered`, () => {
    const f = fixture();
    setGh(f, { headRefOid: pushCommit(f, HOSTILE, 'refs/pull/7/head', 'late') });
    refused(gate(f, sh, { questions: '## Questions for the human\n- answered: q — a\n' }), /STOP: the code changed after the review/);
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

  test(`${sh}: merge-pr stops when the review lists open questions, and lists them`, () => {
    const f = fixture();
    const out = gate(f, sh, { questions: '## Questions for the human\n- Should retries cap at 3 or 5? — options: 3 / 5 (raised by agy)\n- answered: q — a\n' });
    refused(out, /STOP: the review left questions for the human/);
    assert.match(out, /Should retries cap at 3 or 5\?/, out);
    assert.doesNotMatch(out, /the code changed|the base changed/, out);
  });

  for (const [name, entry] of [['a star bullet', '* q?'], ['a numbered item', '1. q?'], ['a bare line', 'q?']]) {
    test(`${sh}: ${name} in the questions section counts as an open question`, () => {
      const f = fixture();
      refused(gate(f, sh, { questions: `## Questions for the human\n${entry}\n` }), /STOP: the review left questions for the human/);
    });
  }

  test(`${sh}: a review without a questions section is refused`, () => {
    const f = fixture();
    refused(gate(f, sh, { questions: '' }), /STOP: the review has no Questions for the human section/);
  });

  test(`${sh}: an empty questions section is refused`, () => {
    const f = fixture();
    refused(gate(f, sh, { questions: '## Questions for the human\n\n' }), /STOP: the Questions for the human section is empty or malformed/);
  });

  test(`${sh}: "none" beside entries is refused`, () => {
    const f = fixture();
    refused(gate(f, sh, { questions: '## Questions for the human\n- none\n- answered: q — a\n' }), /STOP: the Questions for the human section is empty or malformed/);
  });

  test(`${sh}: the questions heading quoted earlier in the review does not count`, () => {
    const f = fixture();
    const before = '- file:x.md:1 — Smell — the template prints\n## Questions for the human\n- quoted, not asked\n';
    accepted(gate(f, sh, { before }), f);
  });
}
