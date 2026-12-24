// The skills an ordinary change reads, from the first line of code to the last review fix, stay
// short: every run pays for their text, and a rule in a long one is easily missed. What only some
// runs need goes in a file beside the skill, and shell code in its scripts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (p) => fs.readFileSync(new URL(`../skills/${p}`, import.meta.url), 'utf8');
const LIMITS = {
  'implement/SKILL.md': 2000,
  'implement/planned-slice.md': 1200,
  'implement/delegate.md': 1200,
  'git-commit/SKILL.md': 500,
  'fix-pr-review/SKILL.md': 1500,
};

for (const [file, limit] of Object.entries(LIMITS)) {
  test(`${file} stays within ${limit} words`, () => {
    const words = read(file).split(/\s+/).filter(Boolean).length;
    assert.ok(words <= limit, `${words} words: move what only some runs need into a file beside it`);
  });
}

// A link or script a skill names has to be there: a run finds out too late otherwise.
test('every script and file these skills point at exists', () => {
  for (const file of Object.keys(LIMITS)) {
    const text = read(file);
    const folder = file.split('/')[0];
    const paths = [
      ...[...text.matchAll(/\]\(([^)#:]+)\)/g)].map((m) => m[1]),
      ...[...text.matchAll(/<this skill>\/([\w./-]+)/g)].map((m) => m[1]),
      ...(file === 'implement/delegate.md' ? [...text.matchAll(/`([\w-]+\.sh)/g)].map((m) => `scripts/delegate/${m[1]}`) : []),
    ];
    for (const p of paths) assert.ok(fs.existsSync(new URL(`../skills/${folder}/${p}`, import.meta.url)), `${file} → ${p}`);
  }
});
