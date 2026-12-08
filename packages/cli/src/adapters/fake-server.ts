import { createServer, type IncomingMessage } from 'node:http';

import { listenLoopback } from '../testing.ts';

export type Posted = { url: string; body: Record<string, unknown> };
export type Reply = { status: number; body: unknown };

async function readBody(request: IncomingMessage): Promise<string> {
  let raw = '';
  for await (const chunk of request) raw += chunk;
  return raw;
}

/**
 * A local HTTP server in place of Telegram and Discord: it keeps every JSON post and answers with the
 * current `reply()`. Plain http is allowed for the loopback address only, which is where this listens.
 */
export async function fakeChannelServer(
  reply: () => Reply = () => ({ status: 200, body: { ok: true } }),
) {
  const posted: Posted[] = [];
  const server = createServer(async (request, response) => {
    const raw = await readBody(request);
    posted.push({
      url: request.url ?? '',
      body: (raw ? JSON.parse(raw) : {}) as Record<string, unknown>,
    });
    const { status, body } = reply();
    response.writeHead(status, { 'content-type': 'application/json' });
    response.end(JSON.stringify(body));
  });
  return { posted, ...(await listenLoopback(server)) };
}
