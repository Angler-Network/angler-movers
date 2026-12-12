import 'server-only';

/**
 * The MCP adapter runs as TypeScript source outside the bundle, as core does (see core.ts): the web
 * view serves its read-only tools over HTTP.
 */
const mcp: typeof import('@angler-movers/cli/src/adapters/mcp/index.ts') = await import(
  /* turbopackIgnore: true */ '@angler-movers/cli/src/adapters/mcp/index.ts'
);

export const { answerMcpHttp, createReadOnlyMcpServer } = mcp;
