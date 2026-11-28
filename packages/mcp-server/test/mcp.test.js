import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const SERVER = join(here, '..', 'src', 'server.js');
const example = JSON.parse(readFileSync(join(here, '..', '..', 'core', 'examples', 'agent-budget.json'), 'utf8'));

/** Spawn the real server; send raw strings; collect parsed stdout lines until `n` arrived. */
const procs = [];
after(() => procs.forEach((p) => p.kill()));
function session() {
  const p = spawn(process.execPath, [SERVER], { stdio: ['pipe', 'pipe', 'pipe'] });
  procs.push(p);
  let out = '', err = '';
  const waiters = [];
  const lines = [];
  p.stdout.setEncoding('utf8');
  p.stderr.on('data', (d) => { err += d; });
  p.stdout.on('data', (d) => {
    out += d;
    let i;
    while ((i = out.indexOf('\n')) >= 0) { lines.push(JSON.parse(out.slice(0, i))); out = out.slice(i + 1); }
    for (const w of [...waiters]) if (lines.length >= w.n) { waiters.splice(waiters.indexOf(w), 1); w.res(); }
  });
  return {
    raw: (s) => p.stdin.write(s),
    send: (o) => p.stdin.write(JSON.stringify(o) + '\n'),
    next: async (n = 1) => { if (lines.length < n) await new Promise((res) => waiters.push({ n, res })); return lines[n - 1]; },
    lines, get err() { return err; },
    close: () => new Promise((res) => { p.on('close', (code) => res(code)); p.stdin.end(); }),
  };
}
const call = (id, name, args) => ({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } });
const body = (r) => r.result.content[0].text;

test('initialize, notification (no reply), list', async () => {
  const s = session();
  s.send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 't', version: '0' } } });
  const init = await s.next(1);
  assert.equal(init.result.protocolVersion, '2024-11-05');
  assert.equal(init.result.serverInfo.name, 'flowledger');
  assert.ok(init.result.capabilities.tools);
  s.send({ jsonrpc: '2.0', method: 'notifications/initialized' });
  s.send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
  const list = await s.next(2); // second line is the list: the notification produced nothing
  assert.equal(list.id, 2);
  assert.deepEqual(list.result.tools.map((t) => t.name).sort(),
    ['flowledger_allocate', 'flowledger_diff', 'flowledger_explain', 'flowledger_headroom', 'flowledger_prove', 'flowledger_validate']);
  for (const t of list.result.tools) assert.equal(t.inputSchema.type, 'object');
  assert.equal(await s.close(), 0);
  assert.equal(s.err, '');
});

test('unknown protocol version falls back; ping; unknown method; bad json; bad shape', async () => {
  const s = session();
  s.send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '1999-01-01' } });
  assert.equal((await s.next(1)).result.protocolVersion, '2025-06-18');
  s.send({ jsonrpc: '2.0', id: 2, method: 'ping' });
  assert.deepEqual((await s.next(2)).result, {});
  s.send({ jsonrpc: '2.0', id: 3, method: 'nope' });
  assert.equal((await s.next(3)).error.code, -32601);
  s.raw('{not json\n');
  assert.equal((await s.next(4)).error.code, -32700);
  s.raw('[1,2]\n');
  assert.equal((await s.next(5)).error.code, -32600);
  s.send({ jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'zzz' } });
  assert.equal((await s.next(6)).error.code, -32602);
  await s.close();
});

test('one message split across chunks, two messages in one chunk', async () => {
  const s = session();
  const m = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' });
  s.raw(m.slice(0, 10)); await new Promise((r) => setTimeout(r, 30)); s.raw(m.slice(10) + '\n');
  assert.equal((await s.next(1)).id, 1);
  s.raw(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'ping' }) + '\n' + JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'ping' }) + '\n');
  assert.equal((await s.next(3)).id, 3);
  await s.close();
});

test('validate: good and bad graph', async () => {
  const s = session();
  s.send(call(1, 'flowledger_validate', { graph: example }));
  const good = JSON.parse(body(await s.next(1)));
  assert.equal(good.ok, true);
  const cyc = { nodes: [{ id: 'a', type: 'source', amount: '10' }, { id: 'b', type: 'bucket' }, { id: 'c', type: 'bucket' }],
    edges: [{ from: 'a', to: 'b', mode: 'remainder' }, { from: 'b', to: 'c', mode: 'remainder' }, { from: 'c', to: 'b', mode: 'remainder', id: 'back' }] };
  s.send(call(2, 'flowledger_validate', { graph: cyc }));
  const bad = JSON.parse(body(await s.next(2)));
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.some((e) => e.code === 'CYCLE'));
  s.send(call(3, 'flowledger_validate', { graph: '{nope' }));
  const junk = JSON.parse(body(await s.next(3)));
  assert.equal(junk.ok, false);
  assert.equal(junk.errors[0].code, 'BAD_JSON');
  await s.close();
});

