import fs from 'fs';
import path from 'path';

// Putting a link or a file where something may already be, for the installer and skill-sync alike.
// What is there is never deleted first: a write that fails (no permission, a full disk) leaves it
// as it was. The instruction files, which the user writes in too, have their own writer in
// managed-section.js: it keeps a file's owner too, and refuses one with an ACL or a second hard link.
//
// Each of these works in a freshly allocated private directory (mkdtemp, a hidden sibling, so the
// rename stays on one volume), and only the directory the call created is ever removed. A
// predictable temporary or backup name could be someone else's entry.

// Identity checks read dev and ino as BigInt: a Number cannot hold every 64-bit inode exactly,
// so two distinct entries could otherwise compare equal.
export function lstatOrNull(filePath) {
  try {
    return fs.lstatSync(filePath, { bigint: true });
  } catch {
    return null;
  }
}

export function statOrNull(filePath) {
  try {
    return fs.statSync(filePath, { bigint: true });
  } catch {
    return null;
  }
}

// Whether two (BigInt) stats describe the same filesystem entry.
export function sameIdentity(statA, statB) {
  return statA !== null && statB !== null && statA.dev === statB.dev && statA.ino === statB.ino;
}

// Whether anything is at the path, a dangling link included (lstat does not follow links).
export function exists(filePath) {
  return lstatOrNull(filePath) !== null;
}

// Whether destPath is already a symlink to expectedTarget. A relative link is read from its folder.
export function isCorrectSymlink(destPath, expectedTarget) {
  try {
    const stat = fs.lstatSync(destPath);
    if (!stat.isSymbolicLink()) return false;
    const actual = fs.readlinkSync(destPath);
    return path.resolve(path.dirname(destPath), actual) === path.resolve(expectedTarget);
  } catch {
    return false;
  }
}

function stagingDirFor(destPath) {
  return fs.mkdtempSync(path.join(path.dirname(destPath), '.devkit-relink-'));
}

// Builds the new entry in a staging directory, then renames it to destPath, over a file or link that
// is there, so there is no moment without one or with half of one. A rename can't replace a
// directory that holds something: that throws.
export function replaceAtomically(destPath, build) {
  const stagingDir = stagingDirFor(destPath);
  try {
    const staged = path.join(stagingDir, 'new');
    build(staged);
    fs.renameSync(staged, destPath);
  } finally {
    fs.rmSync(stagingDir, { recursive: true, force: true });
  }
}

export function replaceSymlinkAtomically(target, destPath) {
  replaceAtomically(destPath, staged => fs.symlinkSync(target, staged));
}

// The file has `mode` (less the umask) from the moment it exists, so a private one is never open.
// Others get no access that the file it replaces did not give them.
export function replaceFileAtomically(destPath, content, mode = 0o666) {
  const old = statOrNull(destPath);
  const allowed = old === null ? mode : mode & (Number(old.mode) | 0o700);
  replaceAtomically(destPath, staged => fs.writeFileSync(staged, content, { encoding: 'utf-8', mode: allowed }));
}

// Puts a symlink where a directory is: the directory is moved aside, and moved back when the link
// can't be made. When it can't be moved back, it stays where it is and the error says where.
// Returns null, or the path of the old directory when the link is in place and only deleting the
// old one failed.
export function replaceDirectoryWithSymlink(target, destPath) {
  const stagingDir = stagingDirFor(destPath);
  const backupPath = path.join(stagingDir, 'backup');
  try {
    fs.renameSync(destPath, backupPath);
    fs.symlinkSync(target, destPath);
  } catch (error) {
    if (!exists(destPath) && exists(backupPath)) {
      try {
        fs.renameSync(backupPath, destPath);
      } catch {
        // reported below
      }
    }
    if (exists(backupPath)) {
      throw new Error(`${error.message}; what was there is in ${backupPath}`, { cause: error });
    }
    try {
      fs.rmSync(stagingDir, { recursive: true, force: true });
    } catch {
      // harmless leftover: a hidden, empty directory
    }
    throw error;
  }
  try {
    fs.rmSync(stagingDir, { recursive: true, force: true });
    return null;
  } catch {
    return backupPath;
  }
}
