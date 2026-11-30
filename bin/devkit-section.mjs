#!/usr/bin/env node
// devkit-section — add, update or remove the devkit workflow section in a repo's CLAUDE.md or
// AGENTS.md, with the installer's markers and rules: nothing outside the markers changes.
//
//   devkit-section print  workflow                 the block, as it would be written
//   devkit-section apply  workflow <file> [--local] [--through-symlink]
//   devkit-section remove workflow <file> [--through-symlink]
//
// --local creates a missing file with the devkit:local marker as its first line (the personal
// file rule); it is refused for an existing file, since the marker would sit outside the section.
// Exit: 0 done, 2 error (nothing written), 3 the file is a symlink (re-run with
// --through-symlink once the user agrees), 4 an old devkit symlink to claude/CLAUDE.md.

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  applySectionToFile, removeSectionFromFile, upsertSection, repoUrlFor,
} from '../src/managed-section.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SOURCES = { workflow: 'claude/devkit-workflow.md' };
const LOCAL_MARKER_LINE = '<!-- devkit:local — never commit -->';
const USAGE = 'usage: devkit-section print workflow | apply workflow <file> [--local] [--through-symlink] | remove workflow <file> [--through-symlink]';

function die(message, code = 2) {
  console.error(`devkit-section: ${message}`);
  process.exit(code);
}

const args = process.argv.slice(2);
const flags = new Set(args.filter(a => a.startsWith('--')));
const [command, id, file] = args.filter(a => !a.startsWith('--'));
for (const flag of flags) if (!['--local', '--through-symlink'].includes(flag)) die(`unknown option ${flag}\n${USAGE}`);
if (!SOURCES[id]) die(`unknown section "${id ?? ''}"; a repo takes only "workflow"\n${USAGE}`);

const body = fs.readFileSync(path.join(ROOT, SOURCES[id]), 'utf8');
const url = repoUrlFor(ROOT);

if (command === 'print') {
  process.stdout.write(upsertSection('', id, body, url));
  process.exit(0);
}
if (!['apply', 'remove'].includes(command) || !file) die(USAGE);

const target = path.resolve(file);
let symlinkTarget = null;
const confirmSymlink = async (_link, real) => {
  symlinkTarget = real;
  return flags.has('--through-symlink');
};

if (command === 'apply' && flags.has('--local')) {
  if (fs.existsSync(target) || isLink(target)) die(`--local only creates a new file, and ${target} exists. Write the section without --local, or pick another file.`);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, `${LOCAL_MARKER_LINE}\n`, { flag: 'wx' });
}

const result = command === 'apply'
  ? await applySectionToFile(target, { id, body, url, confirmSymlink })
  : await removeSectionFromFile(target, { id, confirmSymlink });

switch (result.status) {
  case 'created':
  case 'updated':
  case 'unchanged':
  case 'removed':
  case 'absent':
    console.log(`${result.status}: ${result.path}${result.empty ? ' (now empty)' : ''}`);
    process.exit(0);
  case 'skipped-symlink':
    if (!symlinkTarget) die(`${target} is a symlink to a missing file`);
    console.error(`devkit-section: ${target} is a symlink to ${symlinkTarget}, which may sit inside a git repo.`);
    console.error('Ask the user; on yes, re-run with --through-symlink to change that file.');
    process.exit(3);
  case 'legacy-link':
    die(`${target} is a symlink to devkit's claude/CLAUDE.md from an older install; see devkit's README to migrate`, 4);
  default:
    die(result.message);
}

function isLink(p) {
  try { return fs.lstatSync(p).isSymbolicLink(); } catch { return false; }
}
