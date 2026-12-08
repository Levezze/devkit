// Skills are read one file at a time, so a shell function two skills need is written out in
// each. These copies must stay the same function: a fix made in one and not the other leaves two
// skills that disagree about the same remote.
// Run: node --test test/shared-shell-functions.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (name) => fs.readFileSync(new URL(`../skills/${name}/SKILL.md`, import.meta.url), 'utf8');
const skills = { implement: read('implement'), 'afk-merge': read('afk-merge'), 'git-commit': read('git-commit') };

// Every definition of `name` that starts a line: a one-line body, or a block closed by `}` in the
// first column.
function defs(doc, name) {
  const found = [];
  const lines = doc.split('\n');
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].startsWith(`${name}() {`)) continue;
    if (lines[i].trimEnd().endsWith('}')) { found.push(lines[i]); continue; }
    const end = lines.indexOf('}', i);
    assert.ok(end > i, `${name}: no closing brace`);
    found.push(lines.slice(i, end + 1).join('\n'));
  }
  return found;
}

for (const [name, where] of [
  ['sshx', ['implement', 'afk-merge', 'git-commit']],
  ['bounded', ['implement', 'afk-merge', 'git-commit']],
  ['canon', ['implement', 'afk-merge']],
  ['hostport', ['implement', 'afk-merge']],
  ['on_host', ['implement', 'afk-merge']],
  ['repo_of', ['implement', 'afk-merge']],
]) {
  test(`${name}() is one function in ${where.join(', ')}`, () => {
    const copies = where.map((skill) => {
      const d = defs(skills[skill], name);
      assert.equal(d.length, 1, `${skill} defines ${name}() ${d.length} times`);
      return d[0];
    });
    for (let i = 1; i < copies.length; i++) assert.equal(copies[i], copies[0], `${where[i]}'s ${name}() differs from ${where[0]}'s`);
  });
}
