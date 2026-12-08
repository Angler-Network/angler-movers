import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../../config.ts';
import { fixturesRoot, listFixtureIds } from '../../fixtures.ts';
import { SchemaError } from '../../http.ts';
import {
  coingeckoSource,
  createCoingeckoSource,
  InvalidIdError,
  liveTransport,
  recordTopHolders,
} from './index.ts';
import { topHoldersSchema } from './schemas.ts';

const demo = loadConfig({});
const live = loadConfig({
  DEMO_MODE: 'false',
  COINGECKO_API_KEY: 'key-that-must-not-leak',
  COINGECKO_TOP_HOLDERS: '7',
  LLM_BASE_URL: 'https://llm.example.com/v1',
  LLM_API_KEY: 'x',
  LLM_MODEL: 'x',
});

const response = (percentage: unknown) => ({
  data: {
    id: 'solana_x',
    type: 'top_holder',
    attributes: {
      last_updated_at: '2026-05-28T03:21:51.545Z',
      holders: [{ rank: 1, address: 'a', percentage }],
    },
  },
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('top holders', () => {
  it('reads the recorded response and cites the token page', async () => {
    const [mint] = await listFixtureIds(`${fixturesRoot(demo)}/coingecko`, 'top_holders');
    if (!mint) throw new Error('no top-holders fixture');
    const result = await coingeckoSource(demo).topHolders(mint);
    expect(result.data.data.attributes.holders[0]?.percentage).toBeTypeOf('number');
    expect(result.pageUrl).toBe(
      `${demo.coingecko.terminalUrl}/${demo.coingecko.network}/tokens/${mint}`,
    );
    expect(result.endpoint).toBe(
      `/onchain/networks/solana/tokens/${mint}/top_holders?holders=${demo.coingecko.topHolders}`,
    );
  });

  it('asks the route for the configured number of holders, with the key in a header', async () => {
    const fetchMock = vi.fn(async () => Response.json(response('12.5')));
    vi.stubGlobal('fetch', fetchMock);
    const source = createCoingeckoSource(live, liveTransport(live));
    await source.topHolders('1'.repeat(32));
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain(`/tokens/${'1'.repeat(32)}/top_holders?holders=7`);
    expect(url).not.toContain('key-that-must-not-leak');
    expect(init.headers).toMatchObject({ 'x-cg-pro-api-key': 'key-that-must-not-leak' });
  });

  it('rejects a mint that would change the route', async () => {
    await expect(coingeckoSource(demo).topHolders('../x')).rejects.toBeInstanceOf(InvalidIdError);
  });

  it('turns the percentage string into a number and refuses a share outside 0 to 100', () => {
    expect(topHoldersSchema.parse(response('31.0041')).data.attributes.holders[0]?.percentage).toBe(
      31.0041,
    );
    for (const bad of ['', 'n/a', '120', '-1', null]) {
      expect(topHoldersSchema.safeParse(response(bad)).success, String(bad)).toBe(false);
    }
  });

  it('fails a live response that does not match the schema', async () => {
    vi.stubGlobal('fetch', async () => Response.json({ data: { attributes: {} } }));
    const source = createCoingeckoSource(live, liveTransport(live));
    await expect(source.topHolders('1'.repeat(32))).rejects.toBeInstanceOf(SchemaError);
  });

  it('records the parsed response under the path the fixture source reads', async () => {
    const [mint] = await listFixtureIds(`${fixturesRoot(demo)}/coingecko`, 'top_holders');
    if (!mint) throw new Error('no top-holders fixture');
    const files = await recordTopHolders(coingeckoSource(demo), mint);
    expect(files.map((file) => file.path)).toEqual([`top_holders/${mint}.json`]);
    expect(topHoldersSchema.safeParse(files[0]?.json).success).toBe(true);
  });
});
