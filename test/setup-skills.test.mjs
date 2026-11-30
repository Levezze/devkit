// Behaviour tests for the /setup-devkit and /setup-project wiring:
// - the installer's end-of-install hint (src/setup-offer.js); skills run inside an agent,
//   so the installer only names the setup skills that are actually linked;
// - manual mode bringing a setup skill's prerequisites;
// - the shared reference both skills read, which must be installed where they look for it.
// Run: node --test test/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setupHints } from '../src/setup-offer.js';
import { getFilesForPackages, getAllItems, withSetupPrerequisites, directPrerequisites } from '../src/packages.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const PREREQS = [
  { src: 'bin/devkit-config.mjs', dest: '~/.config/devkit/bin/devkit-config' },
  { src: 'share/workflow-setup.md', dest: '~/.config/devkit/share/workflow-setup.md' },
];
const SETUP_FILES = [
  { src: 'skills/setup-devkit', dest: '~/.claude/skills/setup-devkit' },
  { src: 'skills/setup-project', dest: '~/.claude/skills/setup-project' },
  ...PREREQS,
];
// The prerequisites are in place unless a test says otherwise.
const available = (...srcs) => file => srcs.includes(file.src) || PREREQS.some(p => p.src === file.src);

test('the hint names both setup skills when both are available', () => {
  const text = setupHints({ installedFiles: SETUP_FILES, isAvailable: available('skills/setup-devkit', 'skills/setup-project') }).join('\n');
  assert.match(text, /\/setup-devkit/);
  assert.match(text, /\/setup-project/);
});

test('the hint names only the setup skills that are actually available', () => {
  const onlyProject = setupHints({ installedFiles: SETUP_FILES, isAvailable: available('skills/setup-project') }).join('\n');
  assert.match(onlyProject, /\/setup-project/);
  assert.doesNotMatch(onlyProject, /\/setup-devkit/);
  const onlyDevkit = setupHints({ installedFiles: SETUP_FILES, isAvailable: available('skills/setup-devkit') }).join('\n');
  assert.match(onlyDevkit, /\/setup-devkit/);
  assert.doesNotMatch(onlyDevkit, /\/setup-project/);
});

test('no hint when no setup skill is available', () => {
  assert.deepEqual(setupHints({ installedFiles: SETUP_FILES, isAvailable: () => false }), []);
  const files = [{ src: 'claude/CLAUDE.md', dest: '~/CLAUDE.md' }];
  assert.deepEqual(setupHints({ installedFiles: files, isAvailable: () => true }), []);
});

// Each skill stops at its first step when the resolver or the shared reference is missing,
// so the hint must not send the user to a skill that cannot start.
test('a missing prerequisite is named for repair instead of hinting the skills', () => {
  for (const missing of PREREQS) {
    const isAvailable = file => file.src !== missing.src;
    const text = setupHints({ installedFiles: SETUP_FILES, isAvailable }).join('\n');
    assert.ok(text.includes(missing.dest), `${missing.dest} is not named:\n${text}`);
    assert.doesNotMatch(text, /run \/setup-/, `still tells the user to run a setup skill:\n${text}`);
    for (const other of PREREQS.filter(p => p !== missing)) {
      assert.ok(!text.includes(other.dest), `${other.dest} is fine but named:\n${text}`);
    }
  }
});

test('a prerequisite left out of the install counts as missing', () => {
  const files = SETUP_FILES.filter(f => f.src !== 'share/workflow-setup.md');
  const text = setupHints({ installedFiles: files, isAvailable: () => true }).join('\n');
  assert.match(text, /workflow-setup\.md/);
  assert.doesNotMatch(text, /run \/setup-/);
});

// Manual mode installs exactly the picked items, so a setup skill picked alone must bring
// the two files it cannot run without.
test('picking one setup skill alone in manual mode also installs its prerequisites', () => {
  for (const skill of ['setup-devkit', 'setup-project']) {
    const picked = getAllItems(['claude']).filter(item => item.src === `skills/${skill}`);
    assert.equal(picked.length, 1);
    const files = withSetupPrerequisites(picked);
    for (const src of ['bin/devkit-config.mjs', 'share/workflow-setup.md']) {
      const entry = files.find(f => f.src === src);
      assert.ok(entry, `${skill} alone does not bring ${src}`);
      assert.equal(entry.mode, 'link');
    }
  }
});

