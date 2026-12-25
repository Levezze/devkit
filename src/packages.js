import { discoverSkillNames } from './skill-sync.js';

// Package definitions for AI coding settings installer

export const aiEnvironments = {
  claude: {
    name: 'Claude Code',
    description: 'Claude Code CLI settings, agents, and skills'
  },
  codex: {
    name: 'Codex',
    description: 'Codex global instructions and skills'
  },
  cursor: {
    name: 'Cursor',
    description: 'Cursor global instructions, agents, and skills'
  },
  antigravity: {
    name: 'Antigravity',
    description: 'Antigravity (and T3 Code) global instructions and skills'
  }
};

const skillNames = discoverSkillNames();

function skillFilesForEnvironment(environment, destRoot) {
  const label = aiEnvironments[environment].name;
  return skillNames.map(skill => ({
    src: `skills/${skill}`,
    dest: `${destRoot}/${skill}`,
    name: `${label} /${skill}`,
    environments: [environment],
  }));
}

// Instruction files the user owns. Devkit adds its block between <!-- devkit:begin <id> --> and
// <!-- devkit:end <id> --> markers and never replaces the file (src/managed-section.js).
// ~/.claude/CLAUDE.md is Claude Code's user-level memory file; ~/CLAUDE.md, the old target, was
// read only from sessions started somewhere under HOME.
export const INSTRUCTION_FILES = {
  claude: '~/.claude/CLAUDE.md',
  codex: '~/.codex/AGENTS.md',
  cursor: '~/.cursor/AGENTS.md',
  antigravity: '~/.gemini/AGENTS.md',
};

function sectionFiles(src, section, label) {
  return Object.entries(INSTRUCTION_FILES).map(([environment, dest]) => ({
    src,
    dest,
    name: `${aiEnvironments[environment].name} ${dest.split('/').pop()} (${label})`,
    mode: 'section',
    section,
    environments: [environment],
  }));
}

// Where older installs symlinked the whole of claude/CLAUDE.md. The installer leaves such a link
// in place and reports it; the README says how to migrate.
export const OLD_INSTRUCTION_LINKS = [
  { dest: '~/CLAUDE.md', environments: ['claude'] },
  { dest: '~/.codex/AGENTS.md', environments: ['codex'] },
  { dest: '~/.cursor/AGENTS.md', environments: ['cursor'] },
  { dest: '~/.cursor/CLAUDE.md', environments: ['cursor'] },
  { dest: '~/.gemini/AGENTS.md', environments: ['antigravity'] },
];

