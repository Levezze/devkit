import inquirer from 'inquirer';
import chalk from 'chalk';
import { aiEnvironments, packages, modes, getFilesForPackages, getAllItems, withSetupPrerequisites, instructionSections } from './packages.js';
import { installFiles, applyOpus200kPreference, currentOpus200kPreference, isLinkedFromDevkit, sectionsPresent, uninstallSections } from './installer.js';
import { setupHints } from './setup-offer.js';
import { ask } from './prompt.js';

// Print header
function printHeader() {
  console.log('');
  console.log(chalk.cyan('  ╭──────────────────────────────────────╮'));
  console.log(chalk.cyan('  │') + chalk.bold('   Devkit Installer                   ') + chalk.cyan('│'));
  console.log(chalk.cyan('  ╰──────────────────────────────────────╯'));
  console.log('');
}

function parseEnvironmentList(value) {
  if (!value) return null;
  const valid = new Set(Object.keys(aiEnvironments));
  const selected = value
    .split(',')
    .map(item => item.trim())
    .filter(item => valid.has(item));
  return selected.length > 0 ? selected : null;
}

async function selectScope() {
  if (process.env.DEVKIT_AI_ONLY === '1') return true;
  if (process.env.DEVKIT_AI_ONLY === '0') return false;

  return ask({
    type: 'confirm',
    message: 'Only install AI coding related config? (skips shell config)',
    default: true
  }, true, 'yes');
}

async function selectEnvironments() {
  const envFromShell = parseEnvironmentList(process.env.DEVKIT_AI_ENVS);
  if (envFromShell) return envFromShell;

  const all = Object.keys(aiEnvironments);
  return ask({
    type: 'checkbox',
    message: 'Select AI coding environments to configure:',
    choices: Object.entries(aiEnvironments).map(([key, env]) => ({
      name: `${env.name} ${chalk.gray(`(${env.description})`)}`,
      value: key,
      checked: true
    })),
    validate: selected => selected.length > 0 || 'Select at least one environment'
  }, all, `all (${all.join(', ')})`);
}

function filterPackagesForScope(packageNames, aiOnly) {
  if (!aiOnly) return packageNames;
  return packageNames.filter(packageName => packageName !== 'shell');
}

function packagesForChoices(selectedEnvironments, aiOnly) {
  return Object.entries(packages)
    .map(([key, pkg]) => {
      const files = getFilesForPackages([key], selectedEnvironments);
      return [key, pkg, files.length];
    })
    .filter(([key, _pkg, fileCount]) => fileCount > 0 && (!aiOnly || key !== 'shell'));
}

// Select installation mode. DEVKIT_MODE=minimal|full answers it for an unattended run.
async function selectMode() {
  if (['minimal', 'full'].includes(process.env.DEVKIT_MODE)) return process.env.DEVKIT_MODE;
  return ask({
    type: 'list',
    message: 'Select installation mode:',
    choices: [
        {
          name: `${chalk.bold('Minimal')} ${chalk.gray('(settings only; instruction files untouched)')}`,
          value: 'minimal'
        },
        {
          name: `${chalk.bold('Full')} ${chalk.gray('(everything)')}`,
          value: 'full'
        },
        {
          name: `${chalk.bold('Categories')} ${chalk.gray('(select packages)')}`,
          value: 'categories'
        },
        {
          name: `${chalk.bold('Manual')} ${chalk.gray('(select individual items)')}`,
          value: 'manual'
        }
      ]
  }, 'minimal', 'minimal');
}

// Select packages (categories mode)
async function selectPackages(selectedEnvironments, aiOnly) {
  return ask({
    type: 'checkbox',
    message: 'Select packages to install:',
    choices: packagesForChoices(selectedEnvironments, aiOnly).map(([key, pkg, fileCount]) => ({
      name: `${pkg.name} ${chalk.gray(`(${fileCount} items)`)}`,
      value: key,
      checked: key === 'settings' // Settings checked by default
    }))
  }, ['settings'], 'settings');
}

// Select individual items (manual mode)
async function selectItems(selectedEnvironments, aiOnly) {
  const allItems = getAllItems(selectedEnvironments)
    .filter(item => !aiOnly || item.package !== 'shell');

  // Group items by package for better UX
  const choices = [];
  let currentPackage = null;

  for (const item of allItems) {
    if (currentPackage !== item.package) {
      if (currentPackage !== null) {
        choices.push(new inquirer.Separator());
      }
      choices.push(new inquirer.Separator(chalk.cyan(`── ${item.packageName} ──`)));
      currentPackage = item.package;
    }
    choices.push({
      name: item.name,
      value: item,
      checked: item.package === 'settings' // Settings items checked by default
    });
  }

  return ask({
    type: 'checkbox',
    message: 'Select items to install:',
    choices,
    pageSize: 20
  }, allItems.filter(item => item.package === 'settings'), 'settings items');
}

