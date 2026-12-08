import { type Config, createWhoKnew, type Pipeline } from '@angler-movers/core';
import { createMcpServer, serveStdio } from '../adapters/mcp/index.ts';

/** Never writes through `io.out`: stdout belongs to the protocol. Logs go to `warn` (stderr). */
export function mcp(
  config: Config,
  pipeline: Pipeline,
  warn: (message: string) => void,
  signal: AbortSignal,
): Promise<void> {
  return serveStdio(
    createMcpServer(config, pipeline, createWhoKnew(config, undefined, warn), warn),
    signal,
  );
}
