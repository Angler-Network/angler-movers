import { readFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

export type ApiRequest = { method: string; path: string; headers: IncomingMessage['headers'] };

type Handler = (url: URL, body: string) => Promise<unknown>;

class NotFound extends Error {}

const ONCHAIN = '/onchain/networks/solana';

/**
 * The outside APIs a live run calls, on one local server: Coingecko, Angler (REST), a Solana RPC node
 * and an OpenAI-compatible model. Coingecko, Angler and the RPC answer from the recorded files of
 * `fixtures`; the model writes a note from the first price change of the evidence it is sent. A route
 * with no recorded file answers 404, as the live API does for something it does not have.
 */
export async function fakeApis(fixtures: string) {
  const requests: ApiRequest[] = [];
  const read = async (relative: string): Promise<unknown> => {
    try {
      return JSON.parse(await readFile(`${fixtures}/${relative}`, 'utf8'));
    } catch {
      throw new NotFound(relative);
    }
  };

  const coingecko: [RegExp, (m: RegExpExecArray, q: URLSearchParams) => string][] = [
    [/^\/coins\/markets$/, (_, q) => `coingecko/markets/${q.get('category')}.json`],
    [/^\/search$/, (_, q) => `coingecko/search/${q.get('query')?.toLowerCase()}.json`],
    [/^\/coins\/([^/]+)$/, (m) => `coingecko/coins/${m[1]}.json`],
    [
      new RegExp(`^${ONCHAIN}/trending_pools$`),
      (_, q) => `coingecko/trending_pools/${q.get('duration')}.json`,
    ],
    [new RegExp(`^${ONCHAIN}/tokens/([^/]+)$`), (m) => `coingecko/tokens/${m[1]}.json`],
    [new RegExp(`^${ONCHAIN}/tokens/([^/]+)/info$`), (m) => `coingecko/token_info/${m[1]}.json`],
    [new RegExp(`^${ONCHAIN}/tokens/([^/]+)/pools$`), (m) => `coingecko/token_pools/${m[1]}.json`],
    [
      new RegExp(`^${ONCHAIN}/tokens/([^/]+)/top_holders$`),
      (m) => `coingecko/top_holders/${m[1]}.json`,
    ],
    [
      new RegExp(`^${ONCHAIN}/pools/([^/]+)/ohlcv/([^/]+)$`),
      (m, q) => `coingecko/ohlcv/${m[1]}.${m[2]}.${q.get('aggregate')}.json`,
    ],
    [
      new RegExp(`^${ONCHAIN}/pools/([^/]+)/trades$`),
      (m, q) =>
        `coingecko/trades/${m[1]}${q.has('trade_volume_in_usd_greater_than') ? '.large' : ''}.json`,
    ],
  ];

  const handlers = new Map<string, Handler>([
    [
      '/v1/news',
      async (url) => {
        const symbol = url.searchParams.get('coin') ?? '';
        return read(`angler/${symbol}.json`).catch(() => ({ items: null }));
      },
    ],
    [
      '/rpc',
      async (_, body) => {
        const { params } = JSON.parse(body) as { params: [string] };
        const { account } = (await read(`solana/${params[0]}.json`)) as { account: unknown };
        return { jsonrpc: '2.0', id: 1, result: account };
      },
    ],
    [
      '/llm/chat/completions',
      async (_, body) => {
        const { messages } = JSON.parse(body) as { messages: { role: string; content: string }[] };
        const input = JSON.parse(messages.find((m) => m.role === 'user')?.content ?? '{}') as {
          move: { symbol: string };
          evidence: { id: string; kind: string }[];
        };
        const id = input.evidence.find((item) => item.kind === 'price_change')?.id ?? 'e1';
        const draft = {
          headline: `${input.move.symbol} moved {${id}}`,
          sentences: [{ text: `The change over the window was {${id}}.`, evidence: [id] }],
        };
        return {
          choices: [
            {
              index: 0,
              finish_reason: 'stop',
              message: { role: 'assistant', content: JSON.stringify(draft) },
            },
          ],
        };
      },
    ],
  ]);

  async function payloadFor(url: URL, body: string): Promise<unknown> {
    const handler = handlers.get(url.pathname);
    if (handler) return handler(url, body);
    for (const [pattern, file] of coingecko) {
      const match = pattern.exec(url.pathname);
      if (match) return read(file(match, url.searchParams));
    }
    throw new NotFound(url.pathname);
  }

  async function answer(request: IncomingMessage, response: ServerResponse): Promise<void> {
    let body = '';
    for await (const chunk of request) body += chunk;
    const url = new URL(request.url ?? '/', 'http://fake.local');
    requests.push({ method: request.method ?? '', path: url.pathname, headers: request.headers });
    try {
      const payload = await payloadFor(url, body);
      response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(payload));
    } catch (error) {
      const missing = error instanceof NotFound;
      response
        .writeHead(missing ? 404 : 500, { 'content-type': 'application/json' })
        .end(missing ? '{}' : JSON.stringify({ error: String(error) }));
    }
  }

  const server = createServer((request, response) => void answer(request, response));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  const origin = `http://127.0.0.1:${port}`;
  return {
    requests,
    origin,
    async close() {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}
