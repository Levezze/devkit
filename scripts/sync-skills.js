#!/usr/bin/env node
import { syncAllSkills, ROOT_DIR, parseEnvironmentList, readClaudeDirsList, readIgnoreList, readReplicateList } from '../src/skill-sync.js';

const apply = process.argv.includes('--apply');
const envsArg = process.argv.find(arg => arg.startsWith('--envs='));
const forceImportArg = process.argv.find(arg => arg.startsWith('--force-import='));
const envsFromArg = envsArg?.slice('--envs='.length);
let environments;
try {
  environments = envsFromArg
    ? parseEnvironmentList(envsFromArg, '--envs')
    : parseEnvironmentList(process.env.DEVKIT_AI_ENVS ?? '', 'DEVKIT_AI_ENVS');
} catch (error) {
  console.error(error.message);
  process.exit(2);
}
const forceImports = (forceImportArg?.slice('--force-import='.length) || '')
  .split(',')
  .map(skill => skill.trim())
  .filter(Boolean);
// An existing-but-unreadable replicate list is fatal and checked before anything runs: that list
// is what stops --force-import from taking over an externally-owned skill, so syncing without it
// could change ownership the user configured against. A genuinely absent list is fine ([]).
let replicateSkills;
try {
  replicateSkills = readReplicateList(ROOT_DIR);
} catch (error) {
  console.error(`Replicate list error: ${error.message}`);
  console.error('Nothing was changed. Fix or remove sync-skills.replicate and rerun.');
  process.exit(2);
}
let claudeDirs;
try {
  claudeDirs = readClaudeDirsList(ROOT_DIR);
} catch (error) {
  console.error(`Extra Claude folders error: ${error.message}`);
  console.error('Nothing was changed. Fix or remove sync-skills.claude-dirs and rerun.');
  process.exit(2);
}

const result = syncAllSkills({
  rootDir: ROOT_DIR,
  apply,
  environments: environments.length > 0 ? environments : undefined,
  forceImports,
  ignoredSkills: readIgnoreList(ROOT_DIR),
  replicateSkills,
  claudeDirs,
});

const importCount = result.imports.imported.length;
const metadataCount = result.metadata.updated.length;
const replicateCount = result.replicate.fixed.length;
const linkCount = result.links.fixed.length;
const gapCount = result.links.bigGaps.length + result.replicate.bigGaps.length + result.replicate.errors.length
  + result.metadata.errors.length + result.imports.errors.length
  + result.claudeDirs.bigGaps.length + result.claudeDirs.errors.length;

if (importCount > 0) {
  const verb = apply ? 'Imported' : 'Would import';
  console.log(`${verb} ${importCount} external skill(s):`);
  for (const item of result.imports.imported) {
    console.log(`- ${item.environment}/${item.skill} -> devkit/skills/${item.skill}`);
  }
}

if (result.imports.current.length > 0) {
  for (const item of result.imports.current) {
    console.log(`Import skipped for ${item.skill}: ${item.reason}.`);
  }
}

if (metadataCount > 0) {
  const verb = apply ? 'Updated' : 'Would update';
  console.log(`${verb} Codex metadata for ${metadataCount} skill(s): ${result.metadata.updated.join(', ')}`);
} else {
  console.log('Codex metadata is current.');
}

if (replicateCount > 0) {
  const verb = apply ? 'Replicated' : 'Would replicate';
  console.log(`${verb} ${replicateCount} externally-owned skill link(s):`);
  for (const item of result.replicate.fixed) {
    console.log(`- ${item.environment}/${item.skill}: ${item.reason}`);
  }
}

if (linkCount > 0) {
  const verb = apply ? 'Fixed' : 'Would fix';
  console.log(`${verb} ${linkCount} small skill link issue(s):`);
  for (const item of result.links.fixed) {
    console.log(`- ${item.environment}/${item.skill}: ${item.reason}`);
  }
} else {
  console.log('Skill symlinks are current.');
}

if (result.claudeDirs.fixed.length > 0) {
  const verb = apply ? 'Fixed' : 'Would fix';
  console.log(`${verb} ${result.claudeDirs.fixed.length} skill link(s) in extra Claude folders:`);
  for (const item of result.claudeDirs.fixed) {
    console.log(`- ${item.environment}/${item.skill}: ${item.reason}`);
  }
}

if (result.imports.errors.length > 0) {
  console.log('');
  console.log('Import errors:');
  for (const item of result.imports.errors) {
    console.log(`- ${item.skill}: ${item.message}`);
  }
}

if (result.replicate.errors.length > 0) {
  console.log('');
  console.log('Replicate list errors (sync-skills.replicate):');
  for (const item of result.replicate.errors) {
    console.log(`- ${JSON.stringify(item.skill)}: ${item.message}`);
  }
}

if (result.claudeDirs.errors.length > 0) {
  console.log('');
  console.log('Extra Claude folder errors (sync-skills.claude-dirs):');
  for (const item of result.claudeDirs.errors) {
    console.log(`- ${JSON.stringify(item.entry)}: ${item.message}`);
  }
}

if (result.metadata.errors.length > 0) {
  console.log('');
  console.log('Metadata errors:');
  for (const item of result.metadata.errors) {
    console.log(`- ${item.skill}: ${item.message}`);
  }
}

const allBigGaps = [...result.replicate.bigGaps, ...result.links.bigGaps, ...result.claudeDirs.bigGaps];
if (allBigGaps.length > 0) {
  console.log('');
  console.log('Needs user decision:');
  for (const item of allBigGaps) {
    const scope = item.environment ? `${item.environment}/` : '';
    console.log(`- ${scope}${item.skill}: ${item.reason}`);
  }
}

process.exit(gapCount > 0 ? 2 : 0);
