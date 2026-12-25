// The merge and build skills were cut to a quarter of their length. These are the rules an agent can't work out
// for itself and would silently do wrong without, each where the step that needs it reads it.
// Run: node --test test/shortened-rules.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (p) => fs.readFileSync(new URL(`../skills/${p}`, import.meta.url), 'utf8');
const part = (text, from, to) => {
  const i = text.indexOf(from); const j = text.indexOf(to, i + 1);
  assert.ok(i >= 0 && j > i, `missing anchors ${from} / ${to}`);
  return text.slice(i, j);
};

test('merge-pr names the usual migration and seed paths, and afk-merge finds them there', () => {
  const step = part(read('merge-pr/SKILL.md'), '8. **Detect post-merge work**', '9. **Wait for the deploy**');
  for (const p of ['prisma/migrations/', 'drizzle/migrations/', 'alembic/versions/', 'db/migrate/', 'internal/db/migrations/', 'prisma/seed*.ts', 'prisma/data/', 'seeds/']) assert.ok(step.includes(`\`${p}\``), p);
  const afk = read('afk-merge/SKILL.md');
  assert.match(part(afk, '### P4', '## Risk gate'), /`\/merge-pr` step 8/);
  assert.match(part(afk, '### Step 4', '### Step 5'), /P4's paths/);
});

test('a silent script stops the merge only at the gate', () => {
  const rule = part(read('merge-pr/SKILL.md'), '**Scripts.**', '## Mode A');
  assert.match(rule, /prints nothing didn't run: for `gate\.sh` that is a stop, for the others report it and go on/);
});

test('capture never runs after a setup that stopped', () => {
  assert.match(read('pr-review/SKILL.md'), /setup\.sh" <pr> "<run>" &&\n\s+bash "<skill>\/scripts\/capture\.sh"/);
});

test('git-commit keeps file names out of commands whichever way it commits', () => {
  const text = read('git-commit/SKILL.md');
  assert.ok(text.indexOf('**No file name in a command line:**') < text.indexOf('## With git-master'));
  assert.match(part(text, '## With git-master', '## Without git-master'), /`<list>`'s path/);
});

test('implement shows the Built: line state.sh reads', () => {
  assert.match(read('implement/SKILL.md'), /`Built: U2\.1, U2\.3`/);
  assert.match(read('implement/scripts/state.sh'), /\^Built:/);
  const delegate = read('implement/delegate.md');
  assert.doesNotMatch(part(delegate, '## 5. Land it', '## 6. Finish'), /record it|`Built:`/, 'one chunk is not the unit');
  assert.match(delegate.slice(delegate.indexOf('## 6. Finish')), /every chunk landed[^\n]*full checks[^\n]*the unit is built only now/);
});

test('a changed decision gets a new D-n', () => {
  assert.match(part(read('implement/planned-slice.md'), '## While you build', '## The closing commit'), /`D-n` of its own in §0\.5 and strikes the old one through/);
});

test('fix-pr-review records an assumption before it can return to the loop', () => {
  const text = read('fix-pr-review/SKILL.md');
  assert.match(part(text, '### 4. Pushbacks', '### 5. Fix'), /is a blocker question, and so is a `clarify` row[^\n]*no-block override[^\n]*`assumed: <option> — <why>`, and build it/);
});

test('afk-merge writes down which red checks the user accepted, and merges past no other', () => {
  const text = read('afk-merge/SKILL.md');
  assert.match(part(text, '## Risk gate', '## End-to-end run'), /`red-checks: <each red check, "no CI", or none>`/);
  assert.match(part(text, '### Step 3', '### Step 4'), /\*\*Red or no CI:\*\* "go" covers only what `authorizations\.red-checks` names\. Any other stops/);
  assert.match(read('afk-merge/scripts/new-run.sh'), /name, what failed, run URL/);
});
