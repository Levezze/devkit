// The four repository-wide reviews share one procedure and differ in their questions; the security
// planner and builder stand beside them. These tests hold what an agent running one depends on: the name it is called by, every file and
// command it is sent to, and an answer for each question when nobody is there to give it.
// Run: node --test test/review-skills.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { isolatedGitEnv } from './helpers/git-env.mjs';
import { discoverSkillNames, generatedOpenAiYaml, readSkillMetadata } from '../src/skill-sync.js';
import { getAllItems, getFilesForPackages, withSetupPrerequisites } from '../src/packages.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
const PROCEDURE = 'share/review/repo-review.md';
const REVIEWS = { 'review-architecture': 'Review Architecture', 'review-code-quality': 'Review Code Quality', 'review-implementation': 'Review Implementation', 'review-security': 'Review Security' };
const SECURITY = { 'plan-security': 'Plan Security', 'build-security': 'Build Security' };
const PR_SECURITY = 'skills/review-pr-security/SKILL.md';
const GROUPED = { ...REVIEWS, ...SECURITY, 'review-pr-security': 'Review PR Security' };
const TEXTS = [PROCEDURE, ...Object.keys(GROUPED).map(s => `skills/${s}/SKILL.md`), 'skills/review-architecture/REFERENCE.md', 'skills/plan-security/ACCESS.md', 'skills/plan-security/PLAN.md'];

for (const [folder, display] of Object.entries(GROUPED)) {
  const command = folder.replace('-', ':');
  test(`${command} is called by its group and name, and listed where people and agents look`, () => {
    assert.equal(readSkillMetadata(ROOT, folder).name, command);
    const generated = generatedOpenAiYaml(ROOT, folder);
    assert.match(generated, new RegExp(`display_name: "${display}"`));
    assert.match(generated, new RegExp(`Use the /${command} skill`));
    assert.equal(read(`skills/${folder}/agents/openai.yaml`), generated, `${folder}/agents/openai.yaml is stale`);
    assert.match(read('claude/devkit-workflow.md'), new RegExp(`\`/${command}\``), 'the workflow section offers it');
    assert.match(read('README.md'), new RegExp(`^\\| \`/${command}\` \\|`, 'm'), 'the README lists it');
  });

  // Words, not lines: a line here is a paragraph.
  test(`${folder} stays short enough to read in one go`, () => {
    assert.ok(read(`skills/${folder}/SKILL.md`).split(/\s+/).length <= 1500, `${folder} has grown past 1,500 words`);
  });
}

for (const folder of Object.keys(REVIEWS)) {
  test(`picking ${folder} alone brings the procedure and everything that sends work on`, () => {
    for (const env of ['claude', 'codex', 'cursor', 'antigravity']) {
      const srcs = withSetupPrerequisites(getAllItems([env]).filter(i => i.src === `skills/${folder}`)).map(f => f.src);
      for (const src of ['share/review', 'bin/devkit-config.mjs', 'skills/consult-peers', 'skills/implement', 'skills/plan-implementation', 'skills/plan-feature']) {
        assert.equal(srcs.filter(s => s === src).length, 1, `${folder} alone does not bring ${src} for ${env}`);
      }
    }
  });

  test(`${folder} asks its questions on top of the shared procedure`, () => {
    assert.ok(read(`skills/${folder}/SKILL.md`).includes(`(../../${PROCEDURE})`));
  });
}

test('the shared procedure is installed for every tool', () => {
  for (const env of ['claude', 'codex', 'cursor', 'antigravity']) {
    const file = getFilesForPackages(['skills'], [env]).find(f => f.src === 'share/review');
    assert.equal(file?.dest, '~/.config/devkit/share/review', env);
  }
});

