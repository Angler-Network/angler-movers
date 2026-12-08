import { mkdir, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../config.ts';
import { fixturesRoot } from '../fixtures.ts';
import { HttpError } from '../http.ts';
import { readManifest } from '../manifest.ts';
import type { Move } from '../model.ts';
import type { NoteModel } from '../note/provider.ts';
import type { ApiNewsPage } from '../sources/angler/schema.ts';
import { coingeckoSource } from '../sources/coingecko/index.ts';
import { type Rpc, RpcError } from '../sources/solana/index.ts';
import { NothingRecordedError, recordFixtures } from './run.ts';
import { createStaging } from './staging.ts';
import { type LiveSources, recordMove } from './token.ts';

/** The committed set stands in for the live APIs: its responses are the ones a recording reads. */
const committed = loadConfig({});
const { tokens } = await readManifest(fixturesRoot(committed));
const [demoToken] = tokens;
if (!demoToken) throw new Error('the fixture manifest lists no token');

const NOW = new Date();
const WALLET = 'W'.repeat(44);
const grounded: NoteModel = {
  draft: async () => ({
    headline: 'The token moved {e1}',
    sentences: [{ text: 'The change was {e1}.', evidence: ['e1'] }],
  }),
};
const ungrounded: NoteModel = {
  draft: async () => ({
    headline: 'The token rose 5%',
    sentences: [{ text: 'It rose.', evidence: ['e1'] }],
  }),
};

const freshNews: ApiNewsPage = {
  items: [
    {
      id: 1,
      url: 'https://news.example.com/a',
      title: 'A headline',
      coins: [],
      importance_score: 50,
      published_at: new Date(NOW.getTime() - 3_600_000).toISOString(),
    },
  ],
};

const rpc: Rpc = async (method, _params, schema) => {
  const results: Record<string, unknown> = {
    getAccountInfo: {
      context: { slot: 1 },
      value: {
        data: {
          parsed: {
            type: 'mint',
            info: { decimals: 6, supply: '1000000', mintAuthority: null, freezeAuthority: null },
          },
        },
      },
    },
    getTransaction: { transaction: { message: { accountKeys: [{ pubkey: WALLET }] } } },
    getTokenAccountsByOwner: {
      value: tokens.map(({ mint }) => ({
        account: { data: { parsed: { info: { mint, tokenAmount: { amount: '5' } } } } },
      })),
    },
  };
  return schema.parse(results[method]);
};

function liveSources(overrides: Partial<LiveSources> = {}): LiveSources {
  return { coingecko: coingeckoSource(committed), news: async () => freshNews, rpc, ...overrides };
}

const dirs: string[] = [];
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

async function staged(env: Record<string, string> = {}) {
  const parent = await mkdtemp(join(tmpdir(), 'recorder-flow-'));
  dirs.push(parent);
  const root = join(parent, 'fixtures');
  await mkdir(root);
  const staging = await createStaging(root);
  const dataDir = join(parent, 'data');
  const config = loadConfig({
    DEMO_MODE: 'true',
    MOVERS_FIXTURES_DIR: staging,
    MOVERS_DATA_DIR: dataDir,
    MOVE_THRESHOLD_PCT: '0.001',
    RECORDER_MAX_MOVES: '100',
    RECORDER_TOKEN_COUNT: '1',
    ...env,
  });
  return { config, staging };
}

async function filesUnder(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true });
  return entries.filter((e) => e.isFile()).map((e) => join(e.parentPath, e.name));
}

const options = (model: NoteModel | undefined = grounded) => ({
  now: NOW,
  onchainProvider: 'coingecko' as const,
  model,
  warn: () => {},
});

const demoMove: Move = {
  token: { symbol: demoToken.symbol, name: demoToken.symbol, mint: demoToken.mint },
  trigger: 'followed',
  changePct: 10,
  window: '24h',
  detectedAt: NOW.toISOString(),
};

