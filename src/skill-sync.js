import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { exists, isCorrectSymlink, isInPlace, lstatOrNull, replaceAtomically, replaceDirectoryWithSymlink, replaceFileAtomically, replaceSymlinkAtomically, sameIdentity, statOrNull } from './replace.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const ROOT_DIR = path.resolve(__dirname, '..');

// Each tool's skills folder, under the home folder. The one list of them: the installer builds its
// skill destinations from it too (src/packages.js).
export const ENVIRONMENTS = {
  claude: ['.claude', 'skills'],
  codex: ['.codex', 'skills'],
  cursor: ['.cursor', 'skills'],
  antigravity: ['.gemini', 'config', 'skills'],
};

const YAML_HEADER = 'interface:\n';
const MODEL_TIERS = new Set(['highest']);
const MODEL_TIER_INSTRUCTIONS = {
  highest: 'Use the highest available model and reasoning tier for this skill.',
};

const IGNORE_FILE = 'sync-skills.ignore';

function isUserSkillName(name) {
  return !name.startsWith('.');
}

const REPLICATE_FILE = 'sync-skills.replicate';

// A replicate entry is joined onto ~/.claude/skills and every target skills dir, so it must be
// exactly one path component: non-empty, no separator of either platform (`/` or `\`), no NUL,
// and no leading dot (which also excludes `.` and `..`). Anything else could address a path
// outside the skills directories.
export function isBareSkillName(name) {
  return typeof name === 'string'
    && name.length > 0
    && !name.startsWith('.')
    && !/[/\\\0]/.test(name);
}

// Ownership checks compare names case-folded (and Unicode-normalized). The default macOS volume
// is case- and normalization-insensitive, so `foo` and `FOO` address the SAME directory there;
// an exact-string comparison would let `--force-import=claude/FOO` take over the owner's `foo`.
// Folding on every filesystem is deliberately conservative: on a case-sensitive volume two
// skills differing only by case are reported as a conflict instead of being linked.
function foldSkillName(name) {
  return String(name).normalize('NFC').toLowerCase();
}

// Whether two skill names denote the same skill. Folding alone cannot model a case-insensitive
// volume: APFS also equates e.g. `straße` and `STRASSE`, which no lower-casing does. So where
// both names exist in one of `dirs`, ask the filesystem: the same dev+ino means the same
// directory entry. Folding remains the fallback for names with no entry on disk yet.
function namesAlias(a, b, dirs) {
  if (foldSkillName(a) === foldSkillName(b)) return true;
  return dirs.some(dir => sameDirEntry(dir, a, b));
}

// Whether `a` and `b` name the same entry in `dir`: the same string, or (on a case- or
// normalization-insensitive volume) two spellings the filesystem resolves to one dev+ino.
// Unlike namesAlias there is no case-fold fallback, so on a case-sensitive volume `foo` and
// `FOO` stay distinct.
function sameDirEntry(dir, a, b) {
  if (a === b) return true;
  return sameIdentity(lstatOrNull(path.join(dir, a)), lstatOrNull(path.join(dir, b)));
}

// Every directory a skill name is resolved in: devkit/skills plus each environment's skills dir.
function skillNameDirs(rootDir, homeDir) {
  return [
    path.join(rootDir, 'skills'),
    ...Object.values(ENVIRONMENTS).map(parts => path.join(homeDir, ...parts)),
  ];
}