test('every command and file the reviews name exists', () => {
  // a skill answers to its folder's name too: /pr-review is review:pr
  const commands = new Set(discoverSkillNames(ROOT).flatMap(s => [s, readSkillMetadata(ROOT, s).name]));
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

test('picking either security skill alone brings the other, the review and everything they hand work to', () => {
  for (const env of ['claude', 'codex', 'cursor', 'antigravity']) {
    for (const folder of Object.keys(SECURITY)) {
      const srcs = withSetupPrerequisites(getAllItems([env]).filter(i => i.src === `skills/${folder}`)).map(f => f.src);
      for (const src of ['skills/plan-security', 'skills/build-security', 'skills/review-security', 'share/review', 'skills/wizard', 'skills/consult-peers', 'skills/implement', 'skills/plan-implementation', 'skills/plan-feature']) {
        assert.equal(srcs.filter(s => s === src).length, 1, `${folder} alone does not bring ${src} for ${env}`);
      }
    }
  }
});

test('the steps of the security review the planner borrows are where it says they are', () => {
  const review = read('skills/review-security/SKILL.md');
  assert.match(review, /^## 2\. What is going on today$/m);
  assert.match(review, /^## 7\. What can't wait for the report$/m);
  const plan = read('skills/plan-security/SKILL.md');
  assert.match(plan, /Do §2 of \[`review:security`\]/);
  for (const text of [plan, read('skills/build-security/SKILL.md')]) assert.match(text, /do §7 of \[`review:security`\]/);
});

test('the security plan stays outside every repository, in one place both skills name', () => {
  const home = '${XDG_STATE_HOME:-$HOME/.local/state}/devkit/security/<project>/plan.md';
  for (const folder of Object.keys(SECURITY)) assert.ok(read(`skills/${folder}/SKILL.md`).includes(home), folder);
});

// One phrase each, for the limits an agent must meet before it acts. Reword them freely and change the
// phrase with it; a missing one means the limit itself is gone.
test('the limits on what a run may do, and on what it may repeat, are all still there', () => {
  for (const [file, phrases] of Object.entries({
    [PROCEDURE]: [/Being unattended adds no permission/, /Asked only for a review, you change nothing/, /`chmod 700`/],
    'skills/review-security/SKILL.md': [/never its value/, /only read/],
    'skills/plan-security/SKILL.md': [/You only read/],
    'skills/build-security/SKILL.md': [/a yes for one item is not a yes for the next/, /leave the change itself open/],
    [PR_SECURITY]: [/runs none of its code/, /never its value/],
  })) for (const phrase of phrases) assert.match(read(file), phrase, file);
});

const blocks = file => [...read(file).matchAll(/```bash\n([\s\S]*?)```/g)].map(m => m[1]);
const accessBlocks = () => blocks('skills/plan-security/ACCESS.md');

// A repository whose second commit adds a key and whose third takes it out again, with a private file, a
// text with a character nobody sees and a file that isn't text.
function leaky(run) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'history-'));
  const { env, cleanup } = isolatedGitEnv();
  try {
    const git = (...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8', env }).trim();
    const write = (name, data) => fs.writeFileSync(path.join(dir, name), data);
    const commit = message => { git('add', '.'); git('commit', '-qm', message); };
    const secret = `sk-${'a1B2'.repeat(8)}`;
    git('init', '-q');
    write('README.md', 'hello\n'); commit('start');
    const start = git('rev-parse', 'HEAD');
    write('mcp.json', `{"key": "${secret}"}\n`); commit('add');
    write('mcp.json', '{"key": "${KEY}"}\n'); write('prod.env', 'A=1\n');
    write('AGENTS.md', 'plain\nhid\u200bden\n'); write('café.md', 'é 👍\n');
    write('a logo.png', Buffer.from([0x89, 0x50, 0xff, 0xfe, 0x00, 0x0a])); commit('remove');
    run({ secret, start, sh: script => execFileSync('sh', ['-c', script], { cwd: dir, encoding: 'utf8', env }) });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
    cleanup();
  }
}

test('the history search finds a secret that was removed again, and never prints it', () => leaky(({ secret, sh }) => {
  const out = sh(accessBlocks()[0]);
  assert.equal(out.match(/^mcp\.json$/gm)?.length, 2, `both commits name the file:\n${out}`);
  assert.match(out, /^prod\.env$/m, 'a file that should not be committed');
  assert.ok(!out.includes(secret.slice(0, 12)), 'the value was printed');
}));

test('the check of a PR finds the same in its range, and text nobody can see', () => leaky(({ secret, start, sh }) => {
  const block = blocks(PR_SECURITY)[0];
  assert.match(block, /^A="<first commit of the range>"; B="<head>"$/m);
  const out = sh(block.replace('<first commit of the range>', start).replace('<head>', 'HEAD'));
  assert.equal(out.match(/^mcp\.json$/gm)?.length, 2, out);
  assert.match(out, /^prod\.env$/m);
  assert.equal(out.match(/^searched$/gm)?.length, 2, 'each search says that it ran');
  assert.deepEqual(out.match(/^.+:\d+$/gm), ['AGENTS.md:2'], out);
  assert.ok(!out.includes(secret.slice(0, 12)), 'the value was printed');
}));

test('every GitHub check the planner names only reads', () => {
  const [, ...github] = accessBlocks();
  assert.equal(github.length, 2);
  for (const block of github) {
    const [define, ...checks] = block.trim().split('\n');
    assert.equal(define, 'look() { gh api --hostname "$H" --method GET --paginate "$@"; }', 'each block runs on its own');
    const guard = 'N=$(look "repos/$R" --jq .full_name); [ "$N" = "$R" ] || { echo "STOP: asked for $R, got $N"; exit 1; }';
    if (block === github[0]) {
      assert.equal(checks.shift(), guard, 'nothing is read before the right repository answered');
      assert.equal(checks.shift(), `B=$(look "repos/$R" --jq '.default_branch | @uri')`, 'a branch name can hold & or #');
      assert.doesNotMatch(block, /\bmain\b/, 'the default branch is read, not assumed');
    }
    for (const line of checks) assert.match(line, /^look "(repos\/\$R|orgs\/\$O)/, `not a read-only check: ${line}`);
  }
});

// The light check runs beside every PR review. The merge gate enforces that it passed
// (merge-pr-gate.test.mjs); these hold the parts an agent could skip without anyone noticing.
test('every PR review starts the security check, with no peers and on a fix round too', () => {
  const review = read('skills/pr-review/SKILL.md');
  const launch = review.indexOf('**Security check.**');
  assert.ok(launch >= 0 && launch < review.indexOf('The tier\'s peer count comes from'), 'it starts before the step that can launch no peer');
  const step = review.slice(launch, review.indexOf('\n\n', launch));
  assert.match(step, /every tier and every round, with peers switched off too/);
  assert.match(step, /\.\.\/review-pr-security\/SKILL\.md/);
  assert.match(step, /<run>\/security\.md/);
  assert.match(review, /^Security: pass \| fail \| incomplete$/m);
});

test('picking pr-review alone brings the security check', () => {
  for (const env of ['claude', 'codex', 'cursor', 'antigravity']) {
    const srcs = withSetupPrerequisites(getAllItems([env]).filter(i => i.src === 'skills/pr-review')).map(f => f.src);
    assert.equal(srcs.filter(s => s === 'skills/review-pr-security').length, 1, env);
  }
});

test('a package name from the change never reaches the shell', () => {
  const block = blocks(PR_SECURITY)[1];
  assert.match(block, /--data-binary "@\$\{?\w+\}?"/);
  assert.doesNotMatch(block, /<(name|package|version)>/);
});
