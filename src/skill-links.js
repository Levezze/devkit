// What the sync passes ask about one skill's entry in a skills folder.
import fs from 'fs';
import path from 'path';
import { lstatOrNull, sameIdentity, statOrNull } from './replace.js';

export function isUserSkillName(name) {
  return !name.startsWith('.');
}

// Whether `a` and `b` name the same entry in `dir`: the same string, or (on a case- or
// normalization-insensitive volume) two spellings the filesystem resolves to one dev+ino.
// Unlike namesAlias there is no case-fold fallback, so on a case-sensitive volume `foo` and
// `FOO` stay distinct.
export function sameDirEntry(dir, a, b) {
  if (a === b) return true;
  return sameIdentity(lstatOrNull(path.join(dir, a)), lstatOrNull(path.join(dir, b)));
}

export function readSymlinkTarget(destPath) {
  try {
    const stat = fs.lstatSync(destPath);
    if (!stat.isSymbolicLink()) return null;
    return fs.readlinkSync(destPath);
  } catch {
    return null;
  }
}

// Devkit's own link whose skill is gone, as devkit writes one: an absolute path to the same name in
// `skillsPath` (this checkout's skills folder, or ~/.claude/skills for an extra Claude folder), where
// nothing is any more. Any other link is somebody else's: into another checkout, onto a missing volume,
// by way of a `..`, which the disk can resolve to somewhere else, or one that lies in `skillsPath` itself.
export function leadsToRemovedSkill(linkPath, skillsPath) {
  const target = readSymlinkTarget(linkPath);
  if (target === null || !path.isAbsolute(target) || path.normalize(target) !== target) return false;
  if (!sameDirEntry(path.dirname(linkPath), path.basename(target), path.basename(linkPath))) return false;
  const skillsDir = statOrNull(skillsPath);
  if (!sameIdentity(statOrNull(path.dirname(target)), skillsDir) || sameIdentity(statOrNull(path.dirname(linkPath)), skillsDir)) return false;
  try {
    fs.lstatSync(target);
    return false;
  } catch (error) {
    return error.code === 'ENOENT'; // not a folder that can't be read just now
  }
}
