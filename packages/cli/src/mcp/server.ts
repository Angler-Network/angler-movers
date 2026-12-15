import {
  type Config,
  createNoteStore,
  createWhoKnew,
  type Pipeline,
  type WhoKnew,
} from '@angler-movers/core';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { secretsOf } from '../errors.ts';
import { CLI_VERSION } from '../version.ts';
import type { StoreToolContext } from './store-context.ts';
import { registerStoreTools } from './store-tools.ts';
import { registerTools } from './tools.ts';

const SERVER_NAME = 'angler-movers';
const UNKNOWN_COMMIT = 'unknown';

/**
 * The version an MCP client reads: the commit the server was built from, as `/api/openapi.json` and
 * `/api/health` give it, so the three agree; the package version where no commit is known.
 */
export const serverVersion = (config: Pick<Config, 'commit'>): string =>
  config.commit === UNKNOWN_COMMIT ? CLI_VERSION : config.commit;

export function createMcpServer(
  config: Config,
  pipeline: Pipeline,
  whoKnew: WhoKnew,
  warn: (message: string) => void,
): McpServer {
  const server = new McpServer({ name: SERVER_NAME, version: serverVersion(config) });
  registerTools(server, { config, pipeline, whoKnew, secrets: secretsOf(config), warn });
  return server;
}

/**
 * Serves over stdin and stdout until the client disconnects or `signal` aborts. Stdout carries the
 * protocol only, so nothing else may write to it.
 */
export async function serveStdio(server: McpServer, signal: AbortSignal): Promise<void> {
  const closed = new Promise<void>((resolve) => {
    server.server.onclose = resolve;
  });
  const close = () => void server.close();
  signal.addEventListener('abort', close, { once: true });
  process.stdin.once('end', close);
  await server.connect(new StdioServerTransport());
  await closed;
}

/**
 * The tools that read the stored notes only, for the public HTTP endpoint: no tool calls CoinGecko,
 * Angler, Solana or the model, and none writes.
 */
export function createReadOnlyMcpServer(
  config: Config,
  /** The move notes as the caller shows them; the stored notes when absent. */
  moves: StoreToolContext['moves'] | undefined,
  warn: (message: string) => void,
): McpServer {
  const server = new McpServer({ name: SERVER_NAME, version: serverVersion(config) });
  registerStoreTools(
    server,
    {
      config,
      moves: moves ?? createNoteStore(config, warn),
      whoKnew: createWhoKnew(config, undefined, warn),
      secrets: secretsOf(config),
    },
    { live: false },
  );
  return server;
}

/**
 * Answers one HTTP request of the Streamable HTTP transport, stateless: a server and a transport
 * for each request, the answer as JSON, no session to keep between requests.
 */
export async function answerMcpHttp(request: Request, server: McpServer): Promise<Response> {
  // No session id generator: the stateless mode of the transport.
  const transport = new WebStandardStreamableHTTPServerTransport({ enableJsonResponse: true });
  await server.connect(transport);
  try {
    return await transport.handleRequest(request);
  } finally {
    await server.close();
  }
}
