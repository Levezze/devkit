// devkit is installed from its repository. Its name on npm belongs to an unrelated project, so a
// publish must fail before it asks the registry anything.
// Run: node --test test/package-private.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('package.json is marked private, so npm refuses to publish it', () => {
  const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(pkg.private, true);
});
