// Claude Code replaces $0, $1, … and $ARGUMENTS[N] in a SKILL.md with the skill's arguments, inside
// shell blocks too, so `/merge-pr 122` used to turn an awk $0 into 122. ${1} in shell and $(1) in awk
// mean the same and are left alone. Its documented escape, \$1, is no fix: the other agents read the
// file raw, and there the backslash changes the program.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const skills = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'skills');
const files = fs.readdirSync(skills).map((d) => path.join(skills, d, 'SKILL.md')).filter((f) => fs.existsSync(f));

// What Claude Code does to a skill loaded with arguments (code.claude.com/docs/en/skills, "Available
// string substitutions"), for the indexed forms.
const load = (text, args) => text.replace(/(\\?)\$(?:ARGUMENTS\[(\d+)\]|(\d+))/g, (m, esc, a, b) =>
  esc ? m.slice(1) : args[Number(a ?? b)] ?? m);

test('loading a skill with arguments replaces no $N or $ARGUMENTS[N] in any skill file', () => {
  assert.ok(files.length > 20, 'the skills were not found');
  const args = Array.from({ length: 100 }, (_, i) => `ARG${i}`);
  const changed = [];
  for (const f of files) {
    fs.readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
      if (load(line, args) !== line) changed.push(`${path.relative(skills, f)}:${i + 1}: ${line.trim().slice(0, 100)}`);
    });
  }
  assert.deepEqual(changed, [], 'write ${1} in shell and $(1) in awk');
});

test('the two safe forms survive loading and mean what $1 meant', () => {
  const block = `f() { printf '%s\\n' "\${1}" | awk '{ print $(2), $(0) }'; }; f 'a b'`;
  assert.equal(load(block, ['122', 'xyz']), block);
  const r = spawnSync('sh', ['-c', block], { encoding: 'utf8' });
  assert.equal(r.stdout, 'b a b\n', r.stderr);
});
