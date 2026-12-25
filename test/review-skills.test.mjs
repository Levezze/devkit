// The four repository-wide reviews share one procedure and differ in their questions; the security
// planner and builder stand beside them. These tests hold what an agent running one depends on: the name it is called by, every file and
// command it is sent to, and an answer for each question when nobody is there to give it.
// Run: node --test test/review-skills.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { isolatedGitEnv } from './helpers/git-env.mjs';
import { discoverSkills, generatedOpenAiYaml, readSkillMetadata } from '../src/skill-sync.js';
import { getAllItems, getFilesForPackages, withPrerequisites } from '../src/packages.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
const PROCEDURE = 'share/review/repo-review.md';
const REVIEWS = { 'review-architecture': 'Review Architecture', 'review-code-quality': 'Review Code Quality', 'review-implementation': 'Review Implementation', 'review-security': 'Review Security' };
const SECURITY = { 'plan-security': 'Plan Security', 'build-security': 'Build Security' };
const PR_SECURITY = 'skills/review-pr-security/SKILL.md';
const BUILD = { 'build-chore': 'Build Chore', 'build-fix': 'Build Fix', 'build-prototype': 'Build Prototype', 'build-refactor': 'Build Refactor' };
const PLAN = { 'plan-project': 'Plan Project', 'plan-status': 'Plan Status' };
const GROUPED = { ...REVIEWS, ...SECURITY, ...BUILD, ...PLAN, 'review-pr-security': 'Review PR Security', 'review-concept': 'Review Concept', 'review-ui': 'Review UI' };
const TEXTS = [PROCEDURE, ...Object.keys(GROUPED).map(s => `skills/${s}/SKILL.md`), 'skills/review-architecture/REFERENCE.md', 'skills/plan-security/ACCESS.md', 'skills/plan-security/PLAN.md', 'skills/plan-project/PROJECT.md'];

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

// The merge skills run on every change, so their text is paid for on every change: a rare case goes
// into a file beside the skill, and shell code into its scripts/ folder.
const MAX_WORDS = { 'merge-pr': 3000, 'pr-review': 3000 };
for (const [folder, max] of Object.entries(MAX_WORDS)) {
  test(`${folder} stays within ${max} words`, () => {
    const words = read(`skills/${folder}/SKILL.md`).split(/\s+/).filter(Boolean).length;
    assert.ok(words <= max, `${folder} has ${words} words`);
  });
}

