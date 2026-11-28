// Minimal JSON-RPC 2.0 dispatcher for MCP over stdio. Pure: no I/O here.
export const SUPPORTED = ['2025-06-18', '2025-03-26', '2024-11-05'];
export const MAX_LINE = 5 * 1024 * 1024;

const ok = (id, result) => ({ jsonrpc: '2.0', id, result });
const fail = (id, code, message) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });

/**
 * @param {{serverInfo:{name:string,version:string}, tools:Array<{name:string,description:string,inputSchema:object,run:(args:object)=>string}>}} cfg
 * @returns {(line:string)=>object|null} handleLine: one input line -> response object, or null for notifications
 */
export function createServer(cfg) {
  const byName = new Map(cfg.tools.map((t) => [t.name, t]));
  return function handleLine(line) {
    if (line.length > MAX_LINE) return fail(null, -32600, 'Message too large');
    let msg;
    try { msg = JSON.parse(line); } catch { return fail(null, -32700, 'Parse error'); }
    if (!msg || typeof msg !== 'object' || Array.isArray(msg) || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
      return fail(msg && msg.id, -32600, 'Invalid Request');
    }
    const isNote = !('id' in msg);
    const id = msg.id;
    const params = msg.params && typeof msg.params === 'object' ? msg.params : {};
    switch (msg.method) {
      case 'initialize': {
        const v = SUPPORTED.includes(params.protocolVersion) ? params.protocolVersion : SUPPORTED[0];
        return ok(id, { protocolVersion: v, capabilities: { tools: { listChanged: false } }, serverInfo: cfg.serverInfo });
      }
      case 'ping': return isNote ? null : ok(id, {});
      case 'tools/list':
        return ok(id, { tools: cfg.tools.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) });
      case 'tools/call': {
        const tool = byName.get(params.name);
        if (!tool) return fail(id, -32602, `Unknown tool: ${String(params.name)}`);
        try {
          const text = tool.run(params.arguments && typeof params.arguments === 'object' ? params.arguments : {});
          return ok(id, { content: [{ type: 'text', text }], isError: false });
        } catch (e) {
          const text = e && e.code ? `${e.code}: ${e.message}` : `ERROR: ${e && e.message ? e.message : String(e)}`;
          return ok(id, { content: [{ type: 'text', text }], isError: true });
        }
      }
      default:
        if (isNote) return null; // notifications (e.g. notifications/initialized) get no reply
        return fail(id, -32601, `Method not found: ${msg.method}`);
    }
  };
}