export const packages = {
  settings: {
    name: 'Core Settings',
    description: 'Permissions, auto-approve settings, and MCP configuration',
    category: 'settings',
    defaultMode: 'copy',
    files: [
      { src: 'claude/settings.json', dest: '~/.claude/settings.json', name: 'Claude settings.json', environments: ['claude'] },
      { src: 'claude/mcp.json', dest: '~/.mcp.json', name: 'Claude mcp.json', environments: ['claude'] },
    ]
  },
  // The maintainer's own instructions. Opt-in: no mode includes it, categories and manual list it
  // unchecked, and DEVKIT_PERSONAL=1 adds it to an unattended run.
  personal: {
    name: 'Personal Instructions (opt-in)',
    description: "devkit maintainer's personal claude/CLAUDE.md, added as its own section beside the workflow section",
    category: 'personal',
    defaultMode: 'section',
    files: sectionFiles('claude/CLAUDE.md', 'personal', 'personal section'),
  },
  agents: {
    name: 'Agents',
    description: 'Specialized subagents for different tasks (Claude Code and Cursor)',
    category: 'agents',
    defaultMode: 'link',
    files: [
      { src: 'claude/agents/git-master.md', dest: '~/.claude/agents/git-master.md', name: 'Claude git-master', environments: ['claude'] },
      { src: 'claude/agents/code-reviewer.md', dest: '~/.claude/agents/code-reviewer.md', name: 'Claude code-reviewer', environments: ['claude'] },
      { src: 'claude/agents/testing-wizard.md', dest: '~/.claude/agents/testing-wizard.md', name: 'Claude testing-wizard', environments: ['claude'] },
      { src: 'claude/agents/documentation-scholar.md', dest: '~/.claude/agents/documentation-scholar.md', name: 'Claude documentation-scholar', environments: ['claude'] },
      { src: 'claude/agents/api-planner.md', dest: '~/.claude/agents/api-planner.md', name: 'Claude api-planner', environments: ['claude'] },
      { src: 'claude/agents/senior-interviewer.md', dest: '~/.claude/agents/senior-interviewer.md', name: 'Claude senior-interviewer', environments: ['claude'] },
      { src: 'claude/agents/low-effort-coder.md', dest: '~/.claude/agents/low-effort-coder.md', name: 'Claude low-effort-coder', environments: ['claude'] },
      { src: 'claude/agents/git-master.md', dest: '~/.cursor/agents/git-master.md', name: 'Cursor git-master', environments: ['cursor'] },
      { src: 'claude/agents/code-reviewer.md', dest: '~/.cursor/agents/code-reviewer.md', name: 'Cursor code-reviewer', environments: ['cursor'] },
      { src: 'claude/agents/testing-wizard.md', dest: '~/.cursor/agents/testing-wizard.md', name: 'Cursor testing-wizard', environments: ['cursor'] },
      { src: 'claude/agents/documentation-scholar.md', dest: '~/.cursor/agents/documentation-scholar.md', name: 'Cursor documentation-scholar', environments: ['cursor'] },
      { src: 'claude/agents/api-planner.md', dest: '~/.cursor/agents/api-planner.md', name: 'Cursor api-planner', environments: ['cursor'] },
      { src: 'claude/agents/senior-interviewer.md', dest: '~/.cursor/agents/senior-interviewer.md', name: 'Cursor senior-interviewer', environments: ['cursor'] },
    ]
  },
  skills: {
    name: 'Skills',
    description: 'Custom slash command skills shared across Claude Code, Codex, Cursor, and Antigravity (including T3 Code), and the devkit workflow section that routes code changes to them. Each skill entry symlinks the whole skill directory so files added later appear automatically.',
    category: 'skills',
    defaultMode: 'link',
    files: [
      ...skillFilesForEnvironment('claude', '~/.claude/skills'),
      ...skillFilesForEnvironment('codex', '~/.codex/skills'),
      ...skillFilesForEnvironment('cursor', '~/.cursor/skills'),
      ...skillFilesForEnvironment('antigravity', '~/.gemini/config/skills'),
      // Skills call the resolver by absolute path: GUI agent shells often lack the user's PATH.
      { src: 'bin/devkit-config.mjs', dest: '~/.config/devkit/bin/devkit-config', name: 'devkit-config resolver' },
      // Shared reference for /setup-devkit and /setup-project, installed beside the resolver they
      // already depend on, so it resolves whichever of the two skills is linked.
      { src: 'share/workflow-setup.md', dest: '~/.config/devkit/share/workflow-setup.md', name: 'workflow setup reference' },
      // The planner's shared docs, read by the planners and by skills that only need the plan
      // layout (merge-pr, pseudocode, write-a-prd, prd-to-issues), so those don't bring the planner.
      { src: 'share/planner', dest: '~/.config/devkit/share/planner', name: 'shared planner docs' },
      // The procedure the four repository-wide reviews share (/review:architecture and the rest).
      { src: 'share/review', dest: '~/.config/devkit/share/review', name: 'shared review procedure' },
      // /setup-project writes the workflow section into a repo's CLAUDE.md / AGENTS.md through this,
      // with the installer's markers and rules.
      { src: 'bin/devkit-section.mjs', dest: '~/.config/devkit/bin/devkit-section', name: 'devkit-section writer' },
      // /implement, /fix-pr-review and /merge-pr check the request log
      // (share/planner/request-log.md) against the chat's own record with this. It only reads.
      { src: 'bin/devkit-requests.mjs', dest: '~/.config/devkit/bin/devkit-requests', name: 'devkit-requests checker' },
      // The section routes every code change to a build or plan skill, so it ships with them
      // (see ROUTING_SKILL_SRCS).
      ...sectionFiles('claude/devkit-workflow.md', 'workflow', 'devkit workflow section'),
    ]
  },
  plugins: {
    name: 'Plugins Reference',
    description: 'Plugin list for manual installation reference',
    category: 'plugins',
    defaultMode: 'copy',
    files: [
      { src: 'claude/plugins/installed_plugins.json', dest: '~/.claude/plugins/installed_plugins.json', name: 'plugins.json', environments: ['claude'] },
    ]
  },
  shell: {
    name: 'Shell Config',
    description: 'Managed .zshrc with plugins, aliases, and tool inits (carapace, atuin, zoxide, fzf)',
    category: 'shell',
    defaultMode: 'copy',
    files: [
      { src: 'shell/zshrc', dest: '~/.zshrc', name: '.zshrc' },
    ]
  }
};

