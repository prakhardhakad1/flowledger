// Counts non-blank lines per area. Run: node docs/loc.mjs
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';

const walk = (d) => readdirSync(d).flatMap((n) => {
  const p = join(d, n);
  if (n === 'node_modules' || n === '.git' || n === 'docs' || n === 'scripts' || n === 'vendor') return [];
  return statSync(p).isDirectory() ? walk(p) : [p];
});
const loc = (dirs, exts, skip = (p) => false) => {
  let n = 0;
  for (const d of dirs) for (const f of walk(d)) {
    if (!exts.includes(extname(f)) || skip(f)) continue;
    n += readFileSync(f, 'utf8').split('\n').filter((l) => l.trim()).length;
  }
  return n;
};
const isTest = (p) => /[\\/]test[\\/]/.test(p);
const code = ['.js', '.mjs'], web = ['.js', '.css', '.html'];
const rows = [
  ['Shared core (packages/core/src)', loc(['packages/core/src'], code)],
  ['Shared core tests (packages/core/test)', loc(['packages/core/test'], code)],
  ['MCP server (packages/mcp-server/src)', loc(['packages/mcp-server/src'], code)],
  ['Fin Cascade app (js, css, html)', loc(['apps/fin-cascade'], web, isTest)],
  ['Agent Meter app (js, css, html)', loc(['apps/agent-meter'], web, isTest)],
  ['Budget Guard app (ui)', loc(['kirocrew-app/ui'], web)],
];
const shared = rows[0][1];
console.log('| Area | Lines |\n|---|---:|');
for (const [a, n] of rows) console.log(`| ${a} | ${n} |`);
const apps = rows[3][1] + rows[4][1];
console.log(`\nShared core ${shared} vs app-specific (two apps) ${apps}`);
