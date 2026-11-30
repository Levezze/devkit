// End-of-install hint for /setup-devkit and /setup-project. Skills run inside an agent, so
// the installer cannot run them; it only says what to type, and names only the setup skills
// whose link is actually in place. Kept free of inquirer: test/setup-skills.test.mjs.

const SETUP_SKILLS = { 'skills/setup-devkit': 'setup-devkit', 'skills/setup-project': 'setup-project' };

export function setupHints({ installedFiles, isAvailable }) {
  const ready = new Set(installedFiles
    .filter(file => file.src in SETUP_SKILLS && isAvailable(file))
    .map(file => SETUP_SKILLS[file.src]));
  const devkit = ready.has('setup-devkit');
  const project = ready.has('setup-project');
  if (devkit && project) {
    return [
      'Workflow config: run /setup-devkit in your AI tool for machine-wide defaults,',
      'then /setup-project inside each repo. Both show the file before writing it.',
    ];
  }
  if (devkit) return ['Workflow config: run /setup-devkit in your AI tool for machine-wide defaults. It shows the file before writing it.'];
  if (project) return ['Workflow config: run /setup-project in your AI tool inside each repo. It shows the file before writing it.'];
  return [];
}
