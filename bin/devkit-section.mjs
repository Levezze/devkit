#!/usr/bin/env node
// devkit-section — add, update or remove the devkit workflow section in a repo's CLAUDE.md or
// AGENTS.md, with the installer's markers and rules: nothing outside the markers changes.
//
//   devkit-section print  workflow                 the block, as it would be written
//   devkit-section apply  workflow <file> [--local] [--through-symlink]
//   devkit-section remove workflow <file> [--through-symlink]
//
// --local creates a missing file with the devkit:local marker as its first line (the personal
// file rule), in the same write as the section; it is refused for an existing file, since the
// marker would sit outside the section. Arguments come first, then the command's own flags.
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

// Positionals first, then only the flags the command takes.
const FLAGS = { print: [], apply: ['--local', '--through-symlink'], remove: ['--through-symlink'] };
const args = process.argv.slice(2);
const firstFlag = args.findIndex(a => a.startsWith('-'));
const positional = firstFlag === -1 ? args : args.slice(0, firstFlag);
const flagArgs = firstFlag === -1 ? [] : args.slice(firstFlag);
const [command, id, file] = positional;
// Own keys only: an inherited name such as `constructor` is no command and no section.
if (!Object.hasOwn(FLAGS, command)) die(`unknown command "${command ?? ''}"\n${USAGE}`);
if (positional.length !== (command === 'print' ? 2 : 3)) die(`wrong number of arguments for ${command}\n${USAGE}`);
for (const flag of flagArgs) {
  if (!FLAGS[command].includes(flag)) die(`${flag} is not an option of ${command}\n${USAGE}`);
}
const flags = new Set(flagArgs);
if (!Object.hasOwn(SOURCES, id)) die(`unknown section "${id}"; a repo takes only "workflow"\n${USAGE}`);

const body = fs.readFileSync(path.join(ROOT, SOURCES[id]), 'utf8');
const url = repoUrlFor(ROOT);

if (command === 'print') {
  process.stdout.write(upsertSection('', id, body, url));
  process.exit(0);
}

const target = path.resolve(file);
// Asked only when a write is due, so a current file behind a link exits 0 without the flag.
const confirmSymlink = async () => flags.has('--through-symlink');
// A linked directory counts only below the project (the working directory) or HOME, so an alias
// above them, such as macOS /var → /private/var, is not asked about.
const roots = [process.env.HOME, process.env.PWD, process.cwd()].filter(Boolean);

// --local writes the marker and the section in one go, so a failure leaves no file behind.
let prefix = '';
if (flags.has('--local')) {
  if (fs.existsSync(target) || isLink(target)) die(`--local only creates a new file, and ${target} exists. Write the section without --local, or pick another file.`);
  prefix = `${LOCAL_MARKER_LINE}\n`;
}

let result;
if (command === 'apply') result = await applySectionToFile(target, { id, body, url, confirmSymlink, prefix, roots });
else if (command === 'remove') result = await removeSectionFromFile(target, { id, confirmSymlink, roots });
else die(`unknown command "${command}"\n${USAGE}`);

switch (result.status) {
  case 'created':
  case 'updated':
  case 'unchanged':
  case 'removed':
  case 'absent':
    console.log(`${result.status}: ${result.path}${result.empty ? ' (now empty)' : ''}`);
    process.exit(0);
  case 'skipped-symlink':
    if (!result.resolved) die(result.message);
    console.error(`devkit-section: ${target} resolves through a symlink to ${result.resolved}, which may sit inside a git repo.`);
    console.error('Ask the user; on yes, re-run with --through-symlink to change that file.');
    process.exit(3);
  case 'legacy-link':
    die(`${target} is a symlink to devkit's claude/CLAUDE.md from an older install; see devkit's README to migrate`, 4);
  default:
    die(result.manual ? `${result.message} (devkit-section print ${id} shows the block)` : result.message);
}

function isLink(p) {
  try { return fs.lstatSync(p).isSymbolicLink(); } catch { return false; }
}
