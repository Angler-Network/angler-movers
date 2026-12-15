import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { run } from '../run.ts';

/** `movers <argv>` in this process: the exit code and everything it printed. */
export async function movers(...argv: string[]) {
  const out: string[] = [];
  const err: string[] = [];
  const code = await run(
    argv,
    { out: (t) => out.push(t), err: (t) => err.push(t) },
    new AbortController().signal,
  );
  return { code, out: out.join('\n'), err: err.join('\n') };
}

/** Starts `server` on a free port of the loopback address, and says where it is and how to stop it. */
export async function listenLoopback(server: Server) {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    async close() {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}
