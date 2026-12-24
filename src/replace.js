import fs from 'fs';
import path from 'path';

// Putting a link or a file where something may already be, for the installer and skill-sync alike.
// What is there is never deleted first: a write that fails (no permission, a full disk) leaves it
// as it was.
//
// Each of these works in a freshly allocated private directory (mkdtemp, a hidden sibling, so the
// rename stays on one volume), and only the directory the call created is ever removed. A
// predictable temporary or backup name could be someone else's entry.

// Whether anything is at the path, a dangling link included (lstat does not follow links).
export function exists(filePath) {
  try {
    fs.lstatSync(filePath);
    return true;
  } catch {
    return false;
  }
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

// Builds the new entry in a staging directory, then renames it over the file or link at destPath,
// so there is no moment without one. A rename can't replace a directory: that throws.
function replaceAtomically(destPath, build) {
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
export function replaceFileAtomically(destPath, content, mode = 0o666) {
  replaceAtomically(destPath, staged => fs.writeFileSync(staged, content, { encoding: 'utf-8', mode }));
}

// Puts a symlink where a directory is: the directory is moved aside, and moved back when the link
// can't be made. When it can't be moved back, it stays where it is and the error says where.
export function replaceDirectoryWithSymlink(target, destPath) {
  const stagingDir = stagingDirFor(destPath);
  const backupPath = path.join(stagingDir, 'backup');
  try {
    fs.renameSync(destPath, backupPath);
    fs.symlinkSync(target, destPath);
    fs.rmSync(stagingDir, { recursive: true, force: true });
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
}
