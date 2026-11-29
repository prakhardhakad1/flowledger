// Writes the two sample usage logs. Synthetic, shaped like real sessions, deterministic.
// node apps/agent-meter/samples/make-samples.mjs
import fs from 'node:fs';
import path from 'node:path';
import { prng } from '../js/sim.js';

const dir = import.meta.dirname;
const price = { opus: [3, 15], sonnet: [3, 15], haiku: [0.15, 0.6], mid: [0.8, 4] }; // credits per 1M tokens
const credits = (tier, i, o) => ((i * price[tier][0] + o * price[tier][1]) / 1e6).toFixed(4);
const names = { opus: 'claude-opus-4', sonnet: 'claude-sonnet-4.5', haiku: 'claude-haiku-4.5', mid: 'claude-sonnet-4' };

function build(seed, start, plan) {
  const r = prng(seed), ri = (a, b) => a + Math.floor(r() * (b - a + 1));
  const rows = []; let t = Date.parse(start);
  for (const [n, agent, tier, inR, outR, gapS] of plan) {
    for (let k = 0; k < n; k++) {
      t += ri(gapS[0], gapS[1]) * 1000;
      const i = ri(...inR), o = ri(...outR);
      rows.push({ timestamp: new Date(t).toISOString().slice(0, 19) + 'Z', agent, model: names[tier], input_tokens: i, output_tokens: o, credits: credits(tier, i, o) });
    }
  }
  return rows;
}

// Kiro Crew multi-agent build: conductor plans, workers code, testers check, reviewers and a judge close it out.
const crew = [
  ...build('crew-a', '2026-11-28T18:00:00Z', [[8, 'conductor', 'mid', [8000, 30000], [900, 4000], [20, 90]]]),
  ...build('crew-b', '2026-11-28T19:00:00Z', [[30, 'worker-core', 'sonnet', [60000, 240000], [5000, 28000], [60, 400]], [16, 'worker-ui', 'sonnet', [50000, 200000], [4000, 22000], [60, 300]]]),
  ...build('crew-c', '2026-11-28T22:00:00Z', [[18, 'tester', 'mid', [20000, 110000], [1200, 7000], [30, 200]], [10, 'reviewer', 'mid', [20000, 90000], [2000, 9000], [40, 200]], [5, 'judge', 'sonnet', [60000, 140000], [3000, 8000], [60, 240]], [8, 'docs-writer', 'haiku', [4000, 18000], [600, 2800], [20, 120]]]),
];
// A real log has a bad row now and then: a tool timeout with no output count.
const csv = ['timestamp,agent,model,input_tokens,output_tokens,credits', ...crew.map((x, idx) => (idx === 41 ? `${x.timestamp},${x.agent},${x.model},${x.input_tokens},,` : `${x.timestamp},${x.agent},${x.model},${x.input_tokens},${x.output_tokens},${x.credits}`))];
fs.writeFileSync(path.join(dir, 'kiro-crew-build-session.csv'), csv.join('\n') + '\n');

// One coding agent over a working day: chat and agent mode in the morning, a long afternoon refactor, tests and PR review.
const day = [
  ...build('day-a', '2026-11-27T04:00:00Z', [[14, 'chat', 'mid', [4000, 30000], [500, 4000], [60, 900]], [10, 'autocomplete', 'haiku', [2000, 9000], [100, 700], [30, 300]]]),
  ...build('day-b', '2026-11-27T07:00:00Z', [[26, 'agent-mode', 'sonnet', [50000, 260000], [4000, 30000], [90, 700]], [14, 'test-runner', 'mid', [15000, 100000], [800, 6000], [60, 500]]]),
  ...build('day-c', '2026-11-27T11:00:00Z', [[10, 'pr-review', 'mid', [15000, 80000], [2000, 9000], [60, 400]], [8, 'commit-message', 'haiku', [3000, 12000], [200, 900], [30, 200]]]),
];
fs.writeFileSync(path.join(dir, 'coding-agent-day.json'), JSON.stringify(day, null, 1) + '\n');
console.log('crew rows', crew.length, 'day rows', day.length);