// Opt-in (off by default): make Opus auto-compact at ~200k by setting
// "autoCompactWindow": 233000 in settings.json (keeps the 1M model so the window
// can reach it). Only offered when Claude's settings.json is part of the install.
async function selectOpus200k() {
  if (process.env.DEVKIT_OPUS_200K === '1') return true;
  if (process.env.DEVKIT_OPUS_200K === '0') return false;
  // Non-interactive (CI/headless/piped): null means "leave settings.json untouched",
  // which is not the same as re-applying the current state (that migrates old keys).
  return ask({
    type: 'confirm',
    message: 'Auto-compact Opus at ~200k tokens (sets autoCompactWindow=233000)?',
    default: currentOpus200kPreference()
  }, null, 'leave ~/.claude/settings.json untouched');
}

// Confirm installation
async function confirmInstall(fileCount) {
  return ask({
    type: 'confirm',
    message: `Install ${fileCount} file(s)?`,
    default: true
  }, true, 'yes');
}

// Without a terminal nothing is written unless the run opts in, so a stray piped run can't
// install anything by accident.
function printDryRun(files) {
  console.log('');
  console.log(chalk.yellow(`No terminal: would install ${files.length} file(s):`));
  const lines = files.map(file => `  ${file.dest}  (${file.mode === 'section' ? `section: ${file.section}` : file.mode})`);
  for (const line of new Set(lines)) console.log(line);
  console.log(chalk.yellow('Nothing was written. Re-run with --yes (or DEVKIT_YES=1) to install.'));
}

// The personal package is opt-in: no mode includes it. DEVKIT_PERSONAL=1 adds it to any run.
function withPersonalOptIn(files, selectedEnvironments) {
  if (process.env.DEVKIT_PERSONAL !== '1') return files;
  const extra = getFilesForPackages(['personal'], selectedEnvironments)
    .filter(file => !files.some(f => f.dest === file.dest && f.section === file.section));
  return [...files, ...extra];
}

// --uninstall-sections: remove devkit's managed sections from the instruction files, and nothing
// else. Without a terminal it only lists them unless the run opts in, like an install. A file
// that cannot be read or has malformed markers is reported and makes the run exit non-zero.
async function runUninstallSections(assumeYes) {
  // A typo in a filter must not widen the removal to every environment.
  const filter = process.env.DEVKIT_AI_ENVS;
  if (filter !== undefined) {
    const valid = Object.keys(aiEnvironments);
    const names = filter.split(',').map(item => item.trim()).filter(Boolean);
    const unknown = names.filter(name => !valid.includes(name));
    if (unknown.length || !names.length) {
      const what = unknown.length ? `names ${unknown.join(', ')}, which devkit does not know` : 'is empty';
      console.log(chalk.red(`  ✗ DEVKIT_AI_ENVS=${JSON.stringify(filter)} ${what}. Set it to a comma-separated list of ${valid.join(', ')}, or unset it for all. Nothing was changed.`));
      process.exitCode = 2;
      return;
    }
  }
  const selectedEnvironments = await selectEnvironments();
  const inspected = instructionSections(selectedEnvironments);
  const { present, failed } = sectionsPresent(inspected);
  for (const { file, message } of failed) console.log(chalk.red(`  ✗ ${file.dest}: ${message}`));
  if (failed.length) process.exitCode = 1;
  if (present.length === 0) {
    if (!failed.length) console.log(chalk.gray('No devkit sections to remove.'));
    return;
  }
  if (process.stdin.isTTY !== true && !assumeYes) {
    console.log(chalk.yellow(`No terminal: would remove ${present.length} devkit section(s):`));
    for (const file of present) console.log(`  ${file.section}  ${file.dest}`);
    console.log(chalk.yellow('Nothing was written. Re-run with --yes (or DEVKIT_YES=1) to remove them.'));
    return;
  }
  const confirmed = assumeYes || await ask({
    type: 'confirm',
    message: `Remove ${present.length} devkit section(s)? Everything outside the markers stays as it is.`,
    default: true,
  }, true, 'yes');
  if (!confirmed) {
    console.log(chalk.yellow('\nCancelled.'));
    return;
  }
  const results = await uninstallSections(present, inspected);
  if (results.failed > 0) process.exitCode = 1;
}

