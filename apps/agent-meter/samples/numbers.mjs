// Prints what each sample log does on the default policy. node apps/agent-meter/samples/numbers.mjs
import fs from 'node:fs';
import { parseLog, buildTasks, pricedDemand, suggestBudget, applyImport, verdict } from '../js/logimport.js';
import { parsePolicy } from '../js/policy.js';
import { presetPolicy } from '../js/presets.js';
import { runGoverned, runUngoverned, summarize } from '../js/sim.js';
import { fmtCredits } from '../js/units.js';

const P = parsePolicy(presetPolicy('solo')).policy, fmt = (v) => fmtCredits(v, 2);
for (const f of ['kiro-crew-build-session.csv', 'coding-agent-day.json']) {
  const res = parseLog(fs.readFileSync(new URL(f, import.meta.url), 'utf8'));
  const tasks = buildTasks(res.rows, P), demand = pricedDemand(tasks, P), budget = suggestBudget(demand);
  const pol = parsePolicy(applyImport(presetPolicy('solo'), { budget: String(budget), tasks })).policy;
  const fr = runGoverned(pol, tasks), un = runUngoverned(pol, tasks), s = summarize(pol, fr, un, tasks.length);
  const v = verdict({ frames: fr, sum: s, N: tasks.length, fmt, poolLabel: (id) => id });
  const logged = res.rows.reduce((a, r) => a + (r.credits ?? 0n), 0n);
  console.log(f, `rows ${res.rows.length}, skipped ${res.errors.map((e) => e.line)}, logged credits ${fmt(logged)}, priced ${fmt(demand)}, budget ${fmt(budget)}`);
  console.log('  ', v.before, v.capNote, v.after, `downgraded ${s.downgraded}, ungov completed ${s.ungovCompleted}`);
}
