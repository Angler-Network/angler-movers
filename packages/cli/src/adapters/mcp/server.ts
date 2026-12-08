import type { Config, Pipeline, WhoKnew } from '@angler-movers/core';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { secretsOf } from '../../errors.ts';
import { CLI_VERSION } from '../../version.ts';
import { registerTools } from './tools.ts';

const SERVER_NAME = 'angler-movers';

export function createMcpServer(
  config: Config,
  pipeline: Pipeline,
  whoKnew: WhoKnew,
  warn: (message: string) => void,
): McpServer {
  const server = new McpServer({ name: SERVER_NAME, version: CLI_VERSION });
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