for (const folder of Object.keys(REVIEWS)) {
  test(`picking ${folder} alone brings the procedure and everything that sends work on`, () => {
    for (const env of ['claude', 'codex', 'cursor', 'antigravity']) {
      const srcs = withPrerequisites(getAllItems([env]).filter(i => i.src === `skills/${folder}`)).map(f => f.src);
      for (const src of ['share/review', 'bin/devkit-config.mjs', 'skills/consult-peers', 'skills/implement', 'skills/build-fix', 'skills/build-refactor', 'skills/plan-implementation', 'skills/plan-feature']) {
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
  const commands = new Set(discoverSkills(ROOT).flatMap(s => [s, readSkillMetadata(ROOT, s).name]));
  for (const file of TEXTS) {
    const text = read(file);
    for (const [, name] of text.matchAll(/`\/([a-z][a-z0-9:-]*)/g)) assert.ok(commands.has(name), `${file} sends the agent to /${name}, which is not a skill`);
    for (const [, target] of text.matchAll(/\]\(([^)#\s]+)\)/g)) assert.ok(fs.existsSync(path.join(ROOT, path.dirname(file), target)), `${file} links ${target}, which does not exist`);
  }
});

test('each step that asks the user says what an unattended run does instead', () => {
  for (const file of TEXTS) {
    const steps = read(file).split(/\n(?=- |\d+\. )|\n\n/);
    for (const step of steps.filter(s => /\bask (which|whether|the user)|\bthe user chooses\b|goes to the user|with the user's yes|go through it with the user/i.test(s) && !s.startsWith('---'))) {
      assert.match(step, /unattended/i, `${file} waits for an answer with nobody there:\n${step}`);
    }
  }
});

test('picking either security skill alone brings the other, the review and everything they hand work to', () => {
  for (const env of ['claude', 'codex', 'cursor', 'antigravity']) {
    for (const folder of Object.keys(SECURITY)) {
      const srcs = withPrerequisites(getAllItems([env]).filter(i => i.src === `skills/${folder}`)).map(f => f.src);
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

// A branch that adds a key and takes it out again, with a private file, a text with a character nobody sees,
// a file that isn't text and names a program could take for a command or an option. It then merges a base
// that has a key of its own, adds another key in the merge itself, and takes that one out again too. Git's
// own settings try to hide some of it: a file marked as not text, one shown through a program, two renames.
function leaky(run) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'history-'));
  const { env, cleanup } = isolatedGitEnv();
  try {
    const git = (...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8', env }).trim();
    const write = (name, data) => fs.writeFileSync(path.join(dir, name), data);
    const commit = message => { git('add', '.'); git('commit', '-qm', message); };
    const secret = `sk-${'a1B2'.repeat(8)}`;
    git('init', '-q', '-b', 'base');
    git('config', 'diff.blank.textconv', 'true');
    write('README.md', 'hello\n'); write('.env.example', 'A=\nB=2\nC=3\nD=4\n');
    write('old.md', 'one\ntwo\nhid\u200bden\nfour\n'); commit('start');
    git('checkout', '-qb', 'change');
    write('mcp.json', `{"key": "${secret}"}\n`); commit('add');
    write('mcp.json', '{"key": "${KEY}"}\n'); write('prod.env', 'A=1\n');
    write('AGENTS.md', 'plain\nhid\u200bden\n'); write('café.md', 'é 👍\n');
    write('.gitattributes', 'AGENTS.md -diff\nshown.md diff=blank\n');
    write('shown.md', 'x\u{e0141}\n'); git('mv', 'old.md', 'CLAUDE.md');
    git('mv', '.env.example', '.env'); write('.env', 'A=1\nB=2\nC=3\nD=4\n'); write('echo ran >marker |', 'x\n'); write('-v', 'x\n');
    write('a logo.png', Buffer.from([0x89, 0x50, 0xff, 0xfe, 0x00, 0x0a])); commit('remove');
    git('checkout', '-q', 'base'); write('base.json', `{"key": "${secret}"}\n`); commit('base');
    const base = git('rev-parse', 'HEAD');
    git('checkout', '-q', 'change'); git('merge', '-q', '--no-commit', 'base');
    write('merged.json', `{"key": "${secret}"}\n`); commit('merge');
    write('merged.json', '{}\n'); commit('remove again');
    run({ dir, secret, base, sh: script => spawnSync('sh', ['-c', script], { cwd: dir, encoding: 'utf8', env }).stdout });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
    cleanup();
  }
}

test('the history search finds a secret that was removed again, and never prints it', () => leaky(({ secret, sh }) => {
  const out = sh(accessBlocks()[0]);
  assert.equal(out.match(/^mcp\.json$/gm)?.length, 2, `both commits name the file:\n${out}`);
  assert.equal(out.match(/^merged\.json$/gm)?.length, 2, `a key that only a merge commit adds:\n${out}`);
  assert.match(out, /^prod\.env$/m, 'a file that should not be committed');
  assert.ok(!out.includes(secret.slice(0, 12)), 'the value was printed');
}));

test('the check of a PR finds the same in its range, and text nobody can see', () => leaky(({ dir, secret, base, sh }) => {
  const block = blocks(PR_SECURITY)[0];
  assert.match(block, /^A="<commit before the range>"; B="<head>"$/m);
  const search = A => sh(block.replace('<commit before the range>', A).replace('<head>', 'HEAD'));
  const out = search(base);
  const [keys, files, hidden, rest] = out.split(/^searched$/m)
    .map(part => part.split('\n').filter(line => line && !/^[0-9a-f]{7,}$/.test(line)).sort());
  assert.deepEqual(keys, ['mcp.json', 'mcp.json', 'merged.json', 'merged.json'], 'not the key the base has');
  assert.deepEqual(files, ['.env', 'prod.env']);
  assert.deepEqual(hidden, ['AGENTS.md', 'CLAUDE.md', 'old.md', 'shown.md']);
  assert.deepEqual(rest, [], 'each search says that it ran');
  assert.ok(!out.includes(secret.slice(0, 12)), 'the value was printed');
  assert.ok(!fs.existsSync(path.join(dir, 'marker')), 'a file name was run');
  assert.doesNotMatch(search('no-such-commit'), /searched/, 'a search that failed never says it ran');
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
  assert.match(step, /previous review has `Security: pass`, it reads[^;]*every commit of that range; after a `fail` or `incomplete` it checks the whole PR again/, 'an unfinished check never passes on a later round that read only what changed');
  assert.match(review, /keeps the `Security:` line at `incomplete`/);
  assert.match(review, /a FAIL that only the security check holds/, 'no fix round can clear it, so the turn ends there');
  assert.match(review, /^Security: pass \| fail \| incomplete$/m);
});

test('picking pr-review alone brings the security check', () => {
  for (const env of ['claude', 'codex', 'cursor', 'antigravity']) {
    const srcs = withPrerequisites(getAllItems([env]).filter(i => i.src === 'skills/pr-review')).map(f => f.src);
    assert.equal(srcs.filter(s => s === 'skills/review-pr-security').length, 1, env);
  }
});

test('a package name from the change never reaches the shell', () => {
  const block = blocks(PR_SECURITY)[1];
  assert.match(block, /--data-binary "@\$\{?\w+\}?"/);
  assert.doesNotMatch(block, /<(name|package|version)>/);
});

test('the build skills leave everything around the change to the parts of implement they name', () => {
  const implement = read('skills/implement/SKILL.md');
  for (const heading of ['## 0. Start', '## 1. Load the contract', '## 2. Questions', '## 3. Build each unit', '## 4. Docs impact', '## 5. Open the PR', '## 6. Go on, or hand off']) assert.ok(implement.includes(`\n${heading}\n`), heading);
  assert.match(implement, /^\*\*Plan-less path/m);
  for (const folder of ['build-chore', 'build-fix', 'build-refactor']) {
    assert.match(read(`skills/${folder}/SKILL.md`), /\]\(\.\.\/implement\/SKILL\.md\)'s: its §0, the \*Plan-less path\* in §1, §2, and §4 to §6\..*takes the place of §3's coding; its commits and checks stay/, folder);
    for (const env of ['claude', 'codex', 'cursor', 'antigravity']) {
      const srcs = withPrerequisites(getAllItems([env]).filter(i => i.src === `skills/${folder}`)).map(f => f.src);
      for (const src of ['skills/implement', 'skills/tdd', 'skills/plan-implementation', 'skills/pr-review', ...(folder === 'build-fix' ? [] : ['skills/plan-feature'])]) assert.equal(srcs.filter(s => s === src).length, 1, `${folder} alone does not bring ${src} for ${env}`);
    }
  }
});

// A skill picked on its own in Manual mode still has every skill it sends the agent to.
test('each build, plan and review skill comes with the skills it hands work to', () => {
  const folderOf = new Map(discoverSkills(ROOT).flatMap(s => [[s, s], [readSkillMetadata(ROOT, s).name, s]]));
  for (const folder of ['build-chore', 'build-fix', 'build-prototype', 'build-refactor', 'plan-project', 'plan-status', 'review-concept', 'review-ui']) {
    const srcs = withPrerequisites(getAllItems(['claude']).filter(i => i.src === `skills/${folder}`)).map(f => f.src);
    for (const [, name] of read(`skills/${folder}/SKILL.md`).matchAll(/`\/([a-z][a-z0-9:-]*)/g)) {
      assert.ok(srcs.includes(`skills/${folderOf.get(name)}`), `${folder} alone does not bring /${name}`);
    }
  }
});

// The planners' descriptions send small and broken work elsewhere, so that has to be there too.
test('a planner picked on its own brings the skills its description points to', () => {
  const folderOf = new Map(discoverSkills(ROOT).flatMap(s => [[s, s], [readSkillMetadata(ROOT, s).name, s]]));
  for (const folder of ['plan-feature', 'plan-implementation']) {
    const names = [...read(`skills/${folder}/SKILL.md`).match(/^description: (.*)$/m)[1].matchAll(/\/([a-z][a-z0-9:-]*)/g)].map(m => m[1]);
    assert.ok(names.includes('build:fix'), folder);
    for (const env of ['claude', 'codex', 'cursor', 'antigravity']) {
      const srcs = withPrerequisites(getAllItems([env]).filter(i => i.src === `skills/${folder}`)).map(f => f.src);
      for (const name of names) if (name !== 'plan-feature') assert.ok(srcs.includes(`skills/${folderOf.get(name)}`), `${folder} alone does not bring /${name} for ${env}`);
    }
  }
});

test('the status skill collects with commands that only read', () => {
  const block = read('skills/plan-status/SKILL.md').match(/```bash\n([\s\S]*?)```/)[1];
  const commands = block.trim().split('\n').flatMap(line => line.split('; ')).map(c => c.trim());
  const reads = /^(git fetch -q --all$|git worktree list$|git for-each-ref |git log --branches --not --remotes |gh (pr|issue) list |[DG]=\$\(git (symbolic-ref --quiet --short|rev-parse) |T="\/tmp\/|find [^;]* -name '\*\.md'( -exec grep -l '\^status: ACTIVE' \{\} \+)? 2>\/dev\/null$)/;
  for (const command of commands) assert.match(command, reads, `not a known read-only command: ${command}`);
});

test('a UI review needs a yes for production, and an unattended one never goes there', () => {
  const step = read('skills/review-ui/SKILL.md').split('\n').find(l => l.startsWith('- **Which app:**'));
  assert.match(step, /\*\*Production\*\* only with a yes for this run, and then only looking/);
  assert.match(step, /\*Unattended:\* never production/);
});
