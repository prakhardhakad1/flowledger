// Dev tool: screenshot pages and collect console errors with headless Chrome. No dependencies.
// node site/shoot.mjs [--mobile] [--theme=dark|light] [--out=dir] [--w=1440] [--h=3000] page1.html page2.html ...
// Serves the PARENT of the repo so the site lives at /flowledger/ like GitHub Pages. Mobile uses an iframe harness.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';

const repo = path.resolve(import.meta.dirname, '..');
const parent = path.dirname(repo), name = path.basename(repo);
const args = process.argv.slice(2);
const opt = (k, d) => (args.find((a) => a.startsWith(`--${k}=`)) ?? `--${k}=${d}`).split('=')[1];
const mobile = args.includes('--mobile'), real = args.includes('--real');
const theme = opt('theme', 'dark'), out = path.resolve(opt('out', path.join(repo, 'docs/screenshots/site')));
const W = Number(opt('w', mobile ? 390 : 1440)), H = Number(opt('h', mobile ? 3200 : 2600)), wait = Number(opt('wait', 6000));
const pages = args.filter((a) => !a.startsWith('--'));
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };
const browser = ['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'].find((p) => fs.existsSync(p));

const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/__frame') {
    res.writeHead(200, { 'content-type': 'text/html' });
    return res.end(`<!doctype html><body style="margin:0;background:#888"><iframe src="${u.searchParams.get('src')}" style="width:${W}px;height:${H}px;border:0;display:block"></iframe>`);
  }
  let file = path.join(parent, decodeURIComponent(u.pathname));
  if (file.endsWith(path.sep)) file += 'index.html';
  if (!file.startsWith(parent)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (e, d) => {
    if (e) { if (!/favicon/.test(u.pathname)) console.log('  404', u.pathname); res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream' }); res.end(d);
  });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
fs.mkdirSync(out, { recursive: true });

let bad = 0;
for (const p of pages) {
  const slug = p.replace(/[\\/?&=]+/g, '-').replace(/\.html$/, '') || 'index';
  const target = `http://127.0.0.1:${port}/${name}/${p}${p.includes('?') ? '&' : '?'}theme=${theme}${real ? '' : '&still=1'}`;
  const shot = path.join(out, `${slug}-${mobile ? '390' : 'desktop'}-${theme}.png`);
  const url = mobile ? `http://127.0.0.1:${port}/__frame?src=${encodeURIComponent(`/${name}/${p}${p.includes('?') ? '&' : '?'}theme=${theme}${real ? '' : '&still=1'}`)}` : target;
  const prof = path.join(process.env.TEMP || '.', `fl-shoot-${process.pid}`);
  const flags = ['--headless=new', '--disable-gpu', '--no-first-run', `--user-data-dir=${prof}`, `--window-size=${mobile ? 520 : W},${H}`, real ? `--timeout=${wait}` : `--virtual-time-budget=${wait}`, '--hide-scrollbars', '--enable-logging=stderr', '--v=0', `--screenshot=${shot}`, url];
  const log = await new Promise((r) => execFile(browser, flags, { timeout: 60000, maxBuffer: 1 << 24 }, (e, so, se) => r(`${so}\n${se}`)));
  const errs = log.split('\n').filter((l) => /CONSOLE/.test(l) && /(error|Uncaught|Failed|refused)/i.test(l));
  const rel = path.relative(repo, shot);
  console.log(`${errs.length ? 'ERR ' : 'ok  '} ${p} -> ${rel}${fs.existsSync(shot) ? '' : ' (NO SHOT)'}`);
  errs.forEach((l) => console.log('   ', l.slice(l.indexOf('CONSOLE')).slice(0, 240)));
  bad += errs.length + (fs.existsSync(shot) ? 0 : 1);
  fs.rmSync(prof, { recursive: true, force: true });
}
server.close();
process.exit(bad ? 1 : 0);
