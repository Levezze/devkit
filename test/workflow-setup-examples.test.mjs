// The examples in share/workflow-setup.md that a user's own section is written from, run as they stand, and
// what /setup-devkit says about a `none` section.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { isolatedGitEnv } from './helpers/git-env.mjs';
import { shells } from './helpers/scripts.mjs';

const read = (rel) => fs.readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const SCRIPTS = fileURLToPath(new URL('../skills/consult-peers/scripts', import.meta.url));
const setup = read('share/workflow-setup.md');
const isolated = isolatedGitEnv('setup-examples-home-');
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'setup-examples-')));
after(() => { fs.rmSync(tmp, { recursive: true, force: true }); isolated.cleanup(); });
const HOST = 'claude-b8db694d-41f1-4135-ae2a-c36cef9d19dd';
const ID = '0199aaaa-bbbb-7ccc-8ddd-eeeeffff0000';
const PROMPT = 'Question: does $(touch PWNED) run?\n';

// A peer devkit doesn't know is written from this example, so it has to hold what consult-peers'
// *Live when* asks for: an exit status, a session id and an answer where the block says they are.
for (const sh of shells) {
  test(`${sh}: the consult block for a peer of the user's own gives a live run, first turn and resume`, () => {
    const block = setup.slice(setup.indexOf('### acme-review, for consults')).split('\n````')[0];
    const first = block.match(/```bash\n([^]*?)\n *```/)[1].trim();
    const [, flag, afterFlag] = block.match(/Resume: the same line with `([^`]+)` after `([^`]+)`/);
    const [, idKey] = block.match(/Session id: `(\w+)` in the JSON in `<run>\.out`/);
    const [, answerKey] = block.match(/Answer: `(\w+)` in the same JSON/);
    const answer = { [idKey]: ID, [answerKey]: 'acme answer' };

    const d = fs.mkdtempSync(path.join(tmp, `${sh}-`));
    const repo = path.join(d, 'my repo$(touch${IFS}PWNED)');
    const bin = path.join(d, 'bin');
    fs.mkdirSync(bin);
    fs.writeFileSync(path.join(bin, 'acme-review'),
      `#!/bin/sh\nprintf '%s\\n' "$@" > "${d}/args"\ncat > "${d}/stdin"\nprintf '%s\\n' '${JSON.stringify(answer)}'\n`, { mode: 0o755 });
    // The scripts start each other and the line with sh, so sh on PATH is the shell under test.
    fs.symlinkSync(spawnSync('sh', ['-c', `command -v ${sh}`], { encoding: 'utf8' }).stdout.trim(), path.join(bin, 'sh'));
    const env = { ...isolated.env, PATH: `${bin}:${process.env.PATH}` };
    assert.equal(spawnSync('git', ['init', '-q', repo], { env }).status, 0);
    const made = spawnSync(sh, [path.join(SCRIPTS, 'session-dir.sh'), HOST], { cwd: repo, env, encoding: 'utf8' });
    assert.equal(made.status, 0, made.stderr);
    const dir = made.stdout.trim();

    for (const [run, line] of [['1-acme-review', first], ['2-acme-review', first.replace(afterFlag, `${afterFlag} ${flag}`)]]) {
      const file = (ext) => fs.readFileSync(path.join(dir, `${run}.${ext}`), 'utf8');
      fs.writeFileSync(path.join(dir, `${run}.md`), PROMPT);
      const r = spawnSync(sh, [path.join(SCRIPTS, 'deadline.sh'), HOST, run], {
        cwd: repo, env, encoding: 'utf8', input: `${line.replaceAll('<run>', run).replaceAll('<id>', ID)}\n`,
      });
      assert.equal(r.status, 0, r.stderr);
      assert.equal(file('exit').trim(), '0');
      assert.deepEqual(JSON.parse(file('out')), answer);
      assert.equal(fs.readFileSync(path.join(d, 'stdin'), 'utf8'), PROMPT);
      assert.equal(file('err'), '');
      assert.ok(!fs.existsSync(path.join(dir, `${run}.timeout`)), 'a run with a .timeout is dead');
      const args = fs.readFileSync(path.join(d, 'args'), 'utf8').split('\n');
      assert.equal(args[args.indexOf(flag.split(' ')[0]) + 1] === ID, run.startsWith('2'), 'only a resume names the session');
    }
    for (const at of [repo, d]) assert.ok(!fs.existsSync(path.join(at, 'PWNED')), 'the prompt or the path was run');
  });

  test(`${sh}: the line for another account names a folder the shell finds`, () => {
    const [, line] = setup.match(/run (export CODEX_HOME="[^`]*") in the same shell call\.`/);
    const r = spawnSync(sh, ['-c', `${line.replace(/<[^>]*>/, 'my codex')}; printf '%s' "$CODEX_HOME"`], { env: { ...process.env, HOME: tmp }, encoding: 'utf8' });
    assert.equal(r.stdout, path.join(tmp, 'my codex'));
  });
}

// A consult reads the block and never the reference, so the block itself has to say that no id is needed.
test('the line for a CLI without sessions says that a run counts without an id', () => {
  assert.match(setup, /`Session id: none, and a run counts without one\.[^`]*`/);
});

test('setup-devkit asks the advisor question only where a none section leaves room for its line', () => {
  const skill = read('skills/setup-devkit/SKILL.md');
  const paragraph = (start) => skill.slice(skill.indexOf(start)).split('\n\n')[0];
  assert.match(paragraph('**With one `peers` section**'), /After `none` in `peers`, skip the advisor question/);
  assert.match(paragraph('Then ask the same of **`consult-peers`**'), /\*\*The advisor question\*\*[^:]*unless the section[^:]* is `none`:/);
});
