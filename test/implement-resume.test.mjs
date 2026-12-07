// implement's resume, partial-slice and delivery transitions, driven through the skill's own
// resume-state block against a scratch repository whose slice moves through them: units recorded
// in the design doc's `Built:` line, a skipped unit, unshipped commits, a partial PR merged, a
// fresh branch off the updated default branch, and the last unit closing the slice.
//
// What stays prose, and is checked only by question-policy.test.mjs's wording tests: eligibility
// (bucket, status, Blocked by), the HITL ask, which units to skip (the frozen check has its own
// tests in implement-frozen.test.mjs), the README status and next-action edits, the questions, and
// the /pr and /afk-merge handoffs, which run in other skills.
//
// This file holds the units reader: the Built: line, skips, the next unit and the slice's
// completeness. The remote, base, head and open-PR reader, and §5's push, are in
// implement-resume-remote.test.mjs; both share helpers/implement-resume-fixture.mjs.
// Run: node --test test/implement-resume.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { shells } from './helpers/pr-fixture.mjs';
import { skill, git, DESIGN, design, fixture, state, build, push, row } from './helpers/implement-resume-fixture.mjs';

for (const sh of shells) {
  test(`${sh}: a slice moves through build, partial delivery, resume after merge and close`, () => {
    const fx = fixture();
    const { r } = fx;
    git(r, 'checkout', '-qb', 'feat/S1-login');

    // Fresh slice: nothing built, nothing to ship.
    let s = state(sh, fx);
    assert.equal(s.line('units'), 'U1.1 U1.2 U1.3', s.out);
    assert.equal(s.line('built'), 'none', s.out);
    assert.equal(s.line('to build'), 'U1.1 U1.2 U1.3', s.out);
    assert.equal(s.line('unshipped'), '0', s.out);
    assert.equal(s.line('next'), 'build U1.1', s.out);
    assert.equal(s.line('slice'), 'partial', s.out);
    assert.equal(s.line('open PR'), 'none', s.out);

    // One unit built: resume picks up at the next, never rebuilding U1.1.
    build(r, 'U1.1', 'U1.1');
    s = state(sh, fx);
    assert.equal(s.line('built'), 'U1.1', s.out);
    assert.equal(s.line('to build'), 'U1.2 U1.3', s.out);
    assert.equal(s.line('unshipped'), '1', s.out);
    assert.equal(s.line('next'), 'build U1.2', s.out);

    // U1.3 is frozen and skipped; once U1.2 is built nothing is left, and the branch delivers a
    // partial slice.
    build(r, 'U1.2', 'U1.1, U1.2');
    s = state(sh, fx, 'U1.3');
    assert.equal(s.line('skipped'), 'U1.3', s.out);
    assert.equal(s.line('to build'), 'none', s.out);
    assert.equal(s.line('unshipped'), '2', s.out);
    assert.equal(s.line('next'), 'deliver (§4, §5)', s.out);
    assert.equal(s.line('slice'), 'partial', s.out);

    // The partial PR is open: the run updates it instead of opening another.
    fs.writeFileSync(path.join(fx.d, 'gh.prs'), row(7, 'acme', 'feat/S1-login'));
    s = state(sh, fx, 'U1.3');
    assert.equal(s.line('open PR'), '#7', s.out);
    assert.match(fs.readFileSync(path.join(fx.d, 'gh.args'), 'utf8'), /--head feat\/S1-login --base main --state open --json number,headRepositoryOwner,headRefName,baseRefName/);
    fs.rmSync(path.join(fx.d, 'gh.prs'));

    // The partial PR merges. A fresh branch off the updated default branch reads the Built: line
    // the merge brought, and builds only what is left.
    git(r, 'checkout', '-q', 'main');
    git(r, 'merge', '-q', '--ff-only', 'feat/S1-login');
    git(r, 'push', '-q', 'origin', 'main');
    git(r, 'checkout', '-qb', 'feat/S1-login-2');
    s = state(sh, fx);
    assert.equal(s.line('built'), 'U1.1 U1.2', s.out);
    assert.equal(s.line('to build'), 'U1.3', s.out);
    assert.equal(s.line('unshipped'), '0', s.out);
    assert.equal(s.line('next'), 'build U1.3', s.out);

    // The last unit closes the slice.
    build(r, 'U1.3', 'U1.1, U1.2, U1.3');
    s = state(sh, fx);
    assert.equal(s.line('to build'), 'none', s.out);
    assert.equal(s.line('next'), 'deliver (§4, §5)', s.out);
    assert.equal(s.line('slice'), 'complete', s.out);

    // Delivered and merged: nothing to build and nothing to ship, so no PR.
    git(r, 'checkout', '-q', 'main');
    git(r, 'merge', '-q', '--ff-only', 'feat/S1-login-2');
    git(r, 'push', '-q', 'origin', 'main');
    git(r, 'checkout', '-qb', 'feat/S1-login-3');
    s = state(sh, fx);
    assert.equal(s.line('next'), 'stop: nothing to build or ship', s.out);
    assert.equal(s.line('slice'), 'complete', s.out);
  });

  test(`${sh}: a done slice whose closing commit was never pushed resumes at delivery`, () => {
    const fx = fixture();
    git(fx.r, 'checkout', '-qb', 'feat/S1-login');
    build(fx.r, 'U1.1', 'U1.1, U1.2, U1.3');
    const s = state(sh, fx);
    assert.equal(s.line('to build'), 'none', s.out);
    assert.equal(s.line('unshipped'), '1', s.out);
    assert.equal(s.line('next'), 'deliver (§4, §5)', s.out);
  });

  test(`${sh}: a skip that leaves nothing built and nothing to ship takes the no-PR exit`, () => {
    const fx = fixture();
    git(fx.r, 'checkout', '-qb', 'feat/S1-login');
    const s = state(sh, fx, 'U1.1 U1.2 U1.3');
    assert.equal(s.line('to build'), 'none', s.out);
    assert.equal(s.line('next'), 'stop: nothing to build or ship', s.out);
    assert.equal(s.line('slice'), 'partial', s.out);
  });

  test(`${sh}: a Built: unit the table doesn't list is reported, and a skip list ignores anything but unit IDs`, () => {
    const fx = fixture();
    git(fx.r, 'checkout', '-qb', 'feat/S1-login');
    build(fx.r, 'U1.1', 'U1.1, U4.2');
    const s = state(sh, fx, 'U1.3 $(touch PWNED) ;rm -rf x');
    assert.match(s.out, /^unknown built unit: U4\.2$/m, s.out);
    assert.equal(s.line('skipped'), 'U1.3', s.out);
    assert.equal(s.line('to build'), 'U1.2', s.out);
    assert.ok(!fs.existsSync(path.join(fx.r, 'PWNED')));
  });

  // discussion-doc puts a `*updated YYYY-MM-DD*` line under every `##` heading; the reader still
  // finds §3.n.9's table and its Built: line.
  test(`${sh}: a design doc with date lines under its headings still reads its units and Built: line`, () => {
    const fx = fixture();
    git(fx.r, 'checkout', '-qb', 'feat/S1-login');
    build(fx.r, 'U1.1', 'U1.1');
    const dated = fs.readFileSync(path.join(fx.r, DESIGN), 'utf8').replace(/^(## .*)$/gm, '$1\n*updated 2026-12-07*');
    fs.writeFileSync(path.join(fx.r, DESIGN), dated);
    git(fx.r, 'commit', '-qam', 'docs: date lines');
    const s = state(sh, fx);
    assert.equal(s.line('units'), 'U1.1 U1.2 U1.3', s.out);
    assert.equal(s.line('built'), 'U1.1', s.out);
    assert.equal(s.line('to build'), 'U1.2 U1.3', s.out);
    assert.equal(s.line('next'), 'build U1.2', s.out);
  });

  test(`${sh}: a missing design doc, a doc with no units table, or no default branch stops it`, () => {
    let fx = fixture();
    git(fx.r, 'checkout', '-qb', 'feat/S1-login');
    fs.rmSync(path.join(fx.r, DESIGN));
    assert.match(state(sh, fx).out, /^STOP: .*not a regular file/m);

    fx = fixture();
    git(fx.r, 'checkout', '-qb', 'feat/S1-login');
    fs.writeFileSync(path.join(fx.r, DESIGN), '# S1\n\n## §3.1.9 Units\n\n(none yet)\n');
    assert.match(state(sh, fx).out, /^STOP: .*no units/m);

    fx = fixture();
    git(fx.r, 'checkout', '-qb', 'feat/S1-login');
    git(fx.r, 'remote', 'set-head', 'origin', '-d');
    git(fx.r, 'remote', 'set-url', 'origin', path.join(fx.d, 'missing.git'));
    const out = state(sh, fx).out;
    assert.match(out, /^STOP: .*default branch/m, out);
    assert.doesNotMatch(out, /^next:/m, out);

    fx = fixture();
    git(fx.r, 'checkout', '-qb', 'feat/S1-login');
    fs.mkdirSync(path.join(fx.d, 'elsewhere'));
    fs.renameSync(path.join(fx.r, DESIGN), path.join(fx.d, 'elsewhere', 'design.md'));
    fs.symlinkSync(path.join(fx.d, 'elsewhere', 'design.md'), path.join(fx.r, DESIGN));
    assert.match(state(sh, fx).out, /^STOP: .*not a regular file/m);
  });

  test(`${sh}: the design path and skip list are data, even with a quote or a command in them`, () => {
    const fx = fixture();
    git(fx.r, 'checkout', '-qb', 'feat/S1-login');
    for (const dir of ["docs/it's here", 'docs/$(touch PWNED)']) {
      const design = `${dir}/design.md`;
      fs.mkdirSync(path.join(fx.r, dir), { recursive: true });
      fs.copyFileSync(path.join(fx.r, DESIGN), path.join(fx.r, design));
      const s = state(sh, fx, "U1.3 ' $(touch PWNED)", { design });
      assert.equal(s.line('units'), 'U1.1 U1.2 U1.3', s.out);
      assert.equal(s.line('skipped'), 'U1.3', s.out);
    }
    assert.ok(!fs.existsSync(path.join(fx.r, 'PWNED')) && !fs.existsSync(path.join(fx.d, 'PWNED')));
  });

  test(`${sh}: next is the first unit whose dependencies are all built, not the first in the table`, () => {
    const fx = fixture();
    git(fx.r, 'checkout', '-qb', 'feat/S1-login');
    const reordered = design().replace('| U1.1 | form | US-1 | — |', '| U1.1 | form | US-1 | U1.3 |').replace('| U1.2 | session | US-1 | U1.1 |', '| U1.2 | session | US-1 | — |');
    fs.writeFileSync(path.join(fx.r, DESIGN), reordered);
    let s = state(sh, fx);
    assert.equal(s.line('to build'), 'U1.1 U1.2 U1.3', s.out);
    assert.equal(s.line('next'), 'build U1.2', s.out);

    // Every unit left waits on a skipped one: nothing can be built, and it says why.
    s = state(sh, fx, 'U1.2');
    assert.match(s.line('next') || '', /^stop: no unit is ready: U1\.1 waits on U1\.3; U1\.3 waits on U1\.2$/, s.out);
  });

  test(`${sh}: a hosted plan's run-local Built record counts toward built and complete`, () => {
    const fx = fixture();
    git(fx.r, 'checkout', '-qb', 'feat/S1-login');
    const tmp = path.join(fx.d, 'hosted');
    fs.mkdirSync(tmp);
    fs.writeFileSync(path.join(tmp, 'design.md'), design('U1.1'));
    let s = state(sh, fx, '', { design: path.join(tmp, 'design.md'), runBuilt: 'U1.2' });
    assert.equal(s.line('built'), 'U1.1 U1.2', s.out);
    assert.equal(s.line('next'), 'build U1.3', s.out);
    s = state(sh, fx, '', { design: path.join(tmp, 'design.md'), runBuilt: 'U1.2, U1.3, U7.7' });
    assert.equal(s.line('slice'), 'complete', s.out);
    assert.match(s.out, /^unknown built unit: U7\.7$/m, s.out);
  });

  test(`${sh}: an escaped pipe in a cell doesn't shift the Depends on column`, () => {
    const fx = fixture();
    git(fx.r, 'checkout', '-qb', 'feat/S1-login');
    const piped = design()
      .replace('| U1.1 | form | US-1 | — |', '| U1.1 | accept string \\| number | US-1 | U1.2 |')
      .replace('| U1.2 | session | US-1 | U1.1 |', '| U1.2 | session | US-1 | — |');
    fs.writeFileSync(path.join(fx.r, DESIGN), piped);
    const s = state(sh, fx);
    assert.equal(s.line('units'), 'U1.1 U1.2 U1.3', s.out);
    assert.equal(s.line('next'), 'build U1.2', s.out);
  });

  test(`${sh}: a design path with = or a leading dash is read as a file`, () => {
    const fx = fixture();
    git(fx.r, 'checkout', '-qb', 'feat/S1-login');
    for (const dir of ['plan=v2', '-plan']) {
      fs.mkdirSync(path.join(fx.r, dir));
      fs.copyFileSync(path.join(fx.r, DESIGN), path.join(fx.r, dir, 'design.md'));
      const s = state(sh, fx, '', { design: `${dir}/design.md` });
      assert.equal(s.line('units'), 'U1.1 U1.2 U1.3', `${dir}: ${s.out}`);
    }
  });

  test(`${sh}: AFK reads whether the PR is cross-repository from the PR's own URL`, () => {
    const afk = skill.slice(skill.indexOf('**AFK.** Read'));
    assert.match(afk, /^\*\*AFK\.\*\* Read `gh pr view <PR URL> --json isCrossRepository/);
  });
}