test('prerequisites are added once and only for the setup skills', () => {
  const items = getAllItems(['claude']);
  const both = withSetupPrerequisites(items.filter(i => /^skills\/setup-/.test(i.src) || i.src === 'bin/devkit-config.mjs'));
  assert.equal(both.filter(f => f.src === 'bin/devkit-config.mjs').length, 1);
  assert.equal(both.filter(f => f.src === 'share/workflow-setup.md').length, 1);
  const other = items.filter(i => i.src === 'skills/tdd');
  assert.deepEqual(withSetupPrerequisites(other), other);
});

// Both skills point at one shared reference installed beside the resolver, so it must be
// part of every install that carries the resolver, and the path the skills name must be
// the path the installer writes.
test('the shared setup reference ships with the resolver and both skills point at it', () => {
  const files = getFilesForPackages(['skills'], ['claude']);
  const resolver = files.find(f => f.src === 'bin/devkit-config.mjs');
  const shared = files.find(f => f.src === 'share/workflow-setup.md');
  assert.ok(resolver, 'resolver entry missing');
  assert.ok(shared, 'shared setup reference entry missing from the skills package');
  assert.ok(fs.existsSync(path.join(ROOT, shared.src)), `${shared.src} does not exist`);
  for (const env of ['codex', 'cursor', 'antigravity']) {
    assert.ok(getFilesForPackages(['skills'], [env]).some(f => f.src === shared.src), `not installed for ${env}`);
  }
  for (const skill of ['setup-devkit', 'setup-project']) {
    const text = fs.readFileSync(path.join(ROOT, 'skills', skill, 'SKILL.md'), 'utf8');
    assert.ok(text.includes(shared.dest), `${skill}/SKILL.md does not point at ${shared.dest}`);
  }
});

test('the setup skills are user-invoked only', () => {
  for (const skill of ['setup-devkit', 'setup-project']) {
    const text = fs.readFileSync(path.join(ROOT, 'skills', skill, 'SKILL.md'), 'utf8');
    const frontmatter = text.split('---')[1];
    assert.match(frontmatter, /^disable-model-invocation: true$/m, `${skill} must not be model-invoked`);
  }
});

// The review skills look config up through the resolver, and pr-review copies the
// adversarial-reviewer rubric from its sibling folder, so a manual pick brings both along.
test('picking a review skill alone also installs the resolver, and pr-review its rubric', () => {
  for (const skill of ['pr-review', 'fix-pr-review', 'adversarial-reviewer']) {
    const picked = getAllItems(['claude']).filter(item => item.src === `skills/${skill}`);
    assert.equal(picked.length, 1);
    const files = withSetupPrerequisites(picked);
    assert.equal(files.filter(f => f.src === 'bin/devkit-config.mjs').length, 1, `${skill} alone does not bring the resolver`);
    assert.ok(!files.some(f => f.src === 'share/workflow-setup.md'), `${skill} does not need the setup reference`);
  }
  const pr = withSetupPrerequisites(getAllItems(['codex']).filter(item => item.src === 'skills/pr-review'));
  const rubric = pr.filter(f => f.src === 'skills/adversarial-reviewer');
  assert.equal(rubric.length, 1, 'pr-review alone does not bring its rubric for the same environment');
  assert.match(rubric[0].dest, /\.codex\/skills/);
});

// The planners read their shared procedure, the resolver and the skills they call from sibling
// folders, so a manual pick of either brings them for the same environment.
const PLANNER_NEEDS = {
  'plan-implementation': ['bin/devkit-config.mjs', 'skills/write-a-prd', 'skills/prd-to-issues', 'skills/pseudocode', 'skills/setup-project'],
  'plan-feature': ['skills/plan-implementation', 'bin/devkit-config.mjs', 'skills/grilling', 'skills/write-a-prd', 'skills/prd-to-issues', 'skills/pseudocode'],
};
// A retired skill's stub sends the user to the skills that replaced it, so those come with it.
const STUB_NEEDS = {
  'grill-me': ['skills/grilling'],
  'ubiquitous-language': ['skills/domain-modeling'],
  'review-code': ['skills/adversarial-reviewer', 'bin/devkit-config.mjs'],
  evaluate: ['skills/implement', 'skills/pr-review'],
  document: ['skills/implement', 'skills/pr-review', 'skills/documentation-pass'],
};
for (const [skill, needs] of Object.entries({ ...PLANNER_NEEDS, ...STUB_NEEDS })) {
  test(`picking ${skill} alone brings ${needs.join(', ')}`, () => {
    for (const env of ['claude', 'codex', 'cursor', 'antigravity']) {
      const files = withSetupPrerequisites(getAllItems([env]).filter(item => item.src === `skills/${skill}`));
      for (const src of needs) {
        const found = files.filter(f => f.src === src);
        assert.equal(found.length, 1, `${skill} alone does not bring ${src} for ${env}`);
        if (src.startsWith('skills/')) assert.deepEqual(found[0].environments, [env]);
      }
    }
  });
}

