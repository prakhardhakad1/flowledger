// Fails if core source imports from apps/* or from a bare package (zero deps).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');
const bad = [];
function walk(d) {
  for (const n of readdirSync(d)) {
    const p = join(d, n);
    if (statSync(p).isDirectory()) walk(p);
    else if (p.endsWith('.js')) check(p);
  }
}
function check(p) {
  const text = readFileSync(p, 'utf8');
  const re = /(?:import|export)[^'"]*?from\s*['"]([^'"]+)['"]|import\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
  for (const m of text.matchAll(re)) {
    const spec = m[1] || m[2];
    if (!spec.startsWith('./') && !spec.startsWith('../')) bad.push(`${p}: bare import "${spec}"`);
    else if (/(^|\/)apps(\/|$)/.test(spec)) bad.push(`${p}: imports apps "${spec}"`);
  }
}
walk(root);
if (bad.length) { console.error(bad.join('\n')); process.exit(1); }
console.log('boundary ok');
