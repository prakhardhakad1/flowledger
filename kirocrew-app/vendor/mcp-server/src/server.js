#!/usr/bin/env node
// FlowLedger MCP server: JSON-RPC 2.0 over stdio, one JSON message per line.
import { createServer } from './rpc.js';
import { tools } from './tools.js';

const handle = createServer({ serverInfo: { name: 'flowledger', version: '1.0.0' }, tools });
let buf = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  buf += chunk;
  let i;
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i).trim();
    buf = buf.slice(i + 1);
    if (line) send(line);
  }
  if (buf.length > 5 * 1024 * 1024) { // no newline within the limit: refuse and drop
    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Message too large' } }) + '\n');
    buf = '';
  }
});
process.stdin.on('end', () => { if (buf.trim()) send(buf.trim()); });
function send(line) {
  let res;
  try { res = handle(line); } catch (e) {
    process.stderr.write(`internal error: ${e && e.stack}\n`);
    res = { jsonrpc: '2.0', id: null, error: { code: -32603, message: 'Internal error' } };
  }
  if (res) process.stdout.write(JSON.stringify(res) + '\n');
}