// Manual mode installs exactly the picked items, so a picked skill brings what it cannot run
// without:
// - the setup skills need the resolver and their shared reference, and setup-project the
//   section writer;
// - the review skills need the resolver, and pr-review copies the adversarial-reviewer rubric
//   and briefs review-pr-security's reader from its siblings;
// - merge-pr's gate needs a pr-review run, the fixer it starts opens a PR with pr and fixes its
//   review with fix-pr-review, and its close reads share/planner's views.md. pr-review alone is
//   a read-only review: its hand-off to fix-pr-review and merge-pr applies only inside a request
//   to merge, so it doesn't bring them;
//   fix-pr-review commits through git-commit; afk-merge runs pr, merge-pr and fix-pr-review;
// - implement hands its coding to tdd or delegate-build, opens the PR with pr, hands an AFK run
//   to afk-merge, and reads the plan layout from share/planner (via plan-implementation), the
//   questions format from fix-pr-review and the blocker definition from adversarial-reviewer. It,
//   pr-review, fix-pr-review and merge-pr run the request log's checker;
// - plan-implementation runs the resolver and reads write-a-prd, prd-to-issues, pseudocode and
//   setup-project; plan-feature runs plan-implementation and grilling. The planners' shared docs
//   are their own target, share/planner, so write-a-prd, prd-to-issues, pseudocode and merge-pr
//   read them without bringing the planner. Those docs run the resolver, so share/planner brings
//   it, and write-a-prd runs it itself; prd-to-issues also finds its plan folder as write-a-prd
//   does. The planners and pseudocode write their documents through discussion-doc, so it comes
//   with them; grilling only names it, for when one is already open, so it doesn't bring it.
//   The walk adds each file once, so a cycle ends it;
// - the repository-wide reviews follow one procedure, share/review, which gets a second reading from
//   consult-peers and sends what it finds to implement and the planners; review-architecture also
//   reads domain-modeling's ADR-FORMAT.md. plan-security does two of review-security's steps and
//   hands its account work to build-security, which reads the plan's rules back from it, and the
//   principles to setup-project;
// - plan-project doubts its idea through review-concept, looks at where things stand through
//   plan-status, and hands each feature to the planners;
// - a retired skill's stub names its replacements, so picking the stub brings them, and
//   grill-with-docs reads grilling and domain-modeling;
// - consult-peers runs the resolver for its own section and carries its own launch lines, so it
//   needs nothing from pr-review;
// - a skill can also need an agent: git-commit dispatches git-master, pr-review's audit runs
//   code-reviewer, delegate-build hands its coding to low-effort-coder and commits through
//   git-commit, and documentation-pass runs documentation-scholar.
// - the ADR rule lives in domain-modeling's ADR-FORMAT.md, so documentation-pass, implement and
//   plan-implementation bring it; merge-pr starts a finished plan's close-out through
//   documentation-pass, which reads share/planner's archiving rules and opens its PR through git-commit and pr; discussion-doc keeps a
//   standalone document local with share/planner's exclude block. The agent comes only where the
//   environment has a target for it; setup-skills.test.mjs checks every agent a skill names.
// Prerequisites are followed transitively.
export const SETUP_PREREQUISITE_SRCS = ['bin/devkit-config.mjs', 'share/workflow-setup.md'];
// What share/review sends an agent to. The skills are listed here and not under share/review, which
// is one file for every environment and would bring them for all of them.
const REVIEW_NEEDS = ['share/review', 'skills/consult-peers', 'skills/implement', 'skills/build-fix', 'skills/build-refactor', 'skills/plan-implementation', 'skills/plan-feature'];
// The build skills replace /implement's coding step and leave everything around it to /implement.
const BUILD_NEEDS = ['skills/implement', 'skills/tdd', 'skills/plan-implementation'];
const PREREQUISITES = {
  'skills/setup-devkit': SETUP_PREREQUISITE_SRCS,
  'skills/setup-project': [...SETUP_PREREQUISITE_SRCS, 'bin/devkit-section.mjs'],
  'skills/pr-review': ['bin/devkit-config.mjs', 'bin/devkit-requests.mjs', 'skills/adversarial-reviewer', 'skills/review-pr-security', 'claude/agents/code-reviewer.md'],
  'skills/review-pr-security': ['bin/devkit-config.mjs'],
  'skills/git-commit': ['claude/agents/git-master.md'],
  'skills/fix-pr-review': ['bin/devkit-config.mjs', 'bin/devkit-requests.mjs', 'skills/git-commit'],
  'skills/adversarial-reviewer': ['bin/devkit-config.mjs'],
  'skills/consult-peers': ['bin/devkit-config.mjs'],
  'skills/merge-pr': ['skills/pr-review', 'share/planner', 'bin/devkit-requests.mjs', 'skills/fix-pr-review', 'skills/pr', 'skills/documentation-pass'],
  'skills/afk-merge': ['skills/pr', 'skills/merge-pr', 'skills/fix-pr-review'],
  'skills/plan-implementation': ['bin/devkit-config.mjs', 'share/planner', 'skills/write-a-prd', 'skills/prd-to-issues', 'skills/pseudocode', 'skills/setup-project', 'skills/discussion-doc', 'skills/domain-modeling'],
  'skills/write-a-prd': ['bin/devkit-config.mjs', 'share/planner'],
  'share/planner': ['bin/devkit-config.mjs'],
  'share/review': ['bin/devkit-config.mjs'],
  'skills/review-architecture': [...REVIEW_NEEDS, 'skills/domain-modeling'],
  'skills/review-code-quality': REVIEW_NEEDS,
  'skills/review-implementation': REVIEW_NEEDS,
  'skills/review-security': REVIEW_NEEDS,
  'skills/plan-security': ['bin/devkit-config.mjs', 'skills/setup-project', 'skills/review-security', 'skills/build-security', 'skills/consult-peers', 'skills/implement', 'skills/plan-implementation', 'skills/plan-feature'],
  'skills/build-security': ['skills/plan-security', 'skills/wizard'],
  'skills/build-fix': BUILD_NEEDS,
  'skills/build-chore': [...BUILD_NEEDS, 'skills/build-fix', 'skills/build-refactor'],
  'skills/build-refactor': [...BUILD_NEEDS, 'skills/build-fix', 'skills/plan-feature'],
  'skills/build-prototype': ['skills/discussion-doc', 'skills/plan-feature', 'skills/plan-implementation'],
  'skills/plan-project': ['bin/devkit-config.mjs', 'share/planner', 'skills/plan-status', 'skills/review-concept', 'skills/plan-feature', 'skills/plan-implementation', 'skills/plan-security', 'skills/build-prototype', 'skills/discussion-doc', 'skills/domain-modeling'],
  'skills/plan-status': ['bin/devkit-config.mjs', 'share/planner'],
  'skills/review-concept': ['skills/consult-peers', 'skills/discussion-doc', 'skills/build-prototype'],
  'skills/review-ui': ['skills/build-fix', 'skills/plan-implementation'],
  'skills/prd-to-issues': ['share/planner', 'skills/write-a-prd'],
  'skills/plan-feature': ['skills/plan-implementation', 'skills/grilling', 'skills/write-a-prd', 'skills/prd-to-issues', 'skills/discussion-doc'],
  'skills/pseudocode': ['share/planner', 'skills/discussion-doc'],
  'skills/grill-me': ['skills/grilling'],
  'skills/grill-with-docs': ['skills/grilling', 'skills/domain-modeling'],
  'skills/ubiquitous-language': ['skills/domain-modeling'],
  'skills/review-code': ['skills/adversarial-reviewer'],
  'skills/improve-codebase-architecture': ['skills/review-architecture'],
  'skills/diagnosing-bugs': ['skills/build-fix'],
  'skills/ddd': ['skills/review-ui'],
  'skills/e2e-playwright-test': ['skills/review-ui'],
  'skills/evaluate': ['skills/implement', 'skills/pr-review'],
  'skills/delegate-build': ['claude/agents/low-effort-coder.md', 'skills/git-commit'],
  'skills/documentation-pass': ['claude/agents/documentation-scholar.md', 'skills/domain-modeling', 'share/planner', 'skills/git-commit', 'skills/pr'],
  'skills/discussion-doc': ['share/planner'],
  'skills/document': ['skills/implement', 'skills/pr-review', 'skills/documentation-pass'],
  'skills/implement': ['bin/devkit-config.mjs', 'bin/devkit-requests.mjs', 'share/planner', 'skills/tdd', 'skills/delegate-build', 'skills/pr', 'skills/afk-merge', 'skills/fix-pr-review', 'skills/git-commit', 'skills/plan-implementation', 'skills/adversarial-reviewer', 'skills/domain-modeling'],
};