describe('recordFixtures', () => {
  it('records a token with its news, draft and Solana facts, and a wallet that holds it', async () => {
    const { config, staging } = await staged();
    const manifest = await recordFixtures(config, liveSources(), options());

    expect(manifest.tokens.length).toBeGreaterThan(0);
    expect(manifest.wallet).toBe(WALLET);
    const files = (await filesUnder(staging)).map((file) => file.slice(staging.length + 1));
    for (const { symbol, mint } of manifest.tokens) {
      expect(files).toContain(`angler/${symbol.toUpperCase()}.json`);
      expect(files).toContain(`llm/${mint}.json`);
      expect(files).toContain(`solana/${mint}.json`);
    }
    expect(files).toContain(`solana/wallets/${WALLET}.json`);
    expect(files).toContain('manifest.json');
  });

  it('skips a swap the RPC refuses and finds the wallet from the next one', async () => {
    const { config } = await staged();
    let refused = false;
    const flaky: Rpc = async (method, params, schema) => {
      if (method === 'getTransaction' && !refused) {
        refused = true;
        throw new RpcError('getTransaction: refused');
      }
      return rpc(method, params, schema);
    };
    const warnings: string[] = [];
    const manifest = await recordFixtures(config, liveSources({ rpc: flaky }), {
      ...options(),
      warn: (message) => warnings.push(message),
    });
    expect(manifest.wallet).toBe(WALLET);
    expect(warnings).toContain('wallet: a swap was skipped (RpcError)');
  });

  it('throws when no move is over the threshold, and records no token', async () => {
    const { config } = await staged({ MOVE_THRESHOLD_PCT: '1000000' });
    await expect(recordFixtures(config, liveSources(), options())).rejects.toThrow(
      NothingRecordedError,
    );
  });

  it('stops at once when Angler refuses the key, instead of skipping every move', async () => {
    const { config } = await staged();
    const news = vi.fn(async () => {
      throw new HttpError(401, '/v1/news');
    });
    await expect(recordFixtures(config, liveSources({ news }), options())).rejects.toThrow(
      HttpError,
    );
    expect(news).toHaveBeenCalledTimes(1);
  });

  it('reads the news of at most RECORDER_MAX_MOVES moves', async () => {
    const { config } = await staged({ RECORDER_MAX_MOVES: '2' });
    const news = vi.fn(async () => freshNews);
    await expect(
      recordFixtures(config, liveSources({ news }), options(ungrounded)),
    ).rejects.toThrow(NothingRecordedError);
    expect(news).toHaveBeenCalledTimes(2);
  });
});

describe('recordMove', () => {
  it('removes every file of a token whose draft fails the grounding check', async () => {
    const { config, staging } = await staged();
    const outcome = await recordMove(
      config,
      liveSources(),
      demoMove,
      freshNews,
      NOW,
      ungrounded,
      () => {},
    );
    expect(outcome).toEqual({ recorded: false, reason: 'no grounded draft' });
    expect(await filesUnder(staging)).toEqual([]);
  });

  it('removes every file of a token when a step after the first write fails', async () => {
    const { config, staging } = await staged();
    const failing: NoteModel = {
      draft: async () => {
        throw new Error('model down');
      },
    };
    const outcome = await recordMove(
      config,
      liveSources(),
      demoMove,
      freshNews,
      NOW,
      failing,
      () => {},
    );
    expect(outcome).toMatchObject({ recorded: false, reason: 'Error: model down' });
    expect(await filesUnder(staging)).toEqual([]);
  });

  it('records a token with no news and writes no news file', async () => {
    const { config, staging } = await staged();
    const outcome = await recordMove(
      config,
      liveSources(),
      demoMove,
      undefined,
      NOW,
      grounded,
      () => {},
    );
    expect(outcome).toEqual({ recorded: true });
    const files = await filesUnder(staging);
    expect(files.some((file) => file.includes('/angler/'))).toBe(false);
    expect(files.some((file) => file.includes('/llm/'))).toBe(true);
  });
});
