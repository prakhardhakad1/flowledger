// Manual stdio session: prints each request and the server's reply. Usage: node packages/mcp-server/scripts/transcript.mjs
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';

const server = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'server.js');
const graph = { nodes: [{ id: 's', type: 'source', amount: '100' }, { id: 'a', type: 'sink' }, { id: 'b', type: 'sink' }],
  edges: [{ from: 's', to: 'a', mode: 'percent', bps: 3333 }, { from: 's', to: 'b', mode: 'remainder' }] };
const reqs = [
  { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'manual', version: '0' } } },
  { jsonrpc: '2.0', method: 'notifications/initialized' },
  { jsonrpc: '2.0', id: 2, method: 'tools/list' },
  { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'flowledger_prove', arguments: { graph } } },
];
const p = spawn(process.execPath, [server], { stdio: ['pipe', 'pipe', 'inherit'] });
let out = '';
p.stdout.on('data', (d) => { out += d; });
p.on('close', () => {
  const replies = out.trim().split('\n');
  let i = 0;
  for (const r of reqs) {
    console.log('--> ' + JSON.stringify(r));
    if ('id' in r) { const line = replies[i++]; console.log('<-- ' + (line.length > 420 ? line.slice(0, 420) + ' ...(cut)' : line)); } else console.log('(notification, no reply)');
  }
});
for (const r of reqs) p.stdin.write(JSON.stringify(r) + '\n');
p.stdin.end();
