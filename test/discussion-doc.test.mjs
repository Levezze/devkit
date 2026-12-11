import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { shells, stepBlock } from './helpers/pr-fixture.mjs';
import { isolatedGitEnv } from './helpers/git-env.mjs';

// discussion-doc owns how discussion documents are written and cited. Agents follow it as prose,
// so these pin the rules where the skill states them, the pointers that make other skills defer
// to it, and that its per-section date line leaves the planner's mechanical readers working.
const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const skill = read('skills/discussion-doc/SKILL.md');
const template = read('skills/discussion-doc/template.md');

test('the skill can be invoked on its own, with one level and no plan', () => {
  assert.match(skill, /^name: discussion-doc$/m);
  assert.match(skill, /^description: .*write.* up/im);
  assert.match(skill, /single level|one level/i);
  assert.match(skill, /no plan/i);
});

test('an index is the document key, then the section, and is never renumbered', () => {
  assert.match(skill, /2a\.3/);
  assert.match(skill, /letter/i, 'a letter tells siblings at one level apart');
  assert.match(skill, /`0`/, 'a level added above takes 0');
  assert.match(skill, /never renumber/i);
  assert.match(skill, /\(removed/);
});

test('documents link up and down, across repos too', () => {
  assert.match(template, /^Up: /m);
  assert.match(template, /^Down: /m);
  assert.match(skill, /<repo>:<path>/);
});

test('every document and every section carries its last-updated date, below the heading', () => {
  assert.match(template, /^Updated: /m);
  assert.match(template, /^## 1\.1 .*\n\*updated \d{4}-\d{2}-\d{2}\*/m);
  assert.match(skill, /never in the heading/i);
});

test('readable by default: mermaid with a plain-text line, path:line instead of pasted code', () => {
  assert.match(skill, /mermaid/);
  assert.match(skill, /(do|does)(n't| not) render mermaid/i);
  assert.match(skill, /`path:line`/);
});

test('the chat cites the index and quotes the lines it means', () => {
  const chat = skill.slice(skill.indexOf('## In the conversation'));
  assert.ok(chat.length > 30, 'has an In the conversation section');
  assert.match(chat, /quote/i);
  assert.match(chat, /index/i);
});

test('the planners and the other skills defer to discussion-doc', () => {
  for (const p of [
    'share/planner/numbering.md',
    'share/planner/plan-folder.md',
    'share/planner/rounds.md',
    'skills/plan-implementation/SKILL.md',
    'skills/plan-feature/SKILL.md',
    'skills/pseudocode/SKILL.md',
    'skills/grilling/SKILL.md',
    'skills/diagnosing-bugs/SKILL.md',
  ]) assert.match(read(p), /discussion-doc/, `${p} points at discussion-doc`);
  assert.match(read('share/planner/numbering.md'), /never renumbered/i, 'the planner keeps its § numbers');
});

test('docs: none writes the documents to a local file instead of pasting them into the chat', () => {
  const where = read('share/planner/plan-folder.md');
  assert.doesNotMatch(where, /show each document \(maps included\) in full in the conversation/);
  assert.match(where, /`none`[^\n]*local/);
});

// D-6: a date line under a heading must not hide the tables the planner's readers parse.
const dated = (doc) => doc.replace(/^(## §0\.[34] .*)$/gm, '$1\n*updated 2026-12-07*');
const dirs = [];
after(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });
const tmp = (prefix) => { const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix))); dirs.push(d); return d; };

const frozen = stepBlock(read('skills/implement/SKILL.md'), '**Frozen scope (D-10).**', '**Status.**');
const roadmapBlock = stepBlock(read('skills/merge-pr/SKILL.md'), '**Roadmap row.**', '## Mode B');
const README = dated('# Plan\n\n## §0.3 Roadmap\n\n| Slice | Bucket | Stories | Blocked by | Status | Tracker | Published |\n|---|---|---|---|---|---|---|\n| S1 | Now | US-1 | — | done | | |\n\n## §0.4 Frozen scope\n\n| ID | Not before | Why |\n|---|---|---|\n| S2 | 2999-01-01 | later |\n\n## §0.5 Decisions\n');

for (const sh of shells) {
  test(`${sh}: implement still reads §0.4 with a date line under its heading`, () => {
    const d = tmp('dd-frozen-');
    fs.writeFileSync(path.join(d, 'README.md'), README);
    fs.writeFileSync(path.join(d, 'frozen.sh'), frozen);
    const r = spawnSync(sh, ['frozen.sh'], { cwd: d, encoding: 'utf8', env: { ...process.env, IMPLEMENT_TODAY: '2026-12-07' } });
    assert.match(`${r.stdout}${r.stderr}`, /^frozen: S2 until 2999-01-01$/m);
  });

  test(`${sh}: merge-pr still reads the §0.3 row with a date line under its heading`, () => {
    const d = tmp('dd-roadmap-');
    const file = path.join(d, 'README.md');
    fs.writeFileSync(file, README);
    const args = path.join(d, 'args');
    fs.writeFileSync(args, `${file}\nS1\n`);
    fs.writeFileSync(path.join(d, 'roadmap.sh'), roadmapBlock.replaceAll('<args>', args));
    const r = spawnSync(sh, [path.join(d, 'roadmap.sh')], { cwd: d, encoding: 'utf8' });
    assert.match(`${r.stdout}${r.stderr}`, /^roadmap: S1 done$/m);
  });
}

// The shipped README template, filled in, still reads in both readers: it carries a mermaid
// diagram, its plain line and prose between each date line and its table.
const filledTemplate = read('skills/plan-implementation/templates/README.md')
  .replace('| S1 <name> | Now | US-1, US-2 | — | planned | | |', '| S1 <name> | Now | US-1, US-2 | — | done | | |')
  .replace('| ID | Not before | Why |\n|---|---|---|\n', '| ID | Not before | Why |\n|---|---|---|\n| S2 | 2999-01-01 | later |\n');
// A revised section shares its date line with the *revised from* marker (rounds.md *Going back*).
const revised = (doc) => doc.replace(/^(## §0\.[34] .*)$/gm, '$1\n*updated 2026-12-07 · revised from §0.3 — scope moved, D-12*');

for (const sh of shells) {
  for (const [name, doc] of [['the filled README template', filledTemplate], ['a revised-from date line', revised(README.replace(/^\*updated 2026-12-07\*\n/gm, ''))]]) {
    test(`${sh}: implement §0.4 and merge-pr §0.3 read ${name}`, () => {
      const d = tmp('dd-real-');
      const file = path.join(d, 'README.md');
      fs.writeFileSync(file, doc);
      fs.writeFileSync(path.join(d, 'frozen.sh'), frozen);
      let r = spawnSync(sh, ['frozen.sh'], { cwd: d, encoding: 'utf8', env: { ...process.env, IMPLEMENT_TODAY: '2026-12-07' } });
      assert.match(`${r.stdout}${r.stderr}`, /^frozen: S2 until 2999-01-01$/m);
      const args = path.join(d, 'args');
      fs.writeFileSync(args, `${file}\nS1\n`);
      fs.writeFileSync(path.join(d, 'roadmap.sh'), roadmapBlock.replaceAll('<args>', args));
      r = spawnSync(sh, [path.join(d, 'roadmap.sh')], { cwd: d, encoding: 'utf8' });
      assert.match(`${r.stdout}${r.stderr}`, /^roadmap: S1 done$/m);
    });
  }
}

test('only one level can be added above, and question IDs count across the discussion', () => {
  assert.match(skill, /Only one level can be added above/);
  assert.match(skill, /Question IDs count across the whole discussion/);
});

test('a cross-repo path is never a markdown link target', () => {
  assert.doesNotMatch(template, /\]\([^)]*repo:/);
  assert.match(template, /`<repo>:<path>`/);
  assert.match(skill, /never as a link target/);
});

test('a document below a planner § takes that § plus a letter', () => {
  assert.match(read('share/planner/plan-folder.md'), /3\.2\.4a-<name>\.md/);
  assert.match(read('share/planner/numbering.md'), /§3\.2\.4a/);
  assert.match(skill, /§3\.2\.4a/);
});

test('plan templates carry the date lines, each followed by a blank line', () => {
  for (const p of ['skills/plan-implementation/templates/README.md', 'skills/plan-implementation/templates/design.md', 'skills/write-a-prd/prd-template.md', 'skills/plan-feature/xl.md']) {
    const t = read(p);
    assert.match(t, /^Updated: <YYYY-MM-DD>$/m, `${p} has an Updated: line`);
    assert.match(t, /^## §\d\.[n\d]+(\.\d+)? .*\n\*updated <YYYY-MM-DD>\*\n\n/m, `${p} dates its sections`);
    assert.doesNotMatch(t, /^\*updated <YYYY-MM-DD>\*\n[^\n]/m, `${p}: a date line runs into the next line`);
  }
  assert.match(read('skills/pseudocode/SKILL.md'), /Updated: <YYYY-MM-DD>/, 'walkthrough header');
  const layout = read('share/planner/plan-folder.md');
  for (const doc of ['slice.md', 'transcript.md', 'context maps']) assert.match(layout, new RegExp(`carry no date lines[\\s\\S]*${doc.replace('.', '\\.')}`), `${doc} is named as undated`);
});

test('mermaid diagrams in the planner templates carry their plain line', () => {
  assert.match(read('skills/plan-implementation/templates/README.md'), /```\n\n<one plain line saying what the diagram shows/);
  assert.match(read('skills/plan-feature/roadmap.md'), /one plain line saying what it shows/);
});

test('whoever edits a plan section updates its date: implement and fix-pr-review say so', () => {
  assert.match(read('skills/implement/SKILL.md'), /Every plan-file edit below also sets that section's `\*updated YYYY-MM-DD\*` line/);
  assert.match(read('skills/fix-pr-review/SKILL.md'), /`\*updated YYYY-MM-DD\*` line under the §0\.6 heading/);
});

test('docs: none writes to a local scratch folder in every skill that stated the old paste rule', () => {
  for (const p of ['skills/write-a-prd/SKILL.md', 'skills/prd-to-issues/SKILL.md']) {
    const t = read(p);
    assert.doesNotMatch(t, /show (the PRD|each slice) (in full )?in the conversation/, p);
    assert.match(t, /local scratch folder/, p);
  }
  assert.match(read('share/planner/opening.md'), /create no plan folder/);
});

test('discussion-doc is listed with the other any-time skills, and maps are exempt from link-not-paste', () => {
  assert.match(read('claude/devkit-workflow.md'), /`\/discussion-doc`/);
  assert.match(read('share/planner/opening.md'), /exempt from \[`discussion-doc`\]/);
});

// D-9 (live-discussion-doc): in a linked-worktree session the worktree is the home, where the harness
// lets the agent write and the user's file pane opens it. The doc is never committed, so it is moved
// to the main checkout before the worktree goes. An unrelated topic is still flagged.
test('in a worktree session the doc lives in the worktree, says so, and moves to the main checkout', () => {
  const where = skill.slice(skill.indexOf('## Where it lives'), skill.indexOf('## Levels'));
  assert.match(where, /main checkout/);
  assert.doesNotMatch(where, /never (in )?a worktree/i, 'the old rule is gone');
  assert.match(where, /linked worktree[^.]*write in the worktree/i);
  assert.match(where, /[Ss]ay in one line that the doc lives in the worktree/);
  assert.match(where, /\*\*Moved out of a worktree\.\*\*/);
  assert.match(where, /same path in the main checkout/);
  assert.match(where, /never over a file already there/);
  assert.match(where, /new session/, 'an unrelated topic in a worktree is offered a new session');
  assert.doesNotMatch(where, /directory above `git rev-parse/);
  const merge = read('skills/merge-pr/SKILL.md');
  const kept = merge.slice(merge.indexOf('**Discussion docs in a kept worktree.**'));
  assert.ok(kept.length > 40, 'merge-pr names the move');
  assert.match(kept.slice(0, kept.indexOf('\n')), /main checkout/);
  const keptLine = kept.slice(0, kept.indexOf('\n'));
  assert.match(keptLine, /A discussion folder whose path is taken there moves whole under a free name beside it/);
  assert.match(keptLine, /then every `\.md` file, and stop at the first file that fails to move/);
  assert.match(keptLine, /every ignored file under the worktree's `discussions\/` folders moved/);
  const own = merge.slice(merge.indexOf("**This session's own worktree**"));
  const ownLine = own.slice(0, own.indexOf('\n'));
  assert.match(ownLine, /but last: after every other step of this skill/);
  assert.match(ownLine, /when it is the merged PR's worktree/);
  assert.match(ownLine, /never run the block again for it/);
});

// D-3: the document is a step the agent takes, not a principle it may skip.
test('a planning conversation, a consult or a long answer opens a doc unasked', () => {
  const desc = skill.match(/^description: (.*)$/m)[1];
  assert.match(desc, /without being asked/);
  assert.match(desc, /first substantive message/);
  const when = skill.slice(skill.indexOf('## When to open one'), skill.indexOf('## Where it lives'));
  assert.ok(skill.indexOf('## When to open one') > 0 && when.length > 40, 'a When to open one section before Where it lives');
  assert.match(when, /without being asked, at the first substantive message/);
  for (const re of [/planning/i, /consult/i, /longer than about a screen/, /questions for the user/]) assert.match(when, re);
  assert.match(when, /short answer with no questions stays in the chat/);
  assert.match(when, /kept updated/);
});

// D-6, D-7, D-8: an entry section of what waits on the user, several indexes, links within a doc.
test('a doc opens on Start here, questions cite several indexes, sections link to each other', () => {
  assert.match(template, /^## <key>\.1 Start here\n\*updated <YYYY-MM-DD>\*\n\nStatus: /m);
  assert.match(template, /^\| Q \| Waits on you \| Section \|$/m);
  assert.doesNotMatch(template, /^## <key>\.1 Summary/m);
  assert.match(template, /^## 1\.1 Start here$/m);
  const chat = skill.slice(skill.indexOf('## In the conversation'));
  assert.match(chat, /one or more indexes/);
  assert.match(chat, /\*Start here\* table/);
  const links = skill.slice(skill.indexOf('## Links'), skill.indexOf('## Dates'));
  assert.match(links, /[Ii]nside a document, a section links to the other sections/);
  assert.match(links, /\(#14-/);
  assert.match(skill, /\*\*Claim tags are optional/);
  assert.match(read('share/planner/rounds.md'), /cites its § \(one or more\)/);
});

// D-4: a planner's pre-card material has a home, and its rounds are kept verbatim.
test('the opening writes a standalone doc and transcript before the card, folded in on approval', () => {
  const opening = read('share/planner/opening.md');
  const first = opening.slice(opening.indexOf('**Written down from the first step.**'));
  assert.ok(first.length > 40, 'opening.md names the pre-card doc');
  const para = first.slice(0, first.indexOf('\n'));
  assert.match(para, /else into a new standalone one/);
  assert.match(para, /`transcript\.md` beside it/);
  assert.match(para, /the card/);
  assert.match(opening, /move the opening's `transcript\.md` into it/);
  assert.match(opening, /keep their Q-ids in §0\.6/);
  assert.match(read('share/planner/rounds.md'), /Before a plan folder exists/);
  const fold = skill.slice(skill.indexOf('**Folded into a plan.**'));
  assert.match(fold.slice(0, fold.indexOf('\n')), /question IDs carry over unchanged/i);
});

// D-5: a consult answer goes into the open document, once every reading is back.
test('a consult answer is written into the open doc, or opens one', () => {
  const consult = read('skills/consult-peers/SKILL.md');
  const goes = consult.slice(consult.indexOf('**Where the answer goes.**'));
  assert.ok(goes.length > 40, 'consult-peers §5 says where the answer goes');
  const para = goes.slice(0, goes.indexOf('\n'));
  assert.match(para, /discussion-doc/);
  assert.match(para, /once every reading is back/);
  assert.match(para, /opens one/);
  assert.match(para, /\*Questions for you\*/);
  assert.ok(consult.indexOf('**Where the answer goes.**') > consult.indexOf('## 5. Answer once'), 'in §5');
});

// The citation names where setup-project actually states the guarded rule, and the doc restates the
// guard itself, so a renumbered setup-project or a dropped guard both fail here.
test('the main checkout is found by the guarded rule, cited where setup-project states it', () => {
  const where = skill.slice(skill.indexOf('## Where it lives'), skill.indexOf('## Levels'));
  const setup = read('skills/setup-project/SKILL.md').split('\n');
  const at = setup.findIndex((l) => /ends in `\/\.git`/.test(l) && /main checkout/.test(l));
  assert.ok(at >= 0, 'setup-project states the guarded rule');
  const step = setup.slice(0, at).reverse().find((l) => /^## \d+\./.test(l)).match(/^## (\d+)\./)[1];
  const item = setup[at].match(/^(\d+)\./)[1];
  assert.match(where, new RegExp(`\`setup-project\` step ${step}, item ${item}\\b`));
  assert.match(where, /ends in `\/\.git`/, 'the guard: the common dir ends in /.git');
  assert.match(where, /isn't bare/, 'the guard: the repository is not bare');
});

// A submodule's own checkout outlives any worktree, unless its superproject is itself a linked
// worktree: there git-dir equals common-dir too, and the submodule goes when that worktree goes.
test('a submodule\'s own checkout is a home only when its superproject is a main checkout', () => {
  const where = skill.slice(skill.indexOf('## Where it lives'), skill.indexOf('## Levels'));
  assert.match(where, /submodule's own checkout/);
  assert.match(where, /--show-superproject-working-tree/);
  // The third check is a test of one path, not "does it have a main checkout": run from a
  // superproject's linked worktree, the rule still finds a main checkout, just another path.
  assert.match(where, /that path is (its|the) superproject's main checkout/);
  assert.match(where, /the same path/);
  assert.match(where, /itself a submodule/, 'a nested submodule is decided, not left to the reader');
  const at = where.indexOf('has no safe home');
  assert.ok(at >= 0, 'the layouts with no home are listed');
  const sentence = where.slice(where.lastIndexOf('. ', at), at);
  const list = sentence.slice(sentence.indexOf('('), sentence.lastIndexOf(')') + 1);
  assert.ok(list.length > 2, sentence);
  assert.doesNotMatch(list, /[(,] a submodule[,)]/, 'a bare "a submodule" is not grouped with the layouts that have no home');
  assert.match(list, /worktree of a submodule/);
  assert.match(list, /submodule in a superproject's (linked )?worktree/);
});

// The rule rests on what git reports in each layout. Build them with real git and follow the rule
// as the skill words it: a checkout that isn't a linked worktree is its own main checkout when its
// common dir ends in /.git and isn't bare; a linked worktree's main checkout is that common dir's
// parent; a submodule's own checkout is a home only when the path --show-superproject-working-tree
// prints is the main checkout the rule finds from there.
test('the main-checkout rule gives each git layout the home the skill says', (t) => {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dd-home-')));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const iso = isolatedGitEnv('dd-home-git-');
  t.after(iso.cleanup);
  const { env } = iso;
  const git = (cwd, ...a) => {
    const r = spawnSync('git', ['-c', 'protocol.file.allow=always', '-c', 'init.defaultBranch=main', ...a], { cwd, env, encoding: 'utf8' });
    assert.equal(r.status, 0, `git ${a.join(' ')}: ${r.stderr}`);
    return r.stdout.trim();
  };
  const at = (...p) => path.join(tmp, ...p);
  git(tmp, 'init', '-q', 'leaf'); git(at('leaf'), 'commit', '-q', '--allow-empty', '-m', 'i');
  git(tmp, 'init', '-q', 'sub'); git(at('sub'), 'submodule', 'add', '-q', at('leaf'), 'n'); git(at('sub'), 'commit', '-q', '-m', 'n');
  git(tmp, 'init', '-q', 'sup'); git(at('sup'), 'submodule', 'add', '-q', '../sub', 's'); git(at('sup'), 'commit', '-q', '-m', 's');
  git(at('sup'), 'submodule', 'update', '-q', '--init', '--recursive');
  git(at('sup'), 'worktree', 'add', '-q', at('supwt'));
  git(at('supwt'), 'submodule', 'update', '-q', '--init', '--recursive');
  git(at('sup', 's'), 'worktree', 'add', '-q', at('subwt'));
  git(tmp, 'init', '-q', '--separate-git-dir', at('sep-git'), 'sep');
  const home = (dir) => {
    const gitDir = git(dir, 'rev-parse', '--path-format=absolute', '--git-dir');
    const common = git(dir, 'rev-parse', '--path-format=absolute', '--git-common-dir');
    const bare = spawnSync('git', ['config', '--file', path.join(common, 'config'), '--bool', 'core.bare'], { env, encoding: 'utf8' }).stdout.trim() === 'true';
    const main = common.endsWith('/.git') && !bare ? path.dirname(common) : null;
    if (gitDir !== common) return main;                         // a linked worktree: its main checkout
    if (main) return main;                                      // a plain checkout is its own main checkout
    const sup = git(dir, 'rev-parse', '--show-superproject-working-tree');
    return sup && home(sup) === sup ? git(dir, 'rev-parse', '--show-toplevel') : null;
  };
  assert.equal(home(at('sup')), at('sup'), 'a main checkout');
  assert.equal(home(at('supwt')), at('sup'), 'a linked worktree points at its main checkout');
  assert.equal(home(at('sup', 's')), at('sup', 's'), 'a submodule\'s own checkout, in a main checkout');
  assert.equal(home(at('supwt', 's')), null, 'a submodule in a superproject\'s linked worktree has no home');
  assert.equal(home(at('sup', 's', 'n')), at('sup', 's', 'n'), 'a nested submodule, by the submodule rule in turn');
  assert.equal(home(at('supwt', 's', 'n')), null, 'a nested submodule under a superproject worktree has no home');
  assert.equal(home(at('subwt')), null, 'a worktree of a submodule has no home');
  assert.equal(home(at('sep')), null, 'a separate git dir has no home');
  // The trap the third check closes: from the worktree's submodule, git-dir equals common-dir too.
  assert.equal(git(at('supwt', 's'), 'rev-parse', '--path-format=absolute', '--git-dir'), git(at('supwt', 's'), 'rev-parse', '--path-format=absolute', '--git-common-dir'));
});

test('the local-by-default exclude names the repository\'s own exclude file, a submodule\'s included', () => {
  const local = skill.slice(skill.indexOf('**Local by default.**'));
  assert.doesNotMatch(local.slice(0, local.indexOf('\n')), /`\.git\/info\/exclude`/, '.git is a file in a submodule');
  assert.match(local.slice(0, local.indexOf('\n')), /--git-path info\/exclude/);
});

// PR #108 review: merge-pr's move is guarded, whole-folder, and covers the merging session's own worktree.
test('merge-pr moves a kept worktree\'s discussion docs safely', () => {
  const merge = read('skills/merge-pr/SKILL.md');
  assert.doesNotMatch(merge, /discussion doc written in the wrong place/, 'a worktree is now a right place');
  const kept = merge.slice(merge.indexOf('**Discussion docs in a kept worktree.**'));
  const para = kept.slice(0, kept.indexOf('\n'));
  assert.match(para, /this PR's or one an earlier merge left/);
  assert.match(para, /ends in `\/\.git` and the repository isn't bare/, 'the main checkout is found by the guarded rule');
  assert.match(para, /no main checkout[^.]*move nothing/);
  assert.match(para, /whole, every file and subfolder/);
  assert.match(para, /never over a file already there \(`mkdir -p` each folder, then `mv -n` each file\)/);
  const where = skill.slice(skill.indexOf('## Where it lives'), skill.indexOf('## Levels'));
  assert.match(where, /Keep a `discussions\/` folder in the path/);
});

// Issue #111 (deferred from the review of #108): a taken folder moves whole under a name with no `/`,
// Markdown last across the whole `discussions/` tree, and a folder with no Markdown keeps no worktree.
test('a taken discussion folder moves whole, renamed, Markdown last across the tree', () => {
  const merge = read('skills/merge-pr/SKILL.md');
  const kept = merge.slice(merge.indexOf('**Discussion docs in a kept worktree.**'));
  const para = kept.slice(0, kept.indexOf('\n'));
  assert.match(para, /`<slug>\.from-<branch>\/`, with each `\/` in the branch name replaced by `-`/);
  assert.match(para, /Move each discussion folder \(a folder directly under a `discussions\/` folder, never `discussions\/` itself\) whole/);
  assert.match(para, /\(and `-2`, `-3` added while that is taken too\), so it is never mixed with another discussion/);
  assert.match(para, /moves as `<stem>\.from-<branch>\.<ext>` \([^)]*\), with the same `-` for `\/` \(and `-2`, `-3` before the extension while that is taken too\)/);
  assert.match(para, /Choose every destination once, before anything moves/, 'a two-pass move never splits one discussion');
  assert.match(para, /names as its destination is continued, not renamed around/);
  assert.match(para, /count each one chosen as taken for the next/);
  assert.match(para, /with the new path, ending in `\/` for a folder\)/, 'a loose file\'s exclude line is not directory-only');
  assert.match(para, /with no dot, `<name>\.from-<branch>`/);
  assert.match(para, /what is left still holds its `\.md` files, if the tree had any/);
  assert.match(merge, /standalone discussion docs: files ending in `\.md` under a `discussions\/` folder/);
  assert.match(para, /a run that has no such report counts the folder as taken, which splits one discussion rather than mixing two/);
  assert.match(para, /keep its new path out of git as `discussion-doc`'s \*Local by default\* does/, 'a renamed folder escapes its old exclude line');
  assert.match(para, /move nothing into it until `git check-ignore -q` run in the main checkout on that path succeeds/);
  assert.match(para, /outside any `node_modules` folder: every file not ending in `\.md` under all the worktree's `discussions\/` folders first, then every `\.md` file/);
  assert.doesNotMatch(para, /A file whose name is taken there moves under a free name/, 'the file-by-file rename is gone');
  const own = merge.slice(merge.indexOf('What it does not protect:'));
  const notProtected = own.slice(0, own.indexOf('\n'));
  assert.match(notProtected, /keeps a worktree only for files ending in `\.md` under a `discussions\/` folder, and a folder there that holds none goes with the worktree/);
  const where = skill.slice(skill.indexOf('## Where it lives'), skill.indexOf('## Levels'));
  assert.match(where, /keeps a worktree only for files ending in `\.md` under a `discussions\/` folder, and a folder there that holds none goes with the worktree/);
  const moved = where.slice(where.indexOf('**Moved out of a worktree.**'));
  const movedPara = moved.slice(0, moved.indexOf('\n'));
  assert.match(movedPara, /`<slug>\.from-<branch>\/`, with each `\/` in the branch name replaced by `-`, and `-2`, `-3` added while that is taken too/);
  assert.match(movedPara, /a folder moved to the same path stays out of git there; a renamed one gets its own exclude line first/);
  const ownLine = merge.slice(merge.indexOf("**This session's own worktree**")).split('\n')[0];
  assert.match(ownLine, /any folder or file moved under a new name/);
  assert.doesNotMatch(movedPara, /`<name>\.from-<branch>`\)/, 'the file-level rename is gone');
});

// The opening continues the doc already open, and the step skills defer to When to open one.
test('one discussion keeps one document, and the step skills open one by the same rule', () => {
  const opening = read('share/planner/opening.md');
  assert.match(opening, /the discussion doc already open in this conversation/);
  assert.match(opening, /never open a second standalone one for it, though a document a level down/);
  assert.match(opening, /next free Q-ids/);
  assert.doesNotMatch(opening, /or for the opening's own/, 'the fold runs at approval, not in Orient');
  for (const p of ['skills/grilling/SKILL.md', 'skills/diagnosing-bugs/SKILL.md', 'skills/pseudocode/SKILL.md']) {
    assert.match(read(p), /\*When to open one\* says to open one/, `${p} opens a doc by discussion-doc's rule`);
  }
  assert.doesNotMatch(read('skills/grilling/SKILL.md'), /cite its index /);
  assert.match(read('share/planner/rounds.md'), /written relative to the transcript's own folder, so the link opens from there, or as `\[redacted\]`/);
});

test('a consult answer has a place in a plan folder, a fallback, and keeps the chat short', () => {
  const consult = read('skills/consult-peers/SKILL.md');
  const goes = consult.slice(consult.indexOf('**Where the answer goes.**'));
  const para = goes.slice(0, goes.indexOf('\n'));
  assert.match(para, /short answer with no questions for the user stays in the chat/);
  assert.match(para, /one level down/);
  assert.match(para, /never a new § in README/);
  assert.match(para, /Without the `discussion-doc` skill installed, the answer stays in the chat/);
  assert.match(para, /The session file's path stays in the chat, and only when a peer ran/);
  assert.match(para, /never goes into the doc or a committed plan file/);
  const when = skill.slice(skill.indexOf('## When to open one'), skill.indexOf('## Where it lives'));
  assert.match(when, /answer that is long or holds questions for the user[^\n]*a short one stays in the chat/);
  assert.match(when, /the plan folder of the plan this conversation is working on is one, never another plan's/);
  assert.match(skill, /Corrections to an earlier chat message go in \*Start here\*/);
  assert.match(template, /Corrections to earlier chat messages go here/);
});