test('allocate: example, overrides, amounts are strings above 2^53', async () => {
  const s = session();
  s.send(call(1, 'flowledger_allocate', { graph: example }));
  const r = JSON.parse(body(await s.next(1)));
  assert.equal(r.total, '50000000');
  assert.equal(r.sinks.premium, '20000000'); // cap, 2.8M spilled to cheap
  assert.equal(r.sinks.cheap, '18000000');
  const big = '123456789012345678901234567';
  s.send(call(2, 'flowledger_allocate', { graph: example, inputs: { budget: big } }));
  const text = body(await s.next(2));
  const rb = JSON.parse(text);
  assert.equal(rb.total, big);
  assert.equal(Object.values(rb.sinks).reduce((a, v) => a + BigInt(v), BigInt(rb.unallocated)), BigInt(big));
  assert.ok(!/:\s*\d{17,}[,\s}]/.test(text), 'no bare big number in output');
  await s.close();
});

test('allocate errors come back as isError, server keeps running', async () => {
  const s = session();
  s.send(call(1, 'flowledger_allocate', { graph: example, inputs: { budget: '1.5' } }));
  const e = await s.next(1);
  assert.equal(e.result.isError, true);
  assert.match(body(e), /^BAD_AMOUNT/);
  s.send(call(2, 'flowledger_allocate', {}));
  const m = await s.next(2);
  assert.equal(m.result.isError, true);
  assert.match(body(m), /BAD_INPUT/);
  s.send(call(3, 'flowledger_allocate', { graph: example }));
  assert.equal((await s.next(3)).result.isError, false);
  await s.close();
});

test('explain: plain English lines and totals', async () => {
  const s = session();
  s.send(call(1, 'flowledger_explain', { graph: example }));
  const t = body(await s.next(1));
  assert.match(t, /^1\. Run budget: /);
  assert.match(t, /Total: 500,000\.00/);
  assert.match(t, /Premium model receives 200,000\.00/);
  assert.match(t, /Unallocated: 0\.00/);
  await s.close();
});

test('diff: change per sink', async () => {
  const b = structuredClone(example);
  b.edges.find((e) => e.to === 'premium').bps = 3000;
  b.edges.find((e) => e.to === 'cheap').bps = 7000;
  const s = session();
  s.send(call(1, 'flowledger_diff', { graphA: example, graphB: b }));
  const d = JSON.parse(body(await s.next(1)));
  const row = Object.fromEntries(d.sinks.map((x) => [x.sink, x]));
  assert.equal(row.premium.a, '20000000');
  assert.equal(row.premium.b, '11400000'); // 30% of the 38M left after the 2M evals edge
  assert.equal(row.premium.change, '-8600000');
  assert.equal(row.cheap.change, '8600000');
  assert.equal(row.reserve.change, '0');
  assert.deepEqual(d.changedSinks.sort(), ['cheap', 'premium']);
  assert.equal(d.unallocated.change, '0');
  await s.close();
});

test('prove: holds, with a numeric equation', async () => {
  const s = session();
  s.send(call(1, 'flowledger_prove', { graph: example }));
  const p = JSON.parse(body(await s.next(1)));
  assert.equal(p.holds, true);
  assert.equal(p.total, '50000000');
  assert.equal(p.sinkSum, '50000000');
  assert.deepEqual(p.nodeProblems, []);
  assert.match(p.equation, /50000000 \(sinks\) \+ 0 \(unallocated\)/);
  await s.close();
});


test('headroom: ok, warn, over, and errors', async () => {
  const s = session();
  s.send(call(1, 'flowledger_headroom', { graph: example, spent: { premium: '16000000', cheap: '18000001', reserve: '0' } }));
  const h = JSON.parse(body(await s.next(1)));
  const row = Object.fromEntries(h.sinks.map((x) => [x.sink, x]));
  assert.equal(row.premium.status, 'warn'); // 16M of 20M = 8000 bps
  assert.equal(row.premium.usedBps, 8000);
  assert.equal(row.premium.remaining, '4000000');
  assert.equal(row.cheap.status, 'over');
  assert.equal(row.cheap.remaining, '-1');
  assert.equal(row.evals.status, 'ok');
  assert.deepEqual(h.overSinks, ['cheap']);
  s.send(call(2, 'flowledger_headroom', { graph: example, spent: { nope: '1' } }));
  const e = await s.next(2);
  assert.equal(e.result.isError, true);
  assert.match(body(e), /unknown sinks: nope/);
  s.send(call(3, 'flowledger_headroom', { graph: example, spent: { premium: '-5' } }));
  assert.equal((await s.next(3)).result.isError, true);
  await s.close();
});
