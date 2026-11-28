import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';
import { parseGraph, allocate, validateGraph } from '../vendor/core/src/index.js';
import { headroom } from '../vendor/mcp-server/src/headroom.js';

const app = join(dirname(fileURLToPath(import.meta.url)), '..');
const repo = join(app, '..');
const files = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? files(p) : [p]; });

test('vendored files equal their sources (run scripts/vendor.mjs to refresh)', () => {
  for (const [src, dst] of [['packages/core/src', 'vendor/core/src'], ['packages/mcp-server/src', 'vendor/mcp-server/src']]) {
    const base = join(repo, src);
    const list = files(base);
    assert.ok(list.length > 0);
    for (const f of list) assert.equal(readFileSync(join(app, dst, f.slice(base.length)), 'utf8'), readFileSync(f, 'utf8'), f);
    assert.equal(files(join(app, dst)).length, list.length, 'no extra vendored files');
  }
});

test('app.json has the fields shipped manifests use, and its paths exist', () => {
  const m = JSON.parse(readFileSync(join(app, 'app.json'), 'utf8'));
  for (const k of ['name', 'version', 'displayName', 'description', 'author', 'defaultEnabled', 'platform', 'permissions', 'ui', 'agents', 'skills', 'mcpServers']) assert.ok(k in m, k);
  assert.match(m.name, /^[a-z][a-z0-9-]*$/);
  assert.equal(m.defaultEnabled, false);
  assert.ok(m.ui.pages[0].route.startsWith('/apps/budget-guard'));
  for (const p of [...m.agents, `${m.skills[0]}/SKILL.md`, `ui/${m.ui.entry}`, m.mcpServers.flowledger.args[0]]) assert.ok(statSync(join(app, p)).isFile(), p);
  JSON.parse(readFileSync(join(app, m.agents[0]), 'utf8'));
});

test('default policy is valid, conserves, and caps spill to cheap', () => {
  const g = parseGraph(readFileSync(join(app, 'policy', 'budget-guard.policy.json'), 'utf8'));
  assert.equal(validateGraph(g).ok, true);
  const r = allocate(g);
  assert.equal(r.sinks.premium, 20000000n);
  assert.equal(Object.values(r.sinks).reduce((a, v) => a + v, r.unallocated), r.total);
});

test('headroom: boundaries and zero allocation', () => {
  const rows = (s, sp) => Object.fromEntries(headroom(s, sp).sinks.map((r) => [r.sink, r]));
  const r = rows({ a: 10000n, z: 0n }, { a: 7999n });
  assert.equal(r.a.status, 'ok');
  assert.equal(rows({ a: 10000n }, { a: 8000n }).a.status, 'warn');
  assert.equal(rows({ a: 10000n }, { a: 10000n }).a.status, 'warn');
  assert.equal(rows({ a: 10000n }, { a: 10001n }).a.status, 'over');
  assert.equal(r.z.status, 'ok');
  assert.equal(rows({ z: 0n }, { z: 1n }).z.status, 'over');
  assert.deepEqual(headroom({ a: 1n }, { q: 1n }).unknown, ['q']);
});
