// share/shell/git.sh holds the functions the skills' scripts share. A skill that still writes one out
// in its SKILL.md must carry the same function: a fix made in one and not the other leaves two skills
// that disagree about the same remote.
// Run: node --test test/shared-shell-functions.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
// Scripts run under sh, whose kill is dash's on Debian and takes `--` only after `-s`; a block pasted
// into bash or zsh takes both forms. That spelling is the one difference allowed.
const portable = (text) => text.replaceAll('kill -"$s" -- ', 'kill -s "$s" -- ').replaceAll('kill -CONT -- ', 'kill -s CONT -- ');
const docs = { shared: read('share/shell/git.sh'), implement: portable(read('skills/implement/SKILL.md')), 'afk-merge': portable(read('skills/afk-merge/SKILL.md')) };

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

for (const name of ['sshx', 'bounded', 'canon', 'hostport', 'on_host', 'repo_of']) {
  test(`${name}() is defined once in the shared file, and any skill's own copy is the same`, () => {
    const [shared, ...more] = defs(docs.shared, name);
    assert.ok(shared && !more.length, `share/shell/git.sh defines ${name}() ${more.length + 1} times`);
    for (const skill of ['implement', 'afk-merge']) for (const copy of defs(docs[skill], name)) assert.equal(copy, shared, `${skill}'s ${name}() differs from the shared one`);
  });
}