// The prerequisites a skill names itself, before the transitive walk.
export function directPrerequisites(src) {
  return [...(PREREQUISITES[src] || [])];
}

// The packages a prerequisite can come from.
const PREREQUISITE_PACKAGES = ['skills', 'agents'];

export function withSetupPrerequisites(items) {
  const out = [...items];
  const sameEnv = (file, item) => !file.environments || !item.environments
    || file.environments.some(env => item.environments.includes(env));
  // `out` grows while it is walked, so an added prerequisite brings its own. Each file is added
  // once, so a cycle in PREREQUISITES ends the walk instead of looping.
  for (let i = 0; i < out.length; i++) {
    const item = out[i];
    for (const src of PREREQUISITES[item.src] || []) {
      for (const pkgName of PREREQUISITE_PACKAGES) {
        const pkg = packages[pkgName];
        for (const file of pkg.files.filter(f => f.src === src && sameEnv(f, item))) {
          if (out.some(o => o.src === file.src && o.dest === file.dest)) continue;
          out.push({ ...file, mode: resolveMode(file, pkg), package: pkgName, packageName: pkg.name });
        }
      }
    }
  }
  return out;
}

// What the workflow section routes to. An install writes the section for an environment only
// when these come with it; otherwise the section would name commands the agent cannot run.
export const ROUTING_SKILL_SRCS = ['skills/implement', 'skills/build-chore', 'skills/build-fix', 'skills/build-refactor', 'skills/build-prototype', 'skills/plan-implementation', 'skills/plan-feature', 'skills/plan-project', 'bin/devkit-config.mjs'];

