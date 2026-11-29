import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseLog, mapAgents, buildTasks, pricedDemand, suggestBudget, applyImport, serializeTasks, deserializeTasks, verdict, MAX_ROWS } from '../js/logimport.js';
import { parsePolicy } from '../js/policy.js';
import { presetPolicy } from '../js/presets.js';
import { makeRecord, evaluate } from '../js/runs.js';
import { genTasks, runGoverned, runUngoverned, summarize } from '../js/sim.js';
import { fmtCredits } from '../js/units.js';

const P = parsePolicy(presetPolicy('solo')).policy;
const sample = (f) => fs.readFileSync(new URL('../samples/' + f, import.meta.url), 'utf8');
const HEAD = 'timestamp,agent,model,input_tokens,output_tokens,credits\n';

test('csv: good rows parse, bad rows carry their real line number', () => {
  const r = parseLog(HEAD + '2026-01-01T00:00:00Z,coder,m,1000,200,0.5\n\nx,coder,m,abc,5,\nx,,m,1,1,\nx,coder,m,10,20,1.2.3\nx,coder,m,1\nx,coder,m,7,8,\n');
  assert.deepEqual(r.rows.map((x) => x.line), [2, 8]);
  assert.deepEqual(r.errors.map((e) => e.line), [4, 5, 6, 7]);
  assert.match(r.errors[0].message, /input_tokens/);
  assert.equal(r.rows[0].credits, 500000n);
  assert.equal(r.rows[1].credits, null);
});

test('csv: header aliases, quotes, BOM, comments, CRLF', () => {
  const r = parseLog('\uFEFF# exported\r\nTime,Role,Model,Prompt Tokens,Completion Tokens\r\n1,"code, v2",m,5,6\r\n');
  assert.equal(r.rows.length, 1);
  assert.equal(r.rows[0].agent, 'code, v2');
  assert.equal(r.rows[0].inTokens, 5n);
  assert.equal(r.rows[0].line, 3);
});

test('csv: missing columns are one clear error on the header line', () => {
  const r = parseLog('a,b\n1,2\n');
  assert.equal(r.rows.length, 0);
  assert.equal(r.errors.length, 1);
  assert.match(r.errors[0].message, /agent, input_tokens, output_tokens/);
});

test('json: array form, item numbers, junk items', () => {
  const r = parseLog(JSON.stringify([{ agent: 'tester', input_tokens: 10, output_tokens: 2, credits: 0.25 }, 5, { agent: 'x', input_tokens: -1, output_tokens: 1 }, { agent: 'ok', input_tokens: '3', output_tokens: '4' }]));
  assert.deepEqual(r.rows.map((x) => x.line), [1, 4]);
  assert.deepEqual(r.errors.map((e) => e.line), [2, 3]);
  assert.equal(r.rows[0].credits, 250000n);
});

test('never throws on garbage', () => {
  for (const bad of [undefined, null, 42, '', '   ', '[', '[1,2', '{"a":1}', '\u0000\u0001', 'a'.repeat(3_000_000)]) {
    const r = parseLog(bad);
    assert.equal(r.rows.length, 0);
    assert.ok(r.errors.length >= 1);
  }
});

test('rows past the limit are counted, not read', () => {
  const body = Array.from({ length: MAX_ROWS + 5 }, () => 'coder,1,1').join('\n');
  const r = parseLog('agent,input_tokens,output_tokens\n' + body);
  assert.equal(r.rows.length, MAX_ROWS);
  assert.equal(r.dropped, 5);
});

test('agents map by name, then keyword, then slack pool', () => {
  const m = mapAgents(['Coder', 'conductor', 'tester', 'code-reviewer', 'docs-writer', 'zzz'], P);
  const at = (a) => m.get(a);
  assert.deepEqual([at('Coder').poolId, at('Coder').how], ['coder', 'name']);
  assert.equal(at('conductor').poolId, 'orchestrator');
  assert.equal(at('tester').poolId, 'verifier');
  assert.equal(at('code-reviewer').poolId, 'reviewer');
  assert.equal(at('docs-writer').poolId, 'fallback');
  assert.deepEqual([at('zzz').poolId, at('zzz').how], [P.slackTo, 'fallback']);
});

test('both sample logs parse and map every agent by name or keyword', () => {
  const csv = parseLog(sample('kiro-crew-build-session.csv')), json = parseLog(sample('coding-agent-day.json'));
  assert.equal(csv.rows.length, 94);
  assert.deepEqual(csv.errors.map((e) => e.line), [43]); // the one timeout row, header is line 1
  assert.ok(json.rows.length > 60 && !json.errors.length);
  for (const r of [csv, json]) assert.ok([...mapAgents(r.rows.map((x) => x.agent), P).values()].every((v) => v.how !== 'fallback'));
});

test('replay: the governor finishes a run that would have hit the budget, and the proof holds', () => {
  const rows = parseLog(sample('kiro-crew-build-session.csv')).rows;
  const tasks = buildTasks(rows, P);
  const budget = suggestBudget(pricedDemand(tasks, P));
  const obj = applyImport(presetPolicy('solo'), { budget: String(budget), tasks });
  const pol = parsePolicy(obj).policy;
  assert.ok(pol, 'scaled policy validates');
  assert.equal(pol.budget, budget);
  const f = runGoverned(pol, tasks), u = runUngoverned(pol, tasks), s = summarize(pol, f, u, tasks.length);
  assert.ok(f.every((x) => x.proof.ok));
  assert.ok(s.ungovStoppedAt > 0, 'without the governor the run stops');
  assert.ok(s.completed > s.ungovCompleted, 'with it more tasks finish');
  assert.ok(f[tasks.length].spentTotal <= pol.budget);
  const v = verdict({ frames: f, sum: s, N: tasks.length, fmt: (x) => fmtCredits(x, 2), poolLabel: (id) => id });
  assert.match(v.before, /would have hit the budget at task \d+ of 94/);
  assert.match(v.after, /finished \d+ of 94 tasks/);
});

test('caps scale with the budget, other fields stay', () => {
  const o = applyImport(presetPolicy('solo'), { budget: '16000000', tasks: [] });
  assert.equal(o.pools.find((p) => p.id === 'coder').cap, '7500000');
  assert.equal(o.pools.find((p) => p.id === 'reviewer').cap, null);
  assert.equal(o.run.tasks, 10);
});

test('an imported run saves to history and replays identically', () => {
  const tasks = buildTasks(parseLog(sample('coding-agent-day.json')).rows, P);
  const budget = suggestBudget(pricedDemand(tasks, P));
  const ser = serializeTasks(tasks);
  const rec = JSON.parse(JSON.stringify(makeRecord(applyImport(presetPolicy('solo'), { budget: String(budget), tasks }), 'kiroween', 1, 'Log', ser)));
  const a = evaluate(rec), b = evaluate(rec);
  assert.equal(a.N, tasks.length);
  assert.equal(a.sum.governedSpent, b.sum.governedSpent);
  assert.ok(a.proofOk);
  assert.deepEqual(deserializeTasks(ser, P).map((t) => t.inTokens), tasks.map((t) => t.inTokens));
  assert.equal(evaluate({ ...rec, tasks: [{ nonsense: 1 }] }), null);
  // seeded records are untouched
  assert.equal(evaluate(makeRecord(presetPolicy('solo'), 'abc', 1)).N, genTasks(P, 'abc').length);
});
