import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../../config/config.ts';
import { failureLine } from '../../util/net/failure.ts';
import { ResponseTooLargeError, UnreachableError } from '../../util/net/http.ts';
import { createChainSource } from './index.ts';
import { createFixtureChainSource } from './recording/fixtures.ts';
import { createRpc, RpcError, RpcUnavailableError } from './rpc.ts';
import { mintAccountResultSchema, type RawMint, rawMintSchema } from './schema.ts';
import { buildFacts, explorerPageUrl, formatUnits } from './tokens/facts.ts';

const MINT = '1'.repeat(32);
const EXPLORER = {
  url: 'https://explorer.example.com',
  tokenPath: '/token/',
  accountPath: '/account/',
};
const RPC_URL = 'https://rpc.example.com/key-in-url';
const LIVE_ENV = {
  DEMO_MODE: 'false',
  COINGECKO_API_KEY: 'cg-test',
  LLM_BASE_URL: 'https://llm.example.com/v1',
  LLM_API_KEY: 'llm-test',
  LLM_MODEL: 'test-model',
  SOLANA_RPC_URL: RPC_URL,
  SOLANA_EXPLORER_URL: EXPLORER.url,
};

afterEach(() => {
  vi.unstubAllGlobals();
});

const context = { slot: 1 };

function accountResult(supply = '1000000', decimals = 6) {
  return {
    context,
    value: {
      data: {
        parsed: {
          type: 'mint',
          info: { decimals, supply, mintAuthority: null, freezeAuthority: 'F' },
        },
      },
    },
  };
}

function rawMint(overrides: Partial<RawMint> = {}): RawMint {
  return {
    fetchedAt: '2026-12-07T10:00:00.000Z',
    account: accountResult() as RawMint['account'],
    ...overrides,
  };
}

describe('units and links', () => {
  it('formats base units with BigInt', () => {
    expect(formatUnits('1000000', 6)).toBe('1');
    expect(formatUnits('1', 6)).toBe('0.000001');
    expect(formatUnits('6861485377345297', 6)).toBe('6861485377.345297');
    expect(formatUnits('42', 0)).toBe('42');
  });

  it('keeps the path of an explorer base and takes the token path from config', () => {
    expect(explorerPageUrl('https://x.example.com/explorer/', '/token/', MINT)).toBe(
      `https://x.example.com/explorer/token/${MINT}`,
    );
    expect(explorerPageUrl('https://x.example.com', 'tokens', MINT)).toBe(
      `https://x.example.com/tokens/${MINT}`,
    );
  });

  it('links every fact to the explorer page of the mint', () => {
    const facts = buildFacts(MINT, rawMint(), EXPLORER);
    for (const fact of [facts.decimals, facts.supply, facts.mintAuthority, facts.freezeAuthority]) {
      expect(fact.source.provider).toBe('solana');
      expect(fact.source.url).toBe(`${EXPLORER.url}/token/${MINT}`);
    }
  });

  it('reports supply and authorities from the mint account', () => {
    const facts = buildFacts(MINT, rawMint(), EXPLORER);
    expect(facts.supply.value).toBe('1');
    expect(facts.decimals.value).toBe(6);
    expect(facts.mintAuthority.value).toBeNull();
    expect(facts.freezeAuthority.value).toBe('F');
  });
});

describe('schemas', () => {
  it('rejects amounts that BigInt would misread', () => {
    for (const bad of ['1.5', '0x10', '-1', '']) {
      const raw = rawMint({ account: accountResult(bad) as RawMint['account'] });
      expect(rawMintSchema.safeParse(raw).success, bad).toBe(false);
    }
  });
});

describe('solana fixtures (demo mode)', () => {
  it('replays a recorded mint through the fixture source', async () => {
    const root = await mkdtemp(join(tmpdir(), 'solana-fixtures-'));
    try {
      await mkdir(join(root, 'solana'));
      await writeFile(join(root, 'solana', `${MINT}.json`), JSON.stringify(rawMint()));
      await writeFile(join(root, 'solana', `${'2'.repeat(32)}.json`), '{not json');
      const source = createFixtureChainSource(EXPLORER, root);
      const facts = await source.tokenFacts(MINT);
      expect(facts.supply.value).toBe('1');
      await expect(source.tokenFacts('3'.repeat(32))).rejects.toThrow('No fixture recorded');
      await expect(source.tokenFacts('2'.repeat(32))).rejects.toThrow('not valid JSON');
    } finally {
      await rm(root, { recursive: true });
    }
  });

  it('rejects a mint that is not base58 before touching the disk', async () => {
    const source = createChainSource(loadConfig({ DEMO_MODE: 'true' }));
    await expect(source.tokenFacts('../config')).rejects.toThrow();
  });
});