// The routing prerequisites of a workflow section file that `files` lacks for its environment.
// `isAvailable` narrows `files` to the entries actually in place; by default, every entry counts.
export function missingRoutingSkills(files, sectionFile, isAvailable = () => true) {
  const envs = sectionFile.environments ?? [];
  return ROUTING_SKILL_SRCS.filter(src => !files.some(f => f.src === src
    && (!f.environments || f.environments.some(env => envs.includes(env)))
    && isAvailable(f)));
}

// Every managed section devkit can write, from any package, for the given environments.
export function instructionSections(selectedEnvironments = Object.keys(aiEnvironments)) {
  return getFilesForPackages(Object.keys(packages), selectedEnvironments).filter(file => file.mode === 'section');
}

// Installation modes
export const modes = {
  minimal: {
    name: 'Minimal',
    description: 'Settings + permissions only',
    packages: ['settings']
  },
  full: {
    name: 'Full',
    description: 'Everything (settings, agents, skills, plugins, shell)',
    packages: ['settings', 'agents', 'skills', 'plugins', 'shell']
  }
};

// Resolve effective mode: per-file override beats package default beats 'copy'
function resolveMode(file, pkg) {
  return file.mode ?? pkg.defaultMode ?? 'copy';
}

function fileMatchesEnvironments(file, selectedEnvironments) {
  if (!file.environments) return true;
  return file.environments.some(environment => selectedEnvironments.includes(environment));
}

// Get all files for given package names
export function getFilesForPackages(packageNames, selectedEnvironments = Object.keys(aiEnvironments)) {
  const files = [];
  for (const pkgName of packageNames) {
    const pkg = packages[pkgName];
    if (pkg) {
      for (const file of pkg.files) {
        if (!fileMatchesEnvironments(file, selectedEnvironments)) continue;
        files.push({ ...file, mode: resolveMode(file, pkg) });
      }
    }
  }
  return files;
}

// Get all items for manual selection
export function getAllItems(selectedEnvironments = Object.keys(aiEnvironments)) {
  const items = [];
  for (const [pkgName, pkg] of Object.entries(packages)) {
    for (const file of pkg.files) {
      if (!fileMatchesEnvironments(file, selectedEnvironments)) continue;
      items.push({
        ...file,
        mode: resolveMode(file, pkg),
        package: pkgName,
        packageName: pkg.name
      });
    }
  }
  return items;
}
