import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../../config.ts';
import { fixturesRoot, listFixtureIds } from '../../fixtures.ts';
import { buildFacts, formatUnits, sharePct, tokenPageUrl } from './facts.ts';
import { createFixtureChainSource } from './fixtures.ts';
import { createChainSource } from './index.ts';
import { TOP_HOLDERS } from './record.ts';
import { createRpc, RpcError, RpcUnavailableError } from './rpc.ts';
import { mintAccountResultSchema, type RawMint, rawMintSchema } from './schema.ts';

const MINT = '1'.repeat(32);
const EXPLORER = { url: 'https://explorer.example.com', tokenPath: '/token/' };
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
    holders: {
      status: 'ok',
      largest: {
        context,
        value: [
          { address: 'A', amount: '250000' },
          { address: 'B', amount: '150000' },
        ],
      },
    },
    ...overrides,
  };
}

describe('holder share math', () => {
  it('computes each share and the top share on integers', () => {
    const { holders } = buildFacts(MINT, rawMint(), EXPLORER);
    if (holders.status !== 'ok') throw new Error('holders expected');
    expect(holders.topHolders.value).toEqual([
      { address: 'A', amount: '0.25', sharePct: 25 },
      { address: 'B', amount: '0.15', sharePct: 15 },
    ]);
    expect(holders.topHoldersSharePct.value).toBe(40);
  });

  it('keeps precision on a supply above 2^53', () => {
    expect(sharePct('123456789012345678', '1000000000000000000')).toBe(12.3456);
  });

  it('returns null for a zero supply, not 0', () => {
    expect(sharePct('5', '0')).toBeNull();
  });
});

describe('units and links', () => {
  it('formats base units with BigInt', () => {
    expect(formatUnits('1000000', 6)).toBe('1');
    expect(formatUnits('1', 6)).toBe('0.000001');
    expect(formatUnits('6861485377345297', 6)).toBe('6861485377.345297');
    expect(formatUnits('42', 0)).toBe('42');
  });

  it('keeps the path of an explorer base and takes the token path from config', () => {
    expect(tokenPageUrl('https://x.example.com/explorer/', '/token/', MINT)).toBe(
      `https://x.example.com/explorer/token/${MINT}`,
    );
    expect(tokenPageUrl('https://x.example.com', 'tokens', MINT)).toBe(
      `https://x.example.com/tokens/${MINT}`,
    );
  });

  it('links every fact to the explorer page of the mint', () => {
    const facts = buildFacts(MINT, rawMint(), EXPLORER);
    if (facts.holders.status !== 'ok') throw new Error('holders expected');
    for (const fact of [
      facts.decimals,
      facts.supply,
      facts.mintAuthority,
      facts.holders.topHolders,
    ]) {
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

  it('carries the reason when holders are unavailable', () => {
    const raw = rawMint({ holders: { status: 'unavailable', reason: 'method not available' } });
    expect(buildFacts(MINT, raw, EXPLORER).holders).toEqual({
      status: 'unavailable',
      reason: 'method not available',
    });
  });
});

describe('schemas', () => {
  it('rejects amounts that BigInt would misread', () => {
    for (const bad of ['1.5', '0x10', '-1', '']) {
      const raw = rawMint({ account: accountResult(bad) as RawMint['account'] });
      expect(rawMintSchema.safeParse(raw).success, bad).toBe(false);
    }
    const raw = rawMint({
      holders: { status: 'ok', largest: { context, value: [{ address: 'A', amount: '1e3' }] } },
    });
    expect(rawMintSchema.safeParse(raw).success).toBe(false);
  });

  it('rejects a negative decimals value', () => {
    expect(
      rawMintSchema.safeParse(rawMint({ account: accountResult('1', -1) as RawMint['account'] }))
        .success,
    ).toBe(false);
  });
});

describe('solana fixtures (demo mode)', async () => {
  const root = fixturesRoot(loadConfig({ DEMO_MODE: 'true' }));
  const mints = await listFixtureIds(root, 'solana');

  it('has fixtures', () => {
    expect(mints.length).toBeGreaterThan(0);
  });

  it.each(mints)('%s parses and yields facts', async (mint) => {
    const raw = rawMintSchema.parse(
      JSON.parse(await readFile(join(root, 'solana', `${mint}.json`), 'utf8')),
    );
    const facts = await createChainSource(loadConfig({ DEMO_MODE: 'true' })).tokenFacts(mint);
    expect(facts.decimals.value).toBe(raw.account.value?.data.parsed.info.decimals);
    expect(facts.supply.value).toMatch(/^\d+(\.\d+)?$/);
    if (facts.holders.status === 'ok') {
      expect(facts.holders.topHolders.value.length).toBeLessThanOrEqual(TOP_HOLDERS);
    } else {
      expect(facts.holders.reason).not.toBe('');
    }
  });

  it('replays a recorded mint, holders included, through the fixture source', async () => {
    const root = await mkdtemp(join(tmpdir(), 'solana-fixtures-'));
    try {
      await mkdir(join(root, 'solana'));
      await writeFile(join(root, 'solana', `${MINT}.json`), JSON.stringify(rawMint()));
      await writeFile(join(root, 'solana', `${'2'.repeat(32)}.json`), '{not json');
      const source = createFixtureChainSource(EXPLORER, root);
      const facts = await source.tokenFacts(MINT);
      if (facts.holders.status !== 'ok') throw new Error('holders expected');
      expect(facts.holders.topHoldersSharePct.value).toBe(40);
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

  function stubRpc(accounts: number, mintValue: unknown = accountResult().value) {
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
      if (methodOf(init) === 'getTokenLargestAccounts') {
        const value = Array.from({ length: accounts }, (_, i) => ({
          address: `acc${i}`,
          amount: '1',
        }));
        return envelope({ context, value });
      }
      return envelope({ context, value: mintValue });
    });
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
  }

  it('calls two RPC methods and trims holders to the top ten', async () => {
    const fetchMock = stubRpc(20);
    const facts = await createChainSource(loadConfig(LIVE_ENV)).tokenFacts(MINT);
    const methods = fetchMock.mock.calls.map(([, init]) => methodOf(init));
    expect(methods).toEqual(['getAccountInfo', 'getTokenLargestAccounts']);
    if (facts.holders.status !== 'ok') throw new Error('holders expected');
    expect(facts.holders.topHolders.value).toHaveLength(TOP_HOLDERS);
  });

  it('rejects an account that is not a mint', async () => {
    stubRpc(1, null);
    await expect(createChainSource(loadConfig(LIVE_ENV)).tokenFacts(MINT)).rejects.toThrow(
      'not a mint',
    );
  });

  it('records holders as unavailable when the node refuses the method', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init: RequestInit) =>
        methodOf(init) === 'getTokenLargestAccounts'
          ? new Response('{}', { status: 429 })
          : envelope({ context, value: accountResult().value }),
      ),
    );
    const facts = await createChainSource(loadConfig(LIVE_ENV)).tokenFacts(MINT);
    expect(facts.supply.value).toBe('1');
    expect(facts.holders.status).toBe('unavailable');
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
      expect(error).toBeInstanceOf(RpcError);
      expect(String(error)).not.toContain('key-in-url');
    });
  });
});