// One line when an AI install carries no workflow section: it comes with the Skills package.
function noteMissingWorkflowSection(files, selectedEnvironments) {
  if (!selectedEnvironments.length || files.some(file => file.section === 'workflow')) return;
  console.log(chalk.gray('  The devkit workflow section is not part of this install: it comes with the Skills package (Full mode), beside the skills it routes to.'));
}

// Main CLI function
export async function runCLI(argv = process.argv.slice(2)) {
  printHeader();
  const assumeYes = argv.includes('--yes') || argv.includes('-y') || process.env.DEVKIT_YES === '1';

  try {
    if (argv.includes('--uninstall-sections')) {
      await runUninstallSections(assumeYes);
      return;
    }

    const aiOnly = await selectScope();
    const selectedEnvironments = await selectEnvironments();
    const mode = await selectMode();
    let filesToInstall = [];

    switch (mode) {
      case 'minimal':
        filesToInstall = getFilesForPackages(modes.minimal.packages, selectedEnvironments);
        break;

      case 'full':
        filesToInstall = getFilesForPackages(
          filterPackagesForScope(modes.full.packages, aiOnly),
          selectedEnvironments
        );
        break;

      case 'categories': {
        const selectedPackages = await selectPackages(selectedEnvironments, aiOnly);
        if (selectedPackages.length === 0) {
          console.log(chalk.yellow('\nNo packages selected. Exiting.'));
          return;
        }
        filesToInstall = getFilesForPackages(
          filterPackagesForScope(selectedPackages, aiOnly),
          selectedEnvironments
        );
        break;
      }

      case 'manual': {
        const selectedItems = await selectItems(selectedEnvironments, aiOnly);
        if (selectedItems.length === 0) {
          console.log(chalk.yellow('\nNo items selected. Exiting.'));
          return;
        }
        filesToInstall = withSetupPrerequisites(selectedItems);
        break;
      }
    }

    filesToInstall = withPersonalOptIn(filesToInstall, selectedEnvironments);
    noteMissingWorkflowSection(filesToInstall, selectedEnvironments);

    // Opus auto-compact-at-200k preference — only relevant when Claude settings.json is installed
    const claudeSettingsInstalled = filesToInstall.some(file => file.dest === '~/.claude/settings.json');
    const opus200k = claudeSettingsInstalled ? await selectOpus200k() : null;

    // Show summary
    console.log('');
    console.log(chalk.cyan(`Environments: ${selectedEnvironments.map(env => aiEnvironments[env].name).join(', ')}`));
    console.log(chalk.cyan(`Files to install: ${filesToInstall.length}`));

    if (process.stdin.isTTY !== true && !assumeYes) {
      printDryRun(filesToInstall);
      return;
    }

    // Confirm
    const confirmed = assumeYes || await confirmInstall(filesToInstall.length);
    if (!confirmed) {
      console.log(chalk.yellow('\nInstallation cancelled.'));
      return;
    }

    // Install
    const results = await installFiles(filesToInstall, { environments: selectedEnvironments });
    if (results.failed > 0) process.exitCode = 1;

    // Apply Opus auto-compact-at-200k preference after settings.json is in place (idempotent).
    // null: nobody answered, so settings.json is left exactly as it is.
    if (opus200k !== null) {
      const result = applyOpus200kPreference(opus200k);
      if (result.changed) {
        console.log(chalk.green(opus200k
          ? '  ✓ Opus set to auto-compact at ~200k (autoCompactWindow=233000)'
          : '  ✓ Opus auto-compact override removed (back to default)'));
      } else if (opus200k && result.reason !== 'already') {
        console.log(chalk.yellow(`  ! Could not set auto-compact preference (${result.reason}); add "autoCompactWindow": 233000 to ~/.claude/settings.json by hand`));
      }
    }

    // The setup skills run inside an agent, so the installer only says what to type.
    const hints = setupHints({ installedFiles: filesToInstall, isAvailable: isLinkedFromDevkit });
    if (hints.length) {
      console.log('');
      for (const line of hints) console.log(chalk.cyan(`  ${line}`));
    }

  } catch (error) {
    if (error.name === 'ExitPromptError') {
      console.log(chalk.yellow('\nInstallation cancelled.'));
    } else {
      console.error(chalk.red(`\nError: ${error.message}`));
      process.exit(1);
    }
  }
}
