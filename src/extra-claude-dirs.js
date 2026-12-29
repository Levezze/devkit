// The /sync-skills pass for the config folders of other Claude Code accounts (sync-skills.claude-dirs).
import fs from 'fs';
import path from 'path';
import { exists, isCorrectSymlink, lstatOrNull, replaceSymlinkAtomically, sameIdentity, statOrNull } from './replace.js';
import { isUserSkillName, leadsToRemovedSkill, readSymlinkTarget } from './skill-links.js';

// Holds the skills of the claude.ai account signed in under ~/.claude. Claude Code fills it at sign-in,
// so another account must not get it.
const ACCOUNT_SKILLS = 'synced';

// Links every skill in ~/.claude/skills, whoever installed it, into the skills folder of each extra
// Claude config folder in `claudeDirs` (`~/…` or an absolute path). Nothing else in such a folder is
// read or written: the rest is another account's sign-in and settings.
//
// Narrower than the other passes, since that account can have skills of its own: a real folder, or a
// link to anywhere but our skills, always stays. It is reported only when it has the name of a skill
// this pass would link. A link is replaced or removed only when it is dead and led to one of ours.
//
// `sourceDir` is ~/.claude/skills and `repoDir` this checkout's skills folder. `plannedLinks` are the
// links to this checkout's skills that this run makes, in ~/.claude/skills and in the other tools' folders,
// so that a dry run, which has not made them, plans the same as the real one. A `<folder as listed>/<name>`
// in `ignoredSkills` leaves that name alone there: not linked, not removed, not reported.
export function syncExtraClaudeDirs({
  repoDir,
  sourceDir,
  homeDir,
  apply = false,
  claudeDirs = [],
  plannedLinks = [],
  ignoredSkills = [],
}) {
  const result = { fixed: [], current: [], bigGaps: [], errors: [] };
  if (claudeDirs.length === 0) return result;

  const plannedSkills = plannedLinks.filter(link => path.dirname(link) === sourceDir).map(link => path.basename(link));
  // In a dry run ~/.claude/skills may still have to be made. Until then there is no folder to compare a
  // link with, so its path decides.
  const toBeMade = !apply && !exists(sourceDir) && plannedSkills.length > 0;
  const isSkill = name => isUserSkillName(name) && statOrNull(path.join(sourceDir, name, 'SKILL.md'))?.isFile() === true;
  const skills = [...new Set([
    ...(exists(sourceDir) ? fs.readdirSync(sourceDir).filter(isSkill) : []),
    ...plannedSkills,
  ])].filter(name => name !== ACCOUNT_SKILLS).sort();
  const ignored = new Set(ignoredSkills);
  const seen = [];

  for (const entry of claudeDirs) {
    const configDir = entry.startsWith('~/') ? path.join(homeDir, entry.slice(2)) : entry;
    if (!path.isAbsolute(configDir)) {
      result.errors.push({ entry, message: 'not a full path: write it as ~/<folder> or /<folder>' });
      continue;
    }
    if (path.basename(path.resolve(configDir)) === 'skills') {
      result.errors.push({ entry, message: 'this is a skills folder; list the config folder it is in' });
      continue;
    }
    const skillsDir = path.join(configDir, 'skills');
    // ~/.claude itself, or a folder that shares its skills: asked again below, by identity.
    if (toBeMade && path.resolve(configDir, readSymlinkTarget(skillsDir) ?? 'skills') === sourceDir) continue;
    const config = statOrNull(configDir);
    if (config === null || !config.isDirectory()) {
      result.errors.push({ entry, message: `no folder at ${configDir}; sign in with that account once, or correct the entry` });
      continue;
    }
    if (seen.some(stat => sameIdentity(stat, config))) continue;
    seen.push(config);

    // ~/.claude itself, which may have no skills folder yet, or a folder that shares its skills.
    if (sameIdentity(config, statOrNull(path.dirname(sourceDir))) || sameIdentity(statOrNull(skillsDir), statOrNull(sourceDir))) continue;
    // Links made through one could land in the checkout, or in another tool's folder.
    if (exists(skillsDir) && !lstatOrNull(skillsDir).isDirectory()) {
      result.errors.push({ entry, message: `${skillsDir} is not a folder of its own; nothing was linked there` });
      continue;
    }
    if (sameIdentity(statOrNull(skillsDir), statOrNull(repoDir))) {
      result.errors.push({ entry, message: 'this is the devkit checkout, not a Claude config folder; nothing was linked there' });
      continue;
    }
    let installed = [];
    try {
      // In a folder that can't be entered, everything looks as if it were not there.
      fs.accessSync(configDir, fs.constants.X_OK);
      if (exists(skillsDir)) {
        fs.accessSync(skillsDir, fs.constants.X_OK);
        installed = fs.readdirSync(skillsDir).filter(isUserSkillName).sort();
      }
    } catch (error) {
      result.errors.push({ entry, message: `cannot read ${skillsDir}: ${error.message}` });
      continue;
    }

    const folder = entry.replace(/(?<=.)\/+$/, '');
    // Not a bare name: that marks a skill in ~/.claude/skills as another tool's, and those belong here.
    const isIgnored = name => ignored.has(`${folder}/${name}`);
    const report = (list, skill, reason) => result[list].push({ environment: folder, skill, reason });
    const change = (skill, reason, run) => {
      try {
        if (apply) run();
        report('fixed', skill, reason);
      } catch (error) {
        report('bigGaps', skill, `failed: ${reason}: ${error.message}`);
      }
    };
    // Dead, and it led to one of our skills. In a dry run the link in ~/.claude/skills that this run
    // removes is still there, so it is looked through.
    const isDeadLinkOfOurs = (link) => {
      const source = path.join(sourceDir, path.basename(link));
      return (toBeMade && readSymlinkTarget(link) === source)
        || leadsToRemovedSkill(link, sourceDir) || leadsToRemovedSkill(link, repoDir)
        || (isCorrectSymlink(link, source) && leadsToRemovedSkill(source, repoDir));
    };

    for (const skill of skills) {
      if (isIgnored(skill)) continue;
      const source = path.join(sourceDir, skill);
      const dest = path.join(skillsDir, skill);
      const found = statOrNull(dest);
      const target = path.resolve(skillsDir, readSymlinkTarget(dest) ?? '');
      // It leads to an entry that this run turns into a link to our skill. What a dry run still finds
      // behind such an entry says nothing, so the one in ~/.claude/skills is not looked through either.
      const leadsToPlanned = plannedLinks.some(link => path.basename(link) === skill
        && sameIdentity(lstatOrNull(target), lstatOrNull(link)));
      if (isCorrectSymlink(dest, source) || (toBeMade && target === source) || leadsToPlanned
        || sameIdentity(found, statOrNull(path.join(repoDir, skill)))
        || (!plannedSkills.includes(skill) && sameIdentity(found, statOrNull(source)))) {
        result.current.push({ environment: folder, skill });
      } else if (!exists(dest)) {
        change(skill, 'linked missing skill', () => {
          fs.mkdirSync(skillsDir, { recursive: true });
          fs.symlinkSync(source, dest);
        });
      } else if (isDeadLinkOfOurs(dest)) {
        change(skill, 'relinked stale symlink', () => replaceSymlinkAtomically(source, dest));
      } else {
        report('bigGaps', skill, `${dest} is a ${readSymlinkTarget(dest) === null ? 'folder or file' : 'link'} devkit did not put there; it stays`);
      }
    }

    for (const skill of installed) {
      const link = path.join(skillsDir, skill);
      if (skills.includes(skill) || isIgnored(skill) || !isDeadLinkOfOurs(link)) continue;
      change(skill, 'removed the link to a skill that is gone', () => fs.unlinkSync(link));
    }
  }

  return result;
}
