import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { registerMoveTools } from './move-tools.ts';
import type { StoreToolContext } from './store-context.ts';
import { registerWhoKnewTools } from './who-knew-tools.ts';

/**
 * The tools that read the stored notes. `live` adds what may call outside services or write: a
 * news id with no note is analysed by `who_knew`, and the older tool names stay as aliases. Without
 * it the tools only read the store, as the public HTTP endpoint needs.
 */
export function registerStoreTools(
  server: McpServer,
  context: StoreToolContext,
  { live }: { live: boolean },
): void {
  registerMoveTools(server, context, live);
  registerWhoKnewTools(server, context, live);
}