test('picking merge-pr alone brings pr-review and, through it, the resolver and rubric', () => {
  const files = withSetupPrerequisites(getAllItems(['claude']).filter(item => item.src === 'skills/merge-pr'));
  for (const src of ['skills/pr-review', 'bin/devkit-config.mjs', 'skills/adversarial-reviewer']) {
    assert.equal(files.filter(f => f.src === src).length, 1, `merge-pr alone does not bring ${src}`);
  }
});

test('picking afk-merge alone brings the skills it runs and, through them, the resolver and rubric', () => {
  const files = withSetupPrerequisites(getAllItems(['claude']).filter(item => item.src === 'skills/afk-merge'));
  for (const src of ['skills/pr', 'skills/merge-pr', 'skills/fix-pr-review', 'skills/git-commit', 'skills/pr-review', 'bin/devkit-config.mjs', 'skills/adversarial-reviewer']) {
    assert.equal(files.filter(f => f.src === src).length, 1, `afk-merge alone does not bring ${src}`);
  }
});

test('picking fix-pr-review alone brings git-commit, which its commit step runs', () => {
  const files = withSetupPrerequisites(getAllItems(['claude']).filter(item => item.src === 'skills/fix-pr-review'));
  assert.equal(files.filter(f => f.src === 'skills/git-commit').length, 1);
});

// /setup-project writes the workflow section into a repo's instruction files through the
// installed writer, so picking it alone must bring the writer, and the skill must name the path
// the installer writes.
test('setup-project brings the section writer and points at its installed path', () => {
  const picked = getAllItems(['claude']).filter(i => i.src === 'skills/setup-project');
  const writer = withSetupPrerequisites(picked).find(f => f.src === 'bin/devkit-section.mjs');
  assert.ok(writer, 'setup-project alone does not bring bin/devkit-section.mjs');
  assert.equal(writer.mode, 'link');
  assert.equal(writer.dest, '~/.config/devkit/bin/devkit-section');
  const doc = fs.readFileSync(path.join(ROOT, 'skills', 'setup-project', 'SKILL.md'), 'utf8');
  assert.ok(doc.includes(writer.dest), 'setup-project does not run the installed writer');
  assert.ok(!withSetupPrerequisites(getAllItems(['claude']).filter(i => i.src === 'skills/setup-devkit'))
    .some(f => f.src === 'bin/devkit-section.mjs'), 'setup-devkit does not need the writer');
});

// implement hands its coding to tdd or delegate-build, opens the PR with pr, hands an AFK run to
// afk-merge, reads the plan layout from plan-implementation and the questions format from
// fix-pr-review, and finds the plan through the resolver; a manual pick brings all of them.
test('picking implement alone brings the skills it hands off to and the resolver', () => {
  for (const env of ['claude', 'codex']) {
    const files = withSetupPrerequisites(getAllItems([env]).filter(item => item.src === 'skills/implement'));
    for (const src of ['skills/tdd', 'skills/delegate-build', 'skills/pr', 'skills/afk-merge', 'skills/merge-pr', 'skills/fix-pr-review', 'skills/git-commit', 'skills/plan-implementation', 'skills/pr-review', 'skills/adversarial-reviewer', 'bin/devkit-config.mjs']) {
      assert.equal(files.filter(f => f.src === src).length, 1, `implement alone does not bring ${src} for ${env}`);
    }
  }
});

