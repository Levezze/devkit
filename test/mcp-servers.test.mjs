// claude/mcp.json, the MCP servers the installer sets up. npx downloads and runs each one with the
// user's rights when an agent starts, so each names the exact version to run.
// Run: node --test test/mcp-servers.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { mcpServers } = JSON.parse(fs.readFileSync(path.join(ROOT, 'claude', 'mcp.json'), 'utf8'));

// What a server runs, as { name, version }: version is null when none is named. The scope's own @
// is not a version's.
function packageOf({ command, args }) {
  assert.equal(command, 'npx', 'this check only knows how npx names a package: teach it the new command');
  const spec = args.find(arg => !['-y', '--yes'].includes(arg));
  const at = spec.lastIndexOf('@');
  return at > 0 ? { name: spec.slice(0, at), version: spec.slice(at + 1) } : { name: spec, version: null };
}

const isExact = version => /^\d+\.\d+\.\d+$/.test(version ?? '');

test('every MCP server names an exact version of its package', () => {
  assert.ok(Object.keys(mcpServers).length > 0);
  for (const [id, server] of Object.entries(mcpServers)) {
    const { name, version } = packageOf(server);
    assert.match(name, /^(@[a-z0-9-]+\/)?[a-z0-9-]+$/, `${id}: not a package name`);
    assert.ok(isExact(version), `${id} runs ${name} at ${version ?? 'no version'}: name an exact one, such as 1.2.3`);
  }
});

test('the check refuses latest, a range, a prerelease tag and no version', () => {
  for (const spec of ['pkg@latest', '@scope/pkg@latest', 'pkg', '@scope/pkg', 'pkg@^1.2.3', 'pkg@1', 'pkg@1.2', 'pkg@next', 'pkg@']) {
    assert.equal(isExact(packageOf({ command: 'npx', args: ['-y', spec] }).version), false, spec);
  }
  assert.deepEqual(packageOf({ command: 'npx', args: ['-y', '@scope/pkg@1.2.3', '--flag'] }), { name: '@scope/pkg', version: '1.2.3' });
});

// Versions with a published hole: context7-mcp through 2.1.2 (CVE-2026-75130), Playwright's server
// below 0.0.40 (GHSA-6fg3-hvw7-2fwq).
test('no pinned version is one with a known hole', () => {
  const oldest = { '@upstash/context7-mcp': '2.1.3', '@playwright/mcp': '0.0.40' };
  const atLeast = (version, floor) => version.localeCompare(floor, 'en', { numeric: true }) >= 0;
  const pinned = Object.fromEntries(Object.values(mcpServers).map(packageOf).map(({ name, version }) => [name, version]));
  for (const [name, floor] of Object.entries(oldest)) {
    assert.ok(pinned[name], `${name} is gone from mcp.json: drop it here too`);
    assert.ok(atLeast(pinned[name], floor), `${name}@${pinned[name]} is older than ${floor}`);
  }
});
