// share/shell/git.sh holds the functions the skills' scripts share for asking a git remote. Each
// script loads that file: a copy of its own could be fixed in one place and not the other, and leave
// two skills that disagree about the same remote.
// Run: node --test test/shared-shell-functions.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const shared = read('share/shell/git.sh');
const users = ['skills/afk-merge/scripts/resolve-pr.sh', 'skills/git-commit/scripts/commit.sh', 'skills/git-commit/scripts/ready.sh', 'skills/implement/scripts/state.sh'];
const skillTexts = ['afk-merge', 'git-commit', 'implement'].map((s) => `skills/${s}/SKILL.md`);

const count = (doc, name) => doc.split('\n').filter((l) => l.startsWith(`${name}() {`)).length;

for (const name of ['sshx', 'bounded', 'canon', 'hostport', 'on_host', 'repo_of', 'in_progress']) {
  test(`${name}() is defined once, in the shared file`, () => {
    assert.equal(count(shared, name), 1, 'share/shell/git.sh');
    for (const p of [...users, ...skillTexts]) assert.equal(count(read(p), name), 0, `${p} has a ${name}() of its own`);
  });
}

test('each script loads the shared file beside it, else the installed one, and stops with neither', () => {
  for (const p of users) assert.match(read(p), /\/\.\.\/\.\.\/\.\.\/share\/shell\/git\.sh\n\[ -f "\$LIB" \] \|\| LIB=\$HOME\/\.config\/devkit\/share\/shell\/git\.sh\n\[ -f "\$LIB" \] \|\| \{ echo "STOP: [^\n]*\n\. "\$LIB"$/m, p);
});

test('a stalled remote is ended under dash too', () => {
  assert.match(shared, /kill -s "\$s" -- -"\$BP"/);
  assert.doesNotMatch(shared, /kill -(?!s )[^\s]+ -- /, 'dash refuses this form, and nothing would end the call');
});
