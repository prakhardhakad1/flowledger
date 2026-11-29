// End-to-end browser check. No dependencies.
// Run from the repo root:  node tests/e2e/run.mjs
// Serves the repo on 127.0.0.1 (random port), loads each app in headless Chrome or Edge with --dump-dom,
// and asserts the proof badge text. Set BROWSER=<path> to use another browser.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);
const root = path.resolve(import.meta.dirname, '..', '..');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };
const candidates = [process.env.BROWSER, 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean);
const browser = candidates.find((p) => fs.existsSync(p));
if (!browser) { console.error('No Chrome or Edge found. Set BROWSER=<path>.'); process.exit(2); }

const server = http.createServer((req, res) => {
  const file = path.join(root, decodeURIComponent(req.url.split('?')[0]));
  if (!file.startsWith(root)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;

const checks = [
  { name: 'fin-cascade', url: `/apps/fin-cascade/index.html`, must: [/Every paisa accounted for/, /<svg[^>]*role="group"/, /sankey-frame/] },
  { name: 'fin-cascade-planner', url: `/apps/fin-cascade/planner.html`, must: [/What changed/, /no changes/, /Exact: buckets/] },
  { name: 'fin-cascade-simulator', url: `/apps/fin-cascade/simulator.html`, must: [/all 12 months exact/, /<svg[^>]*role="group"/, /unlock-banner/, /<polyline/] },
  { name: 'fin-cascade-reports', url: `/apps/fin-cascade/reports.html`, must: [/Coin 1 of 100 went to/, /0 of 7 sent/] },
  { name: 'fin-cascade-settings', url: `/apps/fin-cascade/settings.html`, must: [/Number format/, /Example: .12,34,567/] },
  { name: 'agent-meter', url: `/apps/agent-meter/index.html`, must: [/\u2713 EXACT/, /<svg[^>]*viewBox/, /class="tank/] },
  { name: 'agent-meter-import', url: `/apps/agent-meter/index.html?sample=kiro-crew&tick=999`, must: [/would have hit the budget at task \d+ of 94/, /finished 94 of 94 tasks/, /\u2713 EXACT/, /1 problem/] },
  { name: 'agent-meter-policy', url: `/apps/agent-meter/policy.html`, must: [/credits saved/, /Policy is valid/, /<svg[^>]*role="group"/] },
  { name: 'agent-meter-history', url: `/apps/agent-meter/history.html`, must: [/B minus A/, /vs-col/, /<polyline/] },
  { name: 'agent-meter-reports', url: `/apps/agent-meter/reports.html`, must: [/\u2713 EXACT/, /Slice \d+ of 100/, /agent-meter\.routing-policy/] },
  { name: 'kirocrew-app', url: `/kirocrew-app/ui/guard.html`, must: [/HOLDS:/] },
];

let failed = 0;
for (const c of checks) {
  const prof = path.join(process.env.TEMP || '/tmp', `fl-e2e-${c.name}`);
  let dom = '';
  try {
    ({ stdout: dom } = await run(browser, ['--headless=new', '--disable-gpu', `--user-data-dir=${prof}`, '--window-size=1200,900', '--virtual-time-budget=6000', '--dump-dom', `http://127.0.0.1:${port}${c.url}`], { timeout: 90000, maxBuffer: 20 * 1024 * 1024 }));
  } catch (e) { dom = ''; console.log(`  ${c.name}: browser error ${e.message.split('\n')[0]}`); }
  if (process.env.E2E_DUMP === c.name) fs.writeFileSync(process.env.TEMP + "/e2e-dom.html", dom);
  const missing = c.must.filter((re) => !re.test(dom));
  const broken = /BROKEN|Check failed/.test(dom);
  const ok = dom.length > 0 && !missing.length && !broken;
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${c.name}${missing.length ? ' missing ' + missing.join(', ') : ''}${broken ? ' proof says BROKEN' : ''}`);
}
server.close();
process.exit(failed ? 1 : 0);
