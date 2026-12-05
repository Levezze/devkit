import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// Every user story names a real user, human or agent, and is told from that user's side.
// The rule and its examples live once, in the PRD template; the planners point at it.
const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const section = (text, start, end) => {
  const from = text.indexOf(start);
  assert.ok(from >= 0, `missing section start: ${start}`);
  const to = end ? text.indexOf(end, from + start.length) : text.length;
  assert.ok(to > from, `missing section end: ${end}`);
  return text.slice(from, to);
};

const template = read('skills/write-a-prd/prd-template.md');
const opening = read('share/planner/opening.md');
const writeAPrd = read('skills/write-a-prd/SKILL.md');

const FORM = /As <actor>, when <situation>, I want <behaviour[^>]*>, so that <why>/;

test('the PRD template states the real-user rule, its form, and both kinds of actor', () => {
  const rule = section(template, '## User stories', '```markdown');
  assert.match(rule, /real user/);
  assert.match(rule, FORM);
  assert.match(rule, /\bhuman\b/i, 'names humans as users');
  assert.match(rule, /\bagents?\b.*\busers?\b|\busers?\b.*\bagents?\b/i, 'says agents are users too');
  for (const actor of ['the developer at the keyboard', 'the implementing agent', 'an orchestrator']) {
    assert.ok(rule.includes(actor), `lists the actor: ${actor}`);
  }
  assert.match(rule, /actors first/i, 'lists the actors before the stories');
  assert.match(rule, /acceptance criteria/, 'tests and cleanups go in acceptance criteria');
});

test('the template gives 3-4 examples mixing human and agent actors, with no old feature form', () => {
  const rule = section(template, '## User stories', '```markdown');
  const examples = rule.split('\n').filter((l) => /^- As /.test(l));
  assert.ok(examples.length >= 3 && examples.length <= 4, `3-4 examples, found ${examples.length}`);
  assert.ok(examples.some((l) => /^- As the developer/.test(l)), 'a human example');
  assert.ok(examples.some((l) => /^- As an? [^,]*agent/.test(l)), 'an agent example');
  for (const l of examples) assert.match(l, /I want .*, so /, `example keeps the want/why shape: ${l}`);
  assert.doesNotMatch(template, /I want <feature>, so that <benefit>/, 'the feature-list form is gone');
});

test('the template §1.3 slot uses the new form', () => {
  const slot = section(template, '## §1.3 User stories', '## §1.4');
  assert.match(slot, FORM);
});

test('the opening grill drafts stories by actor and points at the template rule', () => {
  const topic = section(opening, '3. **User stories**', '4. **Outcome**');
  assert.match(topic, /real user/);
  assert.match(topic, /human or agent/);
  assert.match(topic, FORM);
  assert.match(topic, /actors first/i);
  assert.match(topic, /prd-template\.md`\]\([^)]+\) \*User stories\*/);
  assert.doesNotMatch(topic, /<feature>/);
});

test('write-a-prd points its stories at the template rule', () => {
  assert.match(writeAPrd, /real user/);
  assert.match(writeAPrd, /\*User stories\*/);
});

test('plan-implementation writes a new story to the same rule', () => {
  const planImpl = read('skills/plan-implementation/SKILL.md');
  const prd = section(planImpl, '1. **PRD.**', '2. **Slices.**');
  assert.match(prd, /new story .*real user/);
  assert.match(prd, /prd-template\.md`\]\([^)]+\) \*User stories\*/);
});