// Read an optional, per-user list file (one entry per line; blank lines and `#` comments,
// whole-line or trailing, are stripped). These files are gitignored — contents are
// user-specific and must never reach the public repo; only the matching `.example` is
// committed. A missing file always yields an empty list. By default an unreadable file does
// too: this runs eagerly while building the CLI options, so a throw would abort the whole sync
// run. With `strict`, a file that EXISTS but cannot be read (a directory, a dangling symlink,
// no permission) throws instead — for lists whose absence would remove a safety check.
// (exists() uses lstatSync, so a dangling symlink or a directory at the path passes it.)
function readOptionalListFile(rootDir, fileName, { strict = false } = {}) {
  const listPath = path.join(rootDir, fileName);
  if (!exists(listPath)) return [];
  let raw;
  try {
    raw = fs.readFileSync(listPath, 'utf-8');
  } catch (error) {
    if (strict) throw new Error(`cannot read ${listPath}: ${error.message}`);
    return [];
  }
  return raw
    .split('\n')
    .map(line => line.replace(/\s+#.*$/, '').trim()) // strip trailing inline comments
    .filter(line => line.length > 0 && !line.startsWith('#'));
}

// Personal, per-user list of installed skills sync should NOT flag as "not present in
// devkit/skills" (e.g. a separately-installed skill you don't want devkit to manage). Each
// surviving entry is matched as an exact string in syncInstalledSkillLinks — a bare skill
// name (ignored in every env) or `env/name` (ignored only in that env). Entries are NOT
// validated: a malformed line that matches nothing is simply inert, so a typo never crashes
// sync. Only sync-skills.ignore.example is committed.
export function readIgnoreList(rootDir = ROOT_DIR) {
  return readOptionalListFile(rootDir, IGNORE_FILE);
}

// Personal, per-user list of skills OWNED by another tool (installed into the Claude Code
// user scope by, e.g., the `cbc` binary) which devkit should REPLICATE out to the other AI
// environments without importing or owning them. Each entry is a bare skill name; the owner
// copy is `~/.claude/skills/<name>`. See syncReplicatedSkills. Only
// sync-skills.replicate.example is committed; an empty/absent list is a complete no-op, so a
// devkit install that never lists anything has zero dependency on the owning tool.
//
// Unlike the ignore list, this one THROWS when the file exists but cannot be read. It is what
// stops --force-import from taking over an owner directory, so silently treating a broken list
// as empty would drop that protection; the CLI reports the error and changes nothing.
export function readReplicateList(rootDir = ROOT_DIR) {
  return readOptionalListFile(rootDir, REPLICATE_FILE, { strict: true });
}

const CLAUDE_DIRS_FILE = 'sync-skills.claude-dirs';

// Personal, per-user list of extra Claude config folders (a second account's CLAUDE_CONFIG_DIR), one
// per line, such as `~/.claude_work`. See syncExtraClaudeDirs. Only sync-skills.claude-dirs.example
// is committed: a folder's name can say whose account it is. Throws when the file exists but cannot
// be read, so a broken list never passes for "all links are current".
export function readClaudeDirsList(rootDir = ROOT_DIR) {
  return readOptionalListFile(rootDir, CLAUDE_DIRS_FILE, { strict: true });
}

export class UnknownEnvironmentError extends Error {}

// The names in a comma-separated list of environments; `source` is where it came from, for the
// message. A name devkit does not know throws instead of being dropped: a typo must not widen a
// run to every environment, or turn it into one that does nothing and reports that all is well.
// An empty list is returned as such, and the caller decides what it means.
export function parseEnvironmentList(value, source = 'environments') {
  const names = String(value).split(',').map(name => name.trim()).filter(Boolean);
  const unknown = names.filter(name => !Object.hasOwn(ENVIRONMENTS, name));
  if (unknown.length > 0) {
    throw new UnknownEnvironmentError(`${source}=${JSON.stringify(value)} names ${unknown.join(', ')}, which devkit does not know. Set it to a comma-separated list of ${Object.keys(ENVIRONMENTS).join(', ')}, or leave it out for all. Nothing was changed.`);
  }
  return names;
}

function selectedEnvironmentEntries(environments = Object.keys(ENVIRONMENTS)) {
  return parseEnvironmentList(environments).map(environment => [environment, ENVIRONMENTS[environment]]);
}

function readSymlinkTarget(destPath) {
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
function leadsToRemovedSkill(linkPath, skillsPath) {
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

function validateSkillSelector(selector) {
  const parts = String(selector).split('/').map(part => part.trim()).filter(Boolean);
  if (parts.length < 1 || parts.length > 2) {
    throw new Error(`invalid skill selector: ${selector}`);
  }

  const skillName = parts.at(-1);
  if (!isUserSkillName(skillName) || skillName.includes('/') || skillName.includes(path.sep)) {
    throw new Error(`invalid skill name: ${skillName}`);
  }

  if (parts.length === 2 && !Object.hasOwn(ENVIRONMENTS, parts[0])) {
    throw new Error(`unknown skill environment: ${parts[0]}`);
  }

  return {
    environment: parts.length === 2 ? parts[0] : null,
    skillName,
  };
}

function yamlString(value) {
  return JSON.stringify(value);
}

function titleCaseSkillName(name) {
  const acronyms = new Map([
    ['api', 'API'],
    ['ddd', 'DDD'],
    ['e2e', 'E2E'],
    ['mcp', 'MCP'],
    ['pr', 'PR'],
    ['prd', 'PRD'],
    ['tdd', 'TDD'],
    ['ui', 'UI'],
  ]);

  // A grouped skill is named `<group>:<name>`, e.g. `review:code-quality`.
  return name
    .split(/[-:]/)
    .map(part => acronyms.get(part) ?? part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function normalizeWhitespace(value) {
  return value.replace(/\s+/g, ' ').trim();
}

// A description can open with a one-word imperative ("Stop. That last message
// did not land: re-pitch it."). Taking the first sentence there yields "Stop.",
// which is useless as a Codex short_description, so fall back to the whole thing.
// The threshold is one word on purpose: a genuinely short summary like
// "Holistic documentation audit." is better than the paragraph behind it.
function firstSentence(description) {
  const normalized = normalizeWhitespace(description);
  const match = normalized.match(/^.*?[.!?](?=\s|$)/);
  if (!match) return normalized;

  const sentence = match[0].trim();
  return sentence.split(/\s+/).length < 2 ? normalized : sentence;
}

function parseScalar(raw) {
  const value = raw.trim();
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    return value.slice(1, -1);
  }
  return value;
}

function parseFrontmatter(content) {
  if (!content.startsWith('---\n')) {
    throw new Error('SKILL.md is missing YAML frontmatter');
  }

  const end = content.indexOf('\n---', 4);
  if (end === -1) {
    throw new Error('SKILL.md frontmatter is not closed');
  }

  const lines = content.slice(4, end).split('\n');
  const metadata = {};

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const scalarMatch = line.match(/^([a-zA-Z0-9_-]+):\s*(.*)$/);
    if (!scalarMatch) continue;

    const [, key, rawValue] = scalarMatch;
    const trimmed = rawValue.trim();

    if (trimmed === '>' || trimmed === '>-' || trimmed === '|' || trimmed === '|-') {
      const blockLines = [];
      i++;
      while (i < lines.length && (lines[i].startsWith(' ') || lines[i] === '')) {
        blockLines.push(lines[i].replace(/^ {2}/, ''));
        i++;
      }
      i--;
      metadata[key] = normalizeWhitespace(blockLines.join(' '));
    } else {
      metadata[key] = parseScalar(trimmed);
    }
  }

  return metadata;
}

export function discoverSkills(rootDir = ROOT_DIR) {
  const skillsDir = path.join(rootDir, 'skills');
  if (!exists(skillsDir)) return [];

  return fs.readdirSync(skillsDir, { withFileTypes: true })
    .filter(entry => entry.isDirectory())
    .map(entry => entry.name)
    .filter(isUserSkillName)
    .filter(name => exists(path.join(skillsDir, name, 'SKILL.md')))
    .sort((a, b) => a.localeCompare(b));
}

export function readSkillMetadata(rootDir, skillName) {
  const skillPath = path.join(rootDir, 'skills', skillName, 'SKILL.md');
  const content = fs.readFileSync(skillPath, 'utf-8');
  const metadata = parseFrontmatter(content);

  if (!metadata.name) {
    throw new Error(`${skillName}/SKILL.md is missing frontmatter name`);
  }
  if (!metadata.description) {
    throw new Error(`${skillName}/SKILL.md is missing frontmatter description`);
  }

  const modelTier = metadata['x-devkit-model-tier'];
  if (modelTier && !MODEL_TIERS.has(modelTier)) {
    throw new Error(`${skillName}/SKILL.md has unsupported x-devkit-model-tier: ${modelTier}`);
  }

  return {
    name: metadata.name,
    summary: firstSentence(metadata.description),
    modelTier,
    model: metadata.model,
    disableModelInvocation: metadata['disable-model-invocation'] === 'true',
  };
}

export function generatedOpenAiYaml(rootDir, skillName) {
  const metadata = readSkillMetadata(rootDir, skillName);
  const displayName = titleCaseSkillName(metadata.name);
  const modelTierInstruction = metadata.modelTier
    ? ` ${MODEL_TIER_INSTRUCTIONS[metadata.modelTier]}`
    : '';

  const lines = [
    YAML_HEADER.trimEnd(),
    `  display_name: ${yamlString(displayName)}`,
    `  short_description: ${yamlString(metadata.summary)}`,
    `  default_prompt: ${yamlString(`Use the /${metadata.name} skill: ${metadata.summary}${modelTierInstruction}`)}`,
  ];

  // Claude Code's `disable-model-invocation: true` means the skill is reachable
  // only when the user types it. Codex spells the same thing as a policy block,
  // so mirror it here or the skill stays implicitly invocable there.
  if (metadata.disableModelInvocation) {
    lines.push('policy:', '  allow_implicit_invocation: false');
  }

  lines.push('');
  return lines.join('\n');
}

export function syncSkillMetadata(rootDir = ROOT_DIR, { apply = false } = {}) {
  const result = { updated: [], current: [], errors: [] };

  for (const skillName of discoverSkills(rootDir)) {
    const yamlPath = path.join(rootDir, 'skills', skillName, 'agents', 'openai.yaml');
    try {
      const expected = generatedOpenAiYaml(rootDir, skillName);
      const current = exists(yamlPath) ? fs.readFileSync(yamlPath, 'utf-8') : null;

      if (current === expected) {
        result.current.push(skillName);
        continue;
      }

      // Never through a link, which can lead to the user's own files.
      const agentsDir = path.dirname(yamlPath);
      if (lstatOrNull(agentsDir)?.isDirectory() === false) throw new Error(`${agentsDir} is not a folder of its own, so nothing is written there`);

      if (apply) {
        fs.mkdirSync(agentsDir, { recursive: true });
        replaceFileAtomically(yamlPath, expected);
      }
      result.updated.push(skillName);
    } catch (error) {
      result.errors.push({ skill: skillName, message: error.message });
    }
  }

  return result;
}

// Why a copy of this skill can't take its place, which an import does: the folder it was in becomes a
// link to the copy. Null when it can.
function whyNotImportable(skillPath) {
  if (!lstatOrNull(skillPath)?.isSymbolicLink() && exists(path.join(skillPath, '.git'))) {
    return `${skillPath} is a git clone, whose history an import would delete: move the clone elsewhere, link it there, then import again`;
  }
  try {
    const source = fs.realpathSync.native(skillPath); // spelled as the disk does, as linkOutOf compares it
    const link = linkOutOf(source);
    if (link !== null) return `${link} is a link that leads out of the skill, or nowhere: put what it leads to in its place, then import again`;
    // The generated metadata goes to agents/openai.yaml, and the skill's own to a name beside it.
    const agentsDir = path.join(source, 'agents');
    if (lstatOrNull(agentsDir)?.isDirectory() === false) return `${agentsDir} is not a folder of its own, so the metadata can't go there: make it one, then import again`;
    const yamlPath = path.join(agentsDir, 'openai.yaml');
    if (exists(yamlPath) && exists(`${yamlPath}.original`)) return `${yamlPath}.original is where the skill's own openai.yaml would be kept: rename it, then import again`;
    return null;
  } catch (error) {
    return `cannot read all of ${skillPath}: ${error.message}`;
  }
}

// The first link in a skill that a copy would break: absolute, out of the skill, into a `.git` that is
// not copied, or to nothing. Null for none.
function linkOutOf(root, dir = root) {
  const outside = target => {
    const [first] = path.relative(root, target).split(path.sep);
    return first === '..' || first === '.git';
  };
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const here = path.join(dir, entry.name);
    if (here === path.join(root, '.git')) continue;
    if (entry.isSymbolicLink()) {
      const target = fs.readlinkSync(here);
      // As written, and as the disk resolves it, which another link on the way can change (`native`:
      // the plain call drops a `..` before it looks at that link).
      if (path.isAbsolute(target) || statOrNull(here) === null || outside(path.resolve(dir, target)) || outside(fs.realpathSync.native(here))) return here;
    } else if (entry.isDirectory()) {
      const found = linkOutOf(root, here);
      if (found !== null) return found;
    }
  }
  return null;
}

// NOTE: call this via syncAllSkills, not standalone. With apply:true it copies the
// skill into devkit/skills but does NOT replace the source env dir with a symlink —
// that swap is done by syncInstalledSkillLinks using the forceRelinkTargets that
// syncAllSkills wires up from this function's result. Calling it on its own leaves a
// divergent real copy in both devkit and the source env.
export function importExternalSkills({
  rootDir = ROOT_DIR,
  homeDir = process.env.HOME,
  apply = false,
  environments = Object.keys(ENVIRONMENTS),
  forceImports = [],
} = {}) {
  const result = {
    imported: [],
    current: [],
    errors: [],
  };
  const repoSkills = new Set(discoverSkills(rootDir));
  const selectedEntries = selectedEnvironmentEntries(environments);

  for (const selector of forceImports) {
    let parsed;
    try {
      parsed = validateSkillSelector(selector);
    } catch (error) {
      result.errors.push({ skill: String(selector), message: error.message });
      continue;
    }

    const { environment: requestedEnvironment, skillName } = parsed;
    const destPath = path.join(rootDir, 'skills', skillName);
    // `TDD` is `tdd` on a volume that ignores case.
    if ([...repoSkills].some(name => sameDirEntry(path.dirname(destPath), name, skillName))) {
      result.current.push({ skill: skillName, reason: 'already present in devkit/skills' });
      continue;
    }

    const candidates = selectedEntries
      .filter(([environment]) => !requestedEnvironment || environment === requestedEnvironment)
      .map(([environment, parts]) => ({
        environment,
        path: path.join(homeDir, ...parts, skillName),
      }))
      .filter(candidate => exists(candidate.path));

    if (candidates.length === 0) {
      const scope = requestedEnvironment ? `${requestedEnvironment}/` : '';
      result.errors.push({
        skill: skillName,
        message: `${scope}${skillName} was not found in selected skill sources`,
      });
      continue;
    }

    if (candidates.length > 1) {
      result.errors.push({
        skill: skillName,
        message: `found multiple sources (${candidates.map(candidate => `${candidate.environment}/${skillName}`).join(', ')}); use environment/name`,
      });
      continue;
    }

    const [candidate] = candidates;
    if (!exists(path.join(candidate.path, 'SKILL.md'))) {
      result.errors.push({
        skill: skillName,
        message: `${candidate.environment}/${skillName} is missing SKILL.md`,
      });
      continue;
    }

    const reason = whyNotImportable(candidate.path);
    if (reason !== null) {
      result.errors.push({ skill: skillName, message: reason });
      continue;
    }

    const inTheWay = lstatOrNull(destPath);
    if (inTheWay !== null) {
      result.errors.push({
        skill: skillName,
        message: inTheWay.isSymbolicLink()
          ? `${destPath} is a link to ${fs.readlinkSync(destPath)}, not a skill of its own: put a copy of that folder in its place`
          : `${destPath} is already there and is not a skill: move it away, then import again`,
      });
      continue;
    }

    // Dedup duplicate selectors (e.g. ['foo', 'foo']) in both dry-run and apply so
    // the dry-run report matches what apply would actually do.
    repoSkills.add(skillName);

    if (apply) {
      try {
        fs.mkdirSync(path.dirname(destPath), { recursive: true });
        // Whole or not at all: a partial copy would count as present on the next run. A skill that is
        // itself a link is copied from where it leads, since a link in devkit/skills is no skill; that is
        // often a clone, whose .git stays behind. Links inside it keep leading to the copy's own files.
        const source = fs.realpathSync.native(candidate.path); // the folder whyNotImportable looked at
        replaceAtomically(destPath, staged => {
          fs.cpSync(source, staged, {
            recursive: true, verbatimSymlinks: true,
            filter: (from, to) => {
              if (from === path.join(source, '.git')) return false;
              // `NOTES.md` and `notes.md` are one file in a checkout that ignores case.
              if (exists(to)) throw new Error(`${from} has the name of another entry of the skill in this checkout: rename it, then import again`);
              return true;
            },
          });
          // Its own metadata makes way for the generated one, and can hold more than that does.
          const yamlPath = path.join(staged, 'agents', 'openai.yaml');
          if (!exists(yamlPath)) return;
          // Asked again here: on this volume two names can be one that were two where the skill came from.
          if (exists(`${yamlPath}.original`)) throw new Error('its agents/openai.yaml.original is already there');
          fs.renameSync(yamlPath, `${yamlPath}.original`);
        });
      } catch (error) {
        result.errors.push({
          skill: skillName,
          message: `failed to import from ${candidate.environment}: ${error.message}`,
        });
        continue;
      }
    }

    result.imported.push({
      environment: candidate.environment,
      skill: skillName,
      source: candidate.path,
      destination: destPath,
    });
  }

  return result;
}

export function syncInstalledSkillLinks({
  rootDir = ROOT_DIR,
  homeDir = process.env.HOME,
  apply = false,
  environments = Object.keys(ENVIRONMENTS),
  forceRelinkTargets = [],
  plannedRepoSkills = [],
  ignoredSkills = [],
  // Skills this pass must neither link nor report, because a caller already reported them
  // (syncAllSkills passes replicate/devkit ownership conflicts here).
  excludedSkills = [],
  // Replicate-list names: known externally-owned skills, so the installed-skill scan does not
  // flag them. Matched by directory-entry identity (see sameDirEntry), with no case-fold, so a
  // listed name never hides an unrelated case variant; separately from `ignoredSkills`, whose
  // entries are deliberately exact strings.
  replicatedSkills = [],
} = {}) {
  const result = {
    fixed: [],
    current: [],
    bigGaps: [],
  };
  // Matched by identity (see namesAlias) so the exclusion also covers the repo's own spelling.
  const nameDirs = skillNameDirs(rootDir, homeDir);
  const isExcluded = skillName => excludedSkills.some(name => namesAlias(name, skillName, nameDirs));
  const repoSkills = new Set(discoverSkills(rootDir));
  for (const skillName of plannedRepoSkills) {
    repoSkills.add(skillName);
  }
  for (const skillName of [...repoSkills]) {
    if (isExcluded(skillName)) repoSkills.delete(skillName);
  }
  const forceRelinkTargetSet = new Set(forceRelinkTargets);
  const ignoredSet = new Set(ignoredSkills);

  for (const [environment, parts] of selectedEnvironmentEntries(environments)) {
    const envSkillsDir = path.join(homeDir, ...parts);
    const installed = exists(envSkillsDir)
      ? fs.readdirSync(envSkillsDir, { withFileTypes: true })
        .filter(entry => entry.isDirectory() || entry.isSymbolicLink())
        .map(entry => entry.name)
        .filter(isUserSkillName)
      : [];

    for (const skillName of repoSkills) {
      const srcPath = path.join(rootDir, 'skills', skillName);
      const destPath = path.join(envSkillsDir, skillName);

      if (isInPlace(destPath, srcPath)) {
        result.current.push({ environment, skill: skillName });
        continue;
      }

      if (exists(destPath)) {
        const target = readSymlinkTarget(destPath);
        if (target !== null) {
          if (apply) {
            try {
              // Atomic: if creating the new link fails, the stale one is still there.
              replaceSymlinkAtomically(srcPath, destPath);
            } catch (error) {
              result.bigGaps.push({
                environment,
                skill: skillName,
                reason: `failed to relink stale symlink: ${error.message}`,
              });
              continue;
            }
          }
          result.fixed.push({ environment, skill: skillName, reason: 'relinked stale symlink' });
        } else {
          if (forceRelinkTargetSet.has(`${environment}/${skillName}`)) {
            let left = null;
            if (apply) {
              try {
                left = replaceDirectoryWithSymlink(srcPath, destPath);
              } catch (error) {
                result.bigGaps.push({
                  environment,
                  skill: skillName,
                  reason: `failed to force relink existing skill: ${error.message}`,
                });
                continue;
              }
            }
            result.fixed.push({
              environment,
              skill: skillName,
              reason: `force relinked existing skill directory${left ? `; the old one could not be deleted; it is in ${left}` : ''}`,
            });
            continue;
          }

          result.bigGaps.push({
            environment,
            skill: skillName,
            reason: `${destPath} exists but is not a symlink`,
          });
        }
        continue;
      }

      if (apply) {
        try {
          fs.mkdirSync(envSkillsDir, { recursive: true });
          fs.symlinkSync(srcPath, destPath);
        } catch (error) {
          result.bigGaps.push({
            environment,
            skill: skillName,
            reason: `failed to link missing skill: ${error.message}`,
          });
          continue;
        }
      }
      result.fixed.push({ environment, skill: skillName, reason: 'linked missing skill' });
    }

    for (const skillName of installed) {
      if (repoSkills.has(skillName)) continue;
      // Conflicts keep the conservative case-fold: they were already reported. A replicate name
      // only covers its own directory entry, so on a case-sensitive volume an unrelated `FOO`
      // is still reported when `foo` is listed.
      if (excludedSkills.some(name => namesAlias(name, skillName, [envSkillsDir]))) continue;
      if (ignoredSet.has(skillName) || ignoredSet.has(`${environment}/${skillName}`)) continue;
      const replicated = replicatedSkills.some(name => sameDirEntry(envSkillsDir, name, skillName));
      // With an owner copy in place, the replicate pass has already dealt with this link.
      if (replicated && inspectOwnerCopy(path.join(homeDir, ...ENVIRONMENTS.claude, skillName)).state === 'ok') continue;
      const linkPath = path.join(envSkillsDir, skillName);
      if (leadsToRemovedSkill(linkPath, path.join(rootDir, 'skills'))) {
        try {
          if (apply) fs.unlinkSync(linkPath);
          result.fixed.push({ environment, skill: skillName, reason: 'removed the link to a skill devkit no longer has' });
        } catch (error) {
          result.bigGaps.push({ environment, skill: skillName, reason: `failed to remove the link to a skill devkit no longer has: ${error.message}` });
        }
        continue;
      }
      if (replicated) continue;
      result.bigGaps.push({
        environment,
        skill: skillName,
        reason: 'installed skill is not present in devkit/skills',
      });
    }
  }

  return result;
}

// Split raw replicate-list entries into unique valid names and one error per unique invalid
// entry. Deduping here keeps a dry run's plan identical to what apply does: without it the
// second copy of a name would re-report every link the first copy only planned.
function partitionReplicateList(entries, nameDirs = []) {
  const names = [];
  const errors = [];
  const seen = new Set();
  for (const entry of entries) {
    const key = typeof entry === 'string' ? entry : String(entry);
    if (seen.has(key)) continue;
    seen.add(key);
    if (isBareSkillName(entry)) {
      const earlier = names.find(name => namesAlias(name, entry, nameDirs));
      if (earlier !== undefined) {
        // An alias of an earlier entry names the same directory on a case-insensitive volume;
        // keeping both would make the two spellings relink each other on every run.
        errors.push({
          skill: key,
          message: `same skill as ${earlier} (names compared case-insensitively); ignored`,
        });
        continue;
      }
      names.push(entry);
    } else {
      errors.push({
        skill: key,
        message: 'invalid replicate entry: must be a single skill name (no path separators, no leading dot)',
      });
    }
  }
  return { names, errors };
}

// Classify ~/.claude/skills/<name> as an owner copy. Only a REAL directory (lstat, not a
// symlink) holding SKILL.md qualifies. A symlinked owner could resolve through one of the very
// targets we are about to replace — claude/x -> codex/x -> real install — and repointing
// codex/x at claude/x would then close a loop and break the skill in both environments.
function inspectOwnerCopy(ownerPath) {
  let stat;
  try {
    stat = fs.lstatSync(ownerPath, { bigint: true }); // BigInt dev/ino for the identity check
  } catch (error) {
    if (error.code === 'ENOENT') return { state: 'absent' };
    return { state: 'invalid', reason: `cannot inspect owner copy ${ownerPath}: ${error.message}` };
  }
  if (stat.isSymbolicLink()) {
    return {
      state: 'invalid',
      reason: `owner copy ${ownerPath} is a symlink, not a real directory; replicating it could create a link cycle`,
    };
  }
  if (!stat.isDirectory()) {
    return { state: 'invalid', reason: `owner copy ${ownerPath} is not a directory` };
  }
  // lstat, not stat: a symlinked manifest can resolve through a target we are about to replace
  // (claude/x/SKILL.md -> codex/x/SKILL.md, codex/x -> real install), and relinking codex/x to
  // claude/x would leave the manifest resolving to itself.
  let manifest;
  try {
    manifest = fs.lstatSync(path.join(ownerPath, 'SKILL.md'));
  } catch {
    return { state: 'invalid', reason: `owner copy ${ownerPath} has no SKILL.md` };
  }
  if (!manifest.isFile()) {
    return {
      state: 'invalid',
      reason: `owner copy ${ownerPath} has a SKILL.md that is not a regular file (a symlinked manifest is never relinked)`,
    };
  }
  return { state: 'ok', stat };
}

// Skills OWNED by another tool live as a real directory in the Claude Code user scope
// (~/.claude/skills/<name>) — that tool (e.g. the `cbc` binary) installs and updates them, NOT
// devkit. This fans the owner copy OUT to every selected non-owner environment (Codex, Cursor
// and Antigravity when all are selected, which is the CLI default) by symlinking
// <env skills dir>/<name> -> ~/.claude/skills/<name>, so a skill the owner ships once is
// reachable from every agent without devkit importing or owning it.
//
// Deliberately NARROW vs syncInstalledSkillLinks: the link target is the owner's env dir, never
// devkit/skills. We never overwrite a real directory at the destination (only ever a stale
// symlink) — a real dir there is someone else's data, so it's reported as a bigGap, not clobbered.
// The one exception is the owner directory itself, reached through a symlinked env skills dir
// (e.g. ~/.codex/skills -> ~/.claude/skills): that is already shared, so it counts as current.
// If the owner copy is absent the whole entry is inert: this is what keeps devkit CBC-agnostic —
// an empty replicate list, or a list naming skills the owning tool hasn't installed, does nothing.
//
// Before touching the filesystem each entry must be a bare skill name (else `errors`), must not
// also be a devkit skill — present in devkit/skills or in `plannedRepoSkills`, compared
// case-folded — (else an ownership conflict: both spellings listed in `conflicts` and reported
// as a bigGap, linked nowhere), and must have a real-directory owner copy whose SKILL.md is a
// regular, non-symlink file (else a bigGap). Stale target links are replaced atomically.
//
// V1 caveat: replicated skills get the symlink only. They do NOT get a generated Codex
// agents/openai.yaml (syncSkillMetadata runs over devkit/skills, which these are not in), so the
// Codex `interface:` metadata devkit-owned skills carry is absent for replicated ones.
export function syncReplicatedSkills({
  rootDir = ROOT_DIR,
  homeDir = process.env.HOME,
  apply = false,
  environments = Object.keys(ENVIRONMENTS),
  replicateSkills = [],
  plannedRepoSkills = [],
} = {}) {
  const nameDirs = skillNameDirs(rootDir, homeDir);
  const { names, errors } = partitionReplicateList(replicateSkills, nameDirs);
  const result = {
    fixed: [],
    current: [],
    bigGaps: [],
    errors,
    conflicts: [],
  };

  const ownerParts = ENVIRONMENTS.claude;
  // Replicate to every SELECTED non-owner env; the owner (claude) is the source, not a target.
  const targetEntries = selectedEnvironmentEntries(environments)
    .filter(([environment]) => environment !== 'claude');
  const repoSkills = [...new Set([...discoverSkills(rootDir), ...plannedRepoSkills])];

  for (const skillName of names) {
    // Checked before the owner: a devkit-owned skill's ~/.claude copy is itself a symlink into
    // devkit/skills, and the conflict is the actionable report, not "owner is a symlink".
    // Every repo spelling of the same skill, so the conflict excludes the repo's own spelling too.
    const clashing = repoSkills.filter(repoSkill => namesAlias(skillName, repoSkill, nameDirs));
    if (clashing.length > 0) {
      for (const spelling of new Set([skillName, ...clashing])) {
        result.conflicts.push(spelling);
      }
      result.bigGaps.push({
        skill: skillName,
        reason: 'ownership conflict: listed in sync-skills.replicate but also a devkit skill '
          + `(${clashing.join(', ')}, in devkit/skills or requested via --force-import; names `
          + 'are compared case-insensitively); not linked in any environment until it is removed '
          + 'from one side',
      });
      continue;
    }

    const ownerPath = path.join(homeDir, ...ownerParts, skillName);
    const owner = inspectOwnerCopy(ownerPath);
    // A dead link of devkit's own is no owner copy: syncInstalledSkillLinks removes it.
    if (owner.state === 'absent' || leadsToRemovedSkill(ownerPath, path.join(rootDir, 'skills'))) {
      result.current.push({ skill: skillName, reason: 'owner copy not installed; nothing to replicate' });
      continue;
    }
    if (owner.state === 'invalid') {
      result.bigGaps.push({ skill: skillName, reason: owner.reason });
      continue;
    }

    for (const [environment, parts] of targetEntries) {
      const envSkillsDir = path.join(homeDir, ...parts);
      const destPath = path.join(envSkillsDir, skillName);

      if (isCorrectSymlink(destPath, ownerPath)) {
        result.current.push({ environment, skill: skillName });
        continue;
      }

      if (exists(destPath)) {
        const target = readSymlinkTarget(destPath);
        if (target === null) {
          // The env's skills dir (or a parent) may be a symlink to ~/.claude/skills, so this
          // path IS the validated owner copy: already shared, nothing to link.
          if (sameIdentity(statOrNull(destPath), owner.stat)) {
            result.current.push({ environment, skill: skillName, reason: 'shares the owner directory' });
            continue;
          }
          // A real directory (or file) we did not create — never clobber it.
          result.bigGaps.push({
            environment,
            skill: skillName,
            reason: `${destPath} exists but is not a symlink`,
          });
          continue;
        }
        if (apply) {
          try {
            replaceSymlinkAtomically(ownerPath, destPath);
          } catch (error) {
            result.bigGaps.push({
              environment,
              skill: skillName,
              reason: `failed to relink stale symlink: ${error.message}`,
            });
            continue;
          }
        }
        result.fixed.push({ environment, skill: skillName, reason: 'relinked to owner copy' });
        continue;
      }

      if (apply) {
        try {
          fs.mkdirSync(envSkillsDir, { recursive: true });
          fs.symlinkSync(ownerPath, destPath);
        } catch (error) {
          result.bigGaps.push({
            environment,
            skill: skillName,
            reason: `failed to link replicated skill: ${error.message}`,
          });
          continue;
        }
      }
      result.fixed.push({ environment, skill: skillName, reason: 'linked to owner copy' });
    }
  }

  return result;
}

// The folder ~/.claude/skills holds the skills of the personal claude.ai account here; Claude Code fills
// it at sign-in, so another account must not get it.
const ACCOUNT_SKILLS = 'synced';

// Links every skill in ~/.claude/skills, whoever installed it, into the skills folder of each extra
// Claude config folder in `claudeDirs` (`~/…` or an absolute path). Nothing else in such a folder is
// read or written: the rest is another account's sign-in and settings.
//
// Narrower than the other passes, since that account can have skills of its own: a real folder, or a
// link to anywhere but our skills, always stays. It is reported only when it has the name of a skill
// this pass would link. A link is replaced or removed only when it is dead and led to one of ours.
//
// `plannedSkills` are the links into ~/.claude/skills that this run makes, so that a dry run, which
// has not made them, plans the same as the real one.
export function syncExtraClaudeDirs({
  rootDir = ROOT_DIR,
  homeDir = process.env.HOME,
  apply = false,
  claudeDirs = [],
  plannedSkills = [],
  ignoredSkills = [],
} = {}) {
  const result = { fixed: [], current: [], bigGaps: [], errors: [] };
  if (claudeDirs.length === 0) return result;

  const repoDir = path.join(rootDir, 'skills');
  const sourceDir = path.join(homeDir, ...ENVIRONMENTS.claude);
  const isSkill = name => isUserSkillName(name) && name !== ACCOUNT_SKILLS
    && statOrNull(path.join(sourceDir, name, 'SKILL.md'))?.isFile() === true;
  const skills = [...new Set([
    ...(exists(sourceDir) ? fs.readdirSync(sourceDir).filter(isSkill) : []),
    ...plannedSkills,
  ])].sort();
  const ignored = new Set(ignoredSkills);
  const seen = [];

  for (const entry of claudeDirs) {
    const configDir = entry.startsWith('~/') ? path.join(homeDir, entry.slice(2)) : entry;
    if (!path.isAbsolute(configDir)) {
      result.errors.push({ entry, message: 'not a full path: write it as ~/<folder> or /<folder>' });
      continue;
    }
    const skillsDir = path.join(configDir, 'skills');
    const config = statOrNull(configDir);
    if (config === null || !config.isDirectory()) {
      result.errors.push({ entry, message: `no folder at ${configDir}; sign in with that account once, or correct the entry` });
      continue;
    }
    if (seen.some(stat => sameIdentity(stat, config))) continue;
    seen.push(config);

    // ~/.claude itself, or a folder that shares its skills.
    if (sameIdentity(statOrNull(skillsDir), statOrNull(sourceDir))) continue;
    // Links made through one could land in the checkout, or in another tool's folder.
    if (exists(skillsDir) && !lstatOrNull(skillsDir).isDirectory()) {
      result.errors.push({ entry, message: `${skillsDir} is not a folder of its own; nothing was linked there` });
      continue;
    }

    // Not a bare name: that marks a skill in ~/.claude/skills as another tool's, and those belong here.
    const isIgnored = name => ignored.has(`${entry}/${name}`);
    const report = (list, skill, reason) => result[list].push({ environment: entry, skill, reason });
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
      return leadsToRemovedSkill(link, sourceDir) || leadsToRemovedSkill(link, repoDir)
        || (isCorrectSymlink(link, source) && leadsToRemovedSkill(source, repoDir));
    };

    for (const skill of skills) {
      const source = path.join(sourceDir, skill);
      const dest = path.join(skillsDir, skill);
      const found = statOrNull(dest);
      if (isCorrectSymlink(dest, source) || [source, path.join(repoDir, skill)].some(p => sameIdentity(found, statOrNull(p)))) {
        result.current.push({ environment: entry, skill });
      } else if (!exists(dest)) {
        change(skill, 'linked missing skill', () => {
          fs.mkdirSync(skillsDir, { recursive: true });
          fs.symlinkSync(source, dest);
        });
      } else if (isDeadLinkOfOurs(dest)) {
        change(skill, 'relinked stale symlink', () => replaceSymlinkAtomically(source, dest));
      } else if (!isIgnored(skill)) {
        report('bigGaps', skill, `${dest} is a ${readSymlinkTarget(dest) === null ? 'folder or file' : 'link'} devkit did not put there; it stays`);
      }
    }

    for (const skill of exists(skillsDir) ? fs.readdirSync(skillsDir).filter(isUserSkillName).sort() : []) {
      const link = path.join(skillsDir, skill);
      if (skills.includes(skill) || isIgnored(skill) || !isDeadLinkOfOurs(link)) continue;
      change(skill, 'removed the link to a skill that is gone', () => fs.unlinkSync(link));
    }
  }

  return result;
}

export function syncAllSkills(options = {}) {
  const replicateSkills = options.replicateSkills ?? [];
  const nameDirs = skillNameDirs(options.rootDir ?? ROOT_DIR, options.homeDir ?? process.env.HOME);
  const { names: replicateNames } = partitionReplicateList(replicateSkills, nameDirs);

  // A force-import of a replicate-listed skill is an ownership conflict. Catch it BEFORE the
  // import runs: importing copies the skill into devkit/skills on apply, which would turn a
  // one-run conflict into a permanent one. Held-back names are handed to the replicate pass
  // below as planned repo skills so the conflict is reported there.
  const heldBackImports = [];
  const forceImports = [];
  for (const selector of options.forceImports ?? []) {
    let skillName = null;
    try {
      ({ skillName } = validateSkillSelector(selector));
    } catch {
      // Malformed selectors pass through so importExternalSkills reports them as usual.
    }
    if (skillName !== null && replicateNames.some(name => namesAlias(name, skillName, nameDirs))) {
      heldBackImports.push(skillName);
    } else {
      forceImports.push(selector);
    }
  }

  const imports = importExternalSkills({ ...options, forceImports });
  const importedSkillNames = imports.imported.map(item => item.skill);
  const metadata = syncSkillMetadata(options.rootDir, { apply: options.apply });
  // Conflicts are resolved here, before either link pass writes anything.
  const replicate = syncReplicatedSkills({
    ...options,
    replicateSkills,
    plannedRepoSkills: [...heldBackImports, ...importedSkillNames],
  });
  const links = syncInstalledSkillLinks({
    ...options,
    plannedRepoSkills: importedSkillNames,
    excludedSkills: replicate.conflicts,
    forceRelinkTargets: imports.imported.map(item => `${item.environment}/${item.skill}`),
    // Replicated skills are real dirs in ~/.claude and symlinks in the other envs — none live in
    // devkit/skills, so without this every replicated skill would be flagged as an "installed but
    // not in devkit" gap in every env. They are passed separately from the exact-match ignore
    // list so they can be matched by identity, and only VALID names are passed: a raw entry like
    // `codex/foo` must not act as a scoped ignore and silently hide a real gap.
    replicatedSkills: replicateNames,
  });
  // The extra folders are Claude Code's, so a run for other tools leaves them alone.
  const forClaude = selectedEnvironmentEntries(options.environments).some(([environment]) => environment === 'claude');
  const repoSkills = new Set([...discoverSkills(options.rootDir ?? ROOT_DIR), ...importedSkillNames]);
  const claudeDirs = syncExtraClaudeDirs({
    ...options,
    claudeDirs: forClaude ? options.claudeDirs : [],
    plannedSkills: links.fixed.filter(item => item.environment === 'claude' && repoSkills.has(item.skill)).map(item => item.skill),
  });
  return { imports, metadata, replicate, links, claudeDirs };
}
