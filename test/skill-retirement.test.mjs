import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { generatedOpenAiYaml } from '../src/skill-sync.js';

// Retired skills stay as pointer stubs so a user who types the old name lands on its
// replacement, while costing no context: no model invocation, no implicit Codex invocation.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const frontmatter = (skill) => read(`skills/${skill}/SKILL.md`).split('---')[1];
const body = (skill) => read(`skills/${skill}/SKILL.md`).split('---').slice(2).join('---');
const yaml = (skill) => read(`skills/${skill}/agents/openai.yaml`);

const RETIRED = {
  'grill-me': 'grilling',
  'ubiquitous-language': 'domain-modeling',
  'review-code': 'adversarial-reviewer',
  evaluate: 'implement',
  document: 'implement',
  'improve-codebase-architecture': 'review:architecture',
  'diagnosing-bugs': 'build:fix',
  ddd: 'review:ui',
  'e2e-playwright-test': 'review:ui',
  'delegate-build': 'build:implement',
};

for (const [skill, replacement] of Object.entries(RETIRED)) {
  test(`${skill} is a stub that names ${replacement}`, () => {
    assert.match(frontmatter(skill), /^disable-model-invocation: true$/m);
    assert.match(yaml(skill), /^ {2}allow_implicit_invocation: false$/m);
    const lines = body(skill).split('\n').filter((l) => l.trim());
    assert.ok(lines.length >= 1 && lines.length <= 2, `${skill} stub has ${lines.length} lines`);
    assert.match(body(skill), new RegExp(`\`/?${replacement}\``));
    assert.deepEqual(
      fs.readdirSync(path.join(ROOT, 'skills', skill)).sort(),
      ['SKILL.md', 'agents'],
      `${skill} keeps only its stub and Codex metadata`,
    );
  });
}

test('evaluate and document name the implement and pr-review steps that replaced them', () => {
  assert.match(body('evaluate'), /How this meets your intent/);
  assert.match(body('evaluate'), /`\/pr-review`/);
  assert.match(body('document'), /docs/i);
  assert.match(body('document'), /`\/pr-review`/);
});

// Regeneration is the guard: openai.yaml is derived from frontmatter, so the policy block
// survives a sync only if the frontmatter carries the flag.
test('a regenerated openai.yaml keeps every retired or user-invoked skill out of implicit invocation', () => {
  for (const skill of [...Object.keys(RETIRED), 'teach', 'to-questionnaire', 'wait-what', 'ask', 'triage']) {
    const generated = generatedOpenAiYaml(ROOT, skill);
    assert.match(generated, /allow_implicit_invocation: false/, skill);
    assert.equal(yaml(skill), generated, `${skill}/agents/openai.yaml is stale`);
  }
});

test('teach, to-questionnaire, wait-what, ask and triage are user-invoked only', () => {
  for (const skill of ['teach', 'to-questionnaire', 'wait-what', 'ask', 'triage']) {
    assert.match(frontmatter(skill), /^disable-model-invocation: true$/m, skill);
  }
});

test('the vendored wayfinder copy is gone and the README points upstream', () => {
  assert.ok(!fs.existsSync(path.join(ROOT, 'skills', 'wayfinder')));
  const readme = read('README.md');
  const line = readme.split('\n').find((l) => /wayfinder/.test(l));
  assert.ok(line, 'README does not mention wayfinder');
  assert.match(line, /https:\/\/github\.com\/mattpocock\/skills/);
  assert.match(line, /Matt Pocock/);
});

test('the README credits triage and lists it under the GitHub tracking mode', () => {
  const readme = read('README.md');
  const credits = readme.slice(readme.indexOf('## Credits'));
  assert.match(credits, /`\/triage`/);
  for (const retired of ['grill-me', 'ubiquitous-language']) assert.doesNotMatch(credits, new RegExp(`/${retired}\``));
  const mode = readme.slice(readme.indexOf('### GitHub tracking mode'));
  assert.ok(readme.includes('### GitHub tracking mode'), 'README has no GitHub tracking mode section');
  assert.match(mode.slice(0, mode.indexOf('\n## ')), /`\/triage`/);
});

// A reference to a retired skill sends the agent to a stub. History in the plan docs, and a line
// that says the skill is retired, are the only places the old names may stay.
test('no skill, instruction file or README row still sends anyone to a retired skill', () => {
  const files = execFileSync('git', ['ls-files', 'skills', 'claude', 'README.md', 'CLAUDE_INSTRUCTIONS.md'], { cwd: ROOT, encoding: 'utf8' })
    .split('\n').filter((f) => f && fs.existsSync(path.join(ROOT, f)));
  // The old name as a command or in backticks. A guide's file name (`…/e2e-playwright-test.md`) is not a call.
  const names = Object.keys(RETIRED).join('|');
  const call = new RegExp(`(^|[^\\w/])/(${names})(?![\\w-]|\\.\\w)|\`(${names})\`|\\b(grill-me|ubiquitous-language|improve-codebase-architecture|delegate-build)\\b`);
  for (const line of ['Run /evaluate.', 'Run `/ddd`', 'then /review-code now']) assert.match(line, call);
  for (const line of ['docs/guides/e2e-playwright-test.md', '/e2e-playwright-test.md', '/ddd-notes']) assert.doesNotMatch(line, call);
  const offenders = [];
  for (const file of files) {
    const stub = Object.keys(RETIRED).find((s) => file.startsWith(`skills/${s}/`));
    if (stub) continue;
    read(file).split('\n').forEach((line, i) => {
      if (/retired/i.test(line)) return;
      if (call.test(line)) {
        offenders.push(`${file}:${i + 1}: ${line.trim()}`);
      }
    });
  }
  assert.deepEqual(offenders, []);
});

test('the workflow section routes to no retired skill', () => {
  const section = read('claude/devkit-workflow.md');
  for (const name of [...Object.keys(RETIRED), 'wayfinder']) assert.ok(!section.includes(`/${name}`), name);
});
