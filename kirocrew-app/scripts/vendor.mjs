// Copies the core and the MCP server sources into kirocrew-app/vendor so the app directory is self-contained.
// Layout keeps `../../core/src` (used by the server) valid: vendor/core/src and vendor/mcp-server/src.
import { cpSync, rmSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const dest = join(root, 'kirocrew-app', 'vendor');
rmSync(dest, { recursive: true, force: true });
mkdirSync(dest, { recursive: true });
for (const [from, to] of [['packages/core/src', 'core/src'], ['packages/mcp-server/src', 'mcp-server/src']]) {
  cpSync(join(root, from), join(dest, to), { recursive: true });
}
console.log('vendored core and mcp-server into kirocrew-app/vendor');
