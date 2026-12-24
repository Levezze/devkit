// The four repository-wide reviews share one procedure and differ in their questions. These tests
// hold what an agent running one of them depends on: the name it is called by, every file and
// command it is sent to, and an answer for each question when nobody is there to give it.
// Run: node --test test/review-skills.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { discoverSkillNames, generatedOpenAiYaml, readSkillMetadata } from '../src/skill-sync.js';
import { getAllItems, getFilesForPackages, withSetupPrerequisites } from '../src/packages.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
const PROCEDURE = 'share/review/repo-review.md';
const REVIEWS = { 'review-architecture': 'Review Architecture', 'review-code-quality': 'Review Code Quality', 'review-implementation': 'Review Implementation', 'review-security': 'Review Security' };
const TEXTS = [PROCEDURE, ...Object.keys(REVIEWS).map(s => `skills/${s}/SKILL.md`), 'skills/review-architecture/REFERENCE.md'];

for (const [folder, display] of Object.entries(REVIEWS)) {
  const command = folder.replace('review-', 'review:');
  test(`${command} is called by its group and name, in every tool`, () => {
    assert.equal(readSkillMetadata(ROOT, folder).name, command);
    const generated = generatedOpenAiYaml(ROOT, folder);
    assert.match(generated, new RegExp(`display_name: "${display}"`));
    assert.match(generated, new RegExp(`Use the /${command} skill`));
    assert.equal(read(`skills/${folder}/agents/openai.yaml`), generated, `${folder}/agents/openai.yaml is stale`);
    assert.match(read('claude/devkit-workflow.md'), new RegExp(`\`/${command}\``), 'the workflow section offers it');
    assert.match(read('README.md'), new RegExp(`^\\| \`/${command}\` \\|`, 'm'), 'the README lists it');
  });

  test(`picking ${folder} alone brings the procedure and everything that sends work on`, () => {
    for (const env of ['claude', 'codex', 'cursor', 'antigravity']) {
      const srcs = withSetupPrerequisites(getAllItems([env]).filter(i => i.src === `skills/${folder}`)).map(f => f.src);
      for (const src of ['share/review', 'bin/devkit-config.mjs', 'skills/consult-peers', 'skills/implement', 'skills/plan-implementation', 'skills/plan-feature']) {
        assert.equal(srcs.filter(s => s === src).length, 1, `${folder} alone does not bring ${src} for ${env}`);
      }
    }
  });

  test(`${folder} stays a short list of questions on top of the shared procedure`, () => {
    const text = read(`skills/${folder}/SKILL.md`);
    assert.ok(text.includes(`(../../${PROCEDURE})`));
    assert.ok(text.split('\n').length <= 100, `${folder} has grown past 100 lines`);
  });
}

test('the shared procedure is installed for every tool', () => {
  for (const env of ['claude', 'codex', 'cursor', 'antigravity']) {
    const file = getFilesForPackages(['skills'], [env]).find(f => f.src === 'share/review');
    assert.equal(file?.dest, '~/.config/devkit/share/review', env);
  }
});

test('every command and file the reviews name exists', () => {
  const commands = new Set(discoverSkillNames(ROOT).map(s => readSkillMetadata(ROOT, s).name));
  for (const file of TEXTS) {
    const text = read(file);
    for (const [, name] of text.matchAll(/`\/([a-z][a-z0-9:-]*)/g)) assert.ok(commands.has(name), `${file} sends the agent to /${name}, which is not a skill`);
    for (const [, target] of text.matchAll(/\]\(([^)#\s]+)\)/g)) assert.ok(fs.existsSync(path.join(ROOT, path.dirname(file), target)), `${file} links ${target}, which does not exist`);
  }
});

test('each step that asks the user says what an unattended run does instead', () => {
  for (const file of TEXTS) {
    const steps = read(file).split(/\n(?=- |\d+\. )|\n\n/);
    for (const step of steps.filter(s => /\bask (which|whether|the user)|\bthe user chooses\b|goes to the user/i.test(s) && !s.startsWith('---'))) {
      assert.match(step, /unattended/i, `${file} waits for an answer with nobody there:\n${step}`);
    }
  }
});

test('being unattended adds no permission', () => {
  const start = read(PROCEDURE).split('\n## 1.')[0];
  assert.match(start, /Being unattended adds no permission/);
  assert.match(start, /permission to merge is not permission to release to production/);
  assert.match(start, /Asked only for a review, you change nothing/);
});

test('a private report keeps secrets out of itself, and out of what peers are given', () => {
  assert.match(read(PROCEDURE), /git common dir>\/devkit\/reviews/);
  assert.match(read(PROCEDURE), /`chmod 700`/);
  const security = read('skills/review-security/SKILL.md');
  assert.match(security, /where a secret is, never its value/);
  assert.match(security, /They don't get this report, logs, production data or access/);
});