describe('solana live mode', () => {
  const envelope = (result: unknown) => Response.json({ jsonrpc: '2.0', id: 1, result });
  const methodOf = (init: RequestInit) =>
    (JSON.parse(init.body as string) as { method: string }).method;

  function stubRpc(mintValue: unknown = accountResult().value) {
    const fetchMock = vi.fn(async (_url: string, _init: RequestInit) =>
      envelope({ context, value: mintValue }),
    );
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
  }

  it('reads the mint account with one RPC call', async () => {
    const fetchMock = stubRpc();
    const facts = await createChainSource(loadConfig(LIVE_ENV)).tokenFacts(MINT);
    const methods = fetchMock.mock.calls.map(([, init]) => methodOf(init));
    expect(methods).toEqual(['getAccountInfo']);
    expect(facts.supply.value).toBe('1');
  });

  it('rejects an account that is not a mint', async () => {
    stubRpc(null);
    await expect(createChainSource(loadConfig(LIVE_ENV)).tokenFacts(MINT)).rejects.toThrow(
      'not a mint',
    );
  });

  describe('a rate-limited read', () => {
    it('is sent once more after the wait, and the second answer counts', async () => {
      const fetcher = vi
        .fn()
        .mockResolvedValueOnce(new Response('slow down', { status: 429 }))
        .mockResolvedValueOnce(Response.json({ jsonrpc: '2.0', id: 1, result: accountResult() }));
      vi.stubGlobal('fetch', fetcher);
      const rpc = createRpc(RPC_URL, 5_000, undefined, 1);
      await expect(rpc('getAccountInfo', [MINT], mintAccountResultSchema)).resolves.toBeDefined();
      expect(fetcher).toHaveBeenCalledTimes(2);
    });

    it('fails as unavailable when the second try is limited too, and without a wait it tries once', async () => {
      const fetcher = vi.fn(async () => new Response('slow down', { status: 429 }));
      vi.stubGlobal('fetch', fetcher);
      const retried = createRpc(RPC_URL, 5_000, undefined, 1);
      await expect(
        retried('getAccountInfo', [MINT], mintAccountResultSchema),
      ).rejects.toBeInstanceOf(RpcUnavailableError);
      expect(fetcher).toHaveBeenCalledTimes(2);
      fetcher.mockClear();
      await expect(
        createRpc(RPC_URL, 5_000)('getAccountInfo', [MINT], mintAccountResultSchema),
      ).rejects.toBeInstanceOf(RpcUnavailableError);
      expect(fetcher).toHaveBeenCalledTimes(1);
    });
  });

  describe('RPC failures never show the URL', () => {
    const rpc = () => createRpc(RPC_URL, 5_000);
    const call = () => rpc()('getAccountInfo', [MINT], mintAccountResultSchema);

    async function failure(): Promise<Error> {
      const error = await call().catch((e: unknown) => e);
      expect(error).toBeInstanceOf(Error);
      return error as Error;
    }

    it('on a node error, and keeps its code', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () =>
          Response.json({ jsonrpc: '2.0', id: 1, error: { code: -32602, message: 'boom' } }),
        ),
      );
      const error = await failure();
      expect(error).toBeInstanceOf(RpcError);
      expect((error as RpcError).code).toBe(-32602);
      expect(String(error)).not.toContain('key-in-url');
    });

    it.each([-32005, -32010])('maps code %i to a keyed-RPC hint', async (code) => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => Response.json({ jsonrpc: '2.0', id: 1, error: { code, message: 'x' } })),
      );
      const error = await failure();
      expect(error).toBeInstanceOf(RpcUnavailableError);
      expect(error.message).toContain('keyed SOLANA_RPC_URL');
      expect(error.message).not.toContain('key-in-url');
    });

    it('stops reading an answer larger than the limit, long before its end', async () => {
      const chunk = new TextEncoder().encode('x'.repeat(1_000));
      let pulled = 0;
      const body = new ReadableStream<Uint8Array>({
        pull(controller) {
          pulled += 1;
          controller.enqueue(chunk);
        },
      });
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => new Response(body)),
      );
      const limited = createRpc(RPC_URL, 5_000, 10_000);
      const error = await limited('getAccountInfo', [MINT], mintAccountResultSchema).catch(
        (e: unknown) => e,
      );
      expect(error).toBeInstanceOf(ResponseTooLargeError);
      expect(pulled).toBeLessThan(20);
    });

    it('on HTTP 429', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => new Response('{}', { status: 429 })),
      );
      const error = await failure();
      expect(error).toBeInstanceOf(RpcUnavailableError);
      expect(error.message).not.toContain('key-in-url');
    });

    it('when fetch rejects with a message that holds the URL', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => {
          throw new TypeError(`fetch failed for ${RPC_URL}`);
        }),
      );
      const error = await failure();
      expect(error).toBeInstanceOf(UnreachableError);
      expect(failureLine(error)).toBe('Solana RPC could not be reached. Check SOLANA_RPC_URL.');
      expect(String(error)).not.toContain('key-in-url');
    });
  });
});