test('implement names adversarial-reviewer directly, not only through afk-merge', () => {
  assert.ok(directPrerequisites('skills/implement').includes('skills/adversarial-reviewer'));
});

// A skill can need an agent as well as a skill: /git-commit dispatches git-master (so fix-pr-review
// and implement need it through git-commit), and pr-review's audit runs code-reviewer. Where an
// environment has an agent target (Claude Code, Cursor) a manual pick brings the agent; where it
// has none (Codex, Antigravity) nothing is added, and git-commit's direct-commit fallback and
// pr-review's own audit cover the gap.
const AGENT_NEEDS = {
  'fix-pr-review': 'git-master',
  'git-commit': 'git-master',
  implement: 'git-master',
  'pr-review': 'code-reviewer',
};
for (const [skill, agent] of Object.entries(AGENT_NEEDS)) {
  test(`picking ${skill} alone brings the ${agent} agent where the environment has agents`, () => {
    for (const [env, dir] of [['claude', '~/.claude/agents'], ['cursor', '~/.cursor/agents']]) {
      const files = withSetupPrerequisites(getAllItems([env]).filter(item => item.src === `skills/${skill}`));
      const found = files.filter(f => f.src === `claude/agents/${agent}.md`);
      assert.equal(found.length, 1, `${skill} alone does not bring ${agent} for ${env}`);
      assert.equal(found[0].dest, `${dir}/${agent}.md`);
      assert.deepEqual(found[0].environments, [env]);
      assert.equal(found[0].package, 'agents');
      assert.equal(found[0].mode, 'link');
    }
    for (const env of ['codex', 'antigravity']) {
      const files = withSetupPrerequisites(getAllItems([env]).filter(item => item.src === `skills/${skill}`));
      assert.ok(!files.some(f => f.src.startsWith('claude/agents/')), `${skill} brings an agent for ${env}, which has no agent target`);
    }
  });
}

// write-a-prd and prd-to-issues read plan-implementation's shared files, and plan-implementation
// runs both, so the prerequisites form a cycle. The walk adds each file once, so it ends.
test('write-a-prd and prd-to-issues bring plan-implementation, and the cycle ends with one copy of each', { timeout: 5000 }, () => {
  for (const skill of ['write-a-prd', 'prd-to-issues']) {
    for (const env of ['claude', 'codex', 'cursor', 'antigravity']) {
      const files = withSetupPrerequisites(getAllItems([env]).filter(item => item.src === `skills/${skill}`));
      for (const src of ['skills/plan-implementation', 'skills/write-a-prd', 'skills/prd-to-issues']) {
        assert.equal(files.filter(f => f.src === src).length, 1, `${skill} alone does not bring exactly one ${src} for ${env}`);
      }
      const keys = files.map(f => `${f.src} ${f.dest}`);
      assert.equal(new Set(keys).size, keys.length, `duplicate entries for ${skill} on ${env}`);
    }
  }
});

// Every file a skill reads from a sibling skill's folder (`../<skill>/...`) must come with it on a
// manual pick, directly or transitively. A reference the skill says it can do without is listed
// here with that fallback.
const OPTIONAL_SIBLING_READS = {
  // "if it isn't installed, record terms in PRD §1.12"
  'plan-feature': ['domain-modeling'],
};
test('every sibling-skill file a skill reads comes with it on a manual pick', () => {
  const skillsDir = path.join(ROOT, 'skills');
  const markdown = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? markdown(p) : p.endsWith('.md') ? [fs.readFileSync(p, 'utf8')] : [];
  });
  const gaps = [];
  for (const skill of fs.readdirSync(skillsDir)) {
    const text = markdown(path.join(skillsDir, skill)).join('\n');
    const reads = new Set([...text.matchAll(/\.\.\/([a-z0-9-]+)\//g)].map(m => m[1])
      .filter(r => r !== skill && fs.existsSync(path.join(skillsDir, r))
        && !(OPTIONAL_SIBLING_READS[skill] || []).includes(r)));
    for (const env of ['claude', 'codex']) {
      const files = withSetupPrerequisites(getAllItems([env]).filter(i => i.src === `skills/${skill}`));
      for (const r of reads) if (!files.some(f => f.src === `skills/${r}`)) gaps.push(`${skill} -> ${r} (${env})`);
    }
  }
  assert.deepEqual(gaps, []);
});
