// End-of-install hint for /setup-devkit and /setup-project. Skills run inside an agent, so
// the installer cannot run them; it only says what to type. It never prompts, so a piped or
// CI install is never blocked. Kept free of inquirer: test/setup-skills.test.mjs.

const SETUP_SKILLS = ['skills/setup-devkit', 'skills/setup-project'];

export function setupHints({ installedFiles, results }) {
  const installed = installedFiles.some(file => SETUP_SKILLS.includes(file.src));
  if (!installed || results.failed > 0) return [];
  return [
    'Workflow config: run /setup-devkit in your AI tool for machine-wide defaults,',
    'then /setup-project inside each repo. Both show the file before writing it.',
  ];
}
