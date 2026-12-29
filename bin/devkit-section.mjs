#!/usr/bin/env node
// devkit-section — add, update or remove the devkit workflow section in a repo's CLAUDE.md or
// AGENTS.md, with the installer's markers and rules: nothing outside the markers changes.
//
//   devkit-section print  workflow                 the block, as it would be written
//   devkit-section apply  workflow <file> [--local] [--through-symlink[=<resolved path>]]
//   devkit-section remove workflow <file> [--through-symlink[=<resolved path>]]
//
// --local creates a missing file with the devkit:local marker as its first line (the personal
// file rule), in the same write as the section; it is refused for an existing file, since the
// marker would sit outside the section, after the approval below is checked: a file that no longer
// resolves to the approved path exits 3. Arguments come first, then the command's own flags.
// --through-symlink=<resolved path> writes through a symlink only while it still resolves to
// that path, the one exit 3 named and the user approved; bare --through-symlink accepts any.
// Exit: 0 done, 2 error (nothing written), 3 the file is a symlink (re-run with the
// --through-symlink=<resolved path> it prints once the user agrees), or it no longer resolves to
// the approved path, 4 an old devkit symlink to claude/CLAUDE.md, 5 left for the user to edit by
// hand (nothing written): devkit cannot be sure of the section (malformed or doubtful markers, a
// file ending inside a code fence or HTML block) or will not replace the file (an ACL, a second
// hard link). stderr says why and what to do; for apply, stdout carries the block to paste.

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  applySectionToFile, removeSectionFromFile, upsertSection, repoUrlFor, approvalMoved, homeDir,
} from '../src/managed-section.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SOURCES = { workflow: 'claude/devkit-workflow.md' };
const LOCAL_MARKER_LINE = '<!-- devkit:local — never commit -->';
const USAGE = 'usage: devkit-section print workflow | apply workflow <file> [--local] [--through-symlink[=<resolved path>]] | remove workflow <file> [--through-symlink[=<resolved path>]]';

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
// --through-symlink also takes a value: the resolved path the user approved.
let approved = null;
for (const flag of flagArgs) {
  const value = /^--through-symlink=(.+)$/s.exec(flag);
  if (value && FLAGS[command].includes('--through-symlink')) {
    approved = path.resolve(value[1]);
    continue;
  }
  if (!FLAGS[command].includes(flag)) die(`${flag} is not an option of ${command}\n${USAGE}`);
}
const flags = new Set(flagArgs.filter(f => !f.startsWith('--through-symlink=')));
if (!Object.hasOwn(SOURCES, id)) die(`unknown section "${id}"; a repo takes only "workflow"\n${USAGE}`);

const body = fs.readFileSync(path.join(ROOT, SOURCES[id]), 'utf8');
const url = repoUrlFor(ROOT);

// The block devkit writes, or a clean exit 2 when devkit's own source for it is broken.
function blockText() {
  try {
    return upsertSection('', id, body, url);
  } catch (error) {
    return die(error.message);
  }
}

if (command === 'print') {
  process.stdout.write(blockText());
  process.exit(0);
}

const target = path.resolve(file);
// Asked only when a write is due, so a current file behind a link exits 0 without the flag. An
// approval names the file it was given for: the library refuses any write that would land
// elsewhere, link or not, so a link moved, removed or replaced since then is asked about again.
const confirmSymlink = async () => approved !== null || flags.has('--through-symlink');
const approvedPath = approved ?? undefined;
// A linked directory counts only below the project (the working directory) or HOME, so an alias
// above them, such as macOS /var → /private/var, is not asked about.
const roots = [homeDir(), process.env.PWD, process.cwd()].filter(Boolean);

// --local writes the marker and the section in one go, so a failure leaves no file behind. An
// approval is checked first: a file that now resolves elsewhere is a new question for the user,
// not an existing file to refuse.
let prefix = '';
let result = flags.has('--local') ? approvalMoved(target, { roots, approvedPath }) : null;
if (flags.has('--local') && !result) {
  if (fs.existsSync(target) || isLink(target)) die(`--local only creates a new file, and ${target} exists. Write the section without --local, or pick another file.`);
  prefix = `${LOCAL_MARKER_LINE}\n`;
}

if (!result && command === 'apply') result = await applySectionToFile(target, { id, body, url, confirmSymlink, prefix, roots, approvedPath });
else if (!result && command === 'remove') result = await removeSectionFromFile(target, { id, confirmSymlink, roots, approvedPath });
else if (!result) die(`unknown command "${command}"\n${USAGE}`);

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
    if (result.retargeted) {
      const now = result.resolved === target ? `is no longer a link to ${approved ?? 'the file the user approved'}` : `now resolves to ${result.resolved}, not ${approved ?? 'the file the user approved'}`;
      console.error(`devkit-section: ${target} ${now}. Nothing was written.`);
      console.error('It changed since the user approved it: ask the user again about the file it writes to now.');
      if (result.resolved === target) {
        console.error('On yes, re-run without --through-symlink.');
        process.exit(3);
      }
    } else {
      console.error(`devkit-section: ${target} resolves through a symlink to ${result.resolved}, which may sit inside a git repo.`);
      console.error('Ask the user; on yes, re-run with this flag to change that file, and only that file:');
    }
    console.error(`--through-symlink=${result.resolved}`);
    process.exit(3);
  case 'legacy-link':
    die(`${target} is a symlink to devkit's claude/CLAUDE.md from an older install; see devkit's README to migrate`, 4);
  default:
    if (!result.manual) die(result.message);
    // When another section's markers are the trouble, this block is not what the file needs.
    if (command === 'apply' && (result.id ?? id) === id) {
      process.stdout.write(blockText());
      die(`${result.message} (the block is on stdout; devkit-section print ${id} shows it again)`, 5);
    }
    die(result.message, 5);
}

function isLink(p) {
  try { return fs.lstatSync(p).isSymbolicLink(); } catch { return false; }
}
