// A skill is read whole each time it runs, so its length is a cost every run pays. Counted as wc -w does.
// Over the limit? Move shell into scripts/, and what only some runs need into a file beside the skill.
// Run: node --test test/short-skills-afk-consult.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SKILLS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../skills');
const read = (rel) => fs.readFileSync(path.join(SKILLS, rel), 'utf8');
const words = (text) => text.split(/\s+/).filter(Boolean).length;

for (const [files, limit] of [[['afk-merge/SKILL.md'], 2500], [['consult-peers/SKILL.md', 'consult-peers/PEERS.md'], 2800]]) {
  test(`${files.join(' with ')} stays within ${limit} words`, () => {
    const n = words(files.map(read).join('\n'));
    assert.ok(n <= limit, `${n} words`);
  });
}

for (const skill of ['afk-merge', 'consult-peers', 'merge-pr', 'pr-review']) {
  test(`${skill}: every script and file its text names is there, and every one there is named`, () => {
    const dir = path.join(SKILLS, skill);
    const docs = fs.readdirSync(dir).filter((f) => f.endsWith('.md'));
    const scripts = fs.readdirSync(path.join(dir, 'scripts'));
    const text = docs.map((f) => read(`${skill}/${f}`)).join('\n');
    for (const [, name] of text.matchAll(/(?:`|`sh |<skill>\/scripts\/)(?:<skill>\/)?(?:scripts\/)?([a-z-]+\.sh)\b/g)) assert.ok(scripts.includes(name), `scripts/${name} is missing`);
    const code = scripts.map((f) => read(`${skill}/scripts/${f}`));
    for (const f of scripts) assert.ok(text.includes(f) || code.some((c) => c.includes(`/${f}"`)), `nothing runs scripts/${f}`);
    for (const f of docs) if (f !== 'SKILL.md') assert.ok(read(`${skill}/SKILL.md`).includes(`(${f})`), `SKILL.md never links ${f}`);
  });
}

for (const skill of ['afk-merge', 'consult-peers']) {
  test(`${skill}: no shell program is left in its text`, () => {
    for (const f of fs.readdirSync(path.join(SKILLS, skill)).filter((x) => x.endsWith('.md'))) {
      for (const [, block] of read(`${skill}/${f}`).matchAll(/```(?:bash|sh)\n([\s\S]*?)```/g)) assert.ok(block.trim().split('\n').length <= 3, `${f}:\n${block}`);
    }
  });
}
