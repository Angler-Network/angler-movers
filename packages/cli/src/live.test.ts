import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fixturesRoot, loadConfig, readManifest } from '@angler-movers/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type ApiRequest, fakeApis } from './fake-apis.ts';
import { run } from './run.ts';

const fixtures = fixturesRoot(loadConfig({}));
const [recorded] = (await readManifest(fixtures)).tokens;
if (!recorded) throw new Error('the fixture manifest lists no token');

/** SOLANA_RPC_URL takes a public host name only, so this one is redirected to the fake in `fetch`. */
const RPC_URL = 'https://rpc.example.com/key-in-the-url';
const KEYS = { coingecko: 'cg-live-key', angler: 'angler-live-key', llm: 'llm-live-key' };

describe('movers in live mode, against fakes of the outside APIs', () => {
  let apis: Awaited<ReturnType<typeof fakeApis>>;
  let dataDir: string;

  beforeEach(async () => {
    apis = await fakeApis(fixtures);
    dataDir = await mkdtemp(join(tmpdir(), 'movers-live-'));
    vi.stubEnv('DEMO_MODE', 'false');
    vi.stubEnv('MOVERS_DATA_DIR', dataDir);
    vi.stubEnv('COINGECKO_API_KEY', KEYS.coingecko);
    vi.stubEnv('COINGECKO_PRO_BASE_URL', apis.origin);
    vi.stubEnv('ANGLER_API_KEY', KEYS.angler);
    vi.stubEnv('ANGLER_API_BASE_URL', apis.origin);
    vi.stubEnv('SOLANA_RPC_URL', RPC_URL);
    // The suite-wide guard in `vitest.setup.ts` still rejects any other host.
    const guarded = globalThis.fetch;
    vi.stubGlobal('fetch', (input: Parameters<typeof fetch>[0], init?: RequestInit) =>
      guarded(String(input) === RPC_URL ? `${apis.origin}/rpc` : input, init),
    );
    vi.stubEnv('LLM_BASE_URL', `${apis.origin}/llm`);
    vi.stubEnv('LLM_API_KEY', KEYS.llm);
    vi.stubEnv('LLM_MODEL', 'test-model');
  });
  afterEach(async () => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    await apis.close();
    await rm(dataDir, { recursive: true, force: true });
  });

  async function movers(...argv: string[]) {
    const out: string[] = [];
    const err: string[] = [];
    const code = await run(
      argv,
      { out: (t) => out.push(t), err: (t) => err.push(t) },
      new AbortController().signal,
    );
    return { code, out: out.join('\n'), err: err.join('\n') };
  }

  const called = (prefix: string) => apis.requests.filter((r) => r.path.startsWith(prefix));
  const header = (request: ApiRequest, name: string) => request.headers[name];

  it('explains a token from live reads of every source, authenticating each call', async () => {
    const result = await movers('explain', recorded.mint);

    expect(result.code, result.err).toBe(0);
    expect(result.out).toContain('](https://');
    expect(result.out).toContain('Powered by CoinGecko API');
    expect(result.out).not.toContain('demo mode');

    const coingecko = apis.requests.filter((r) => /^\/(coins|search|onchain)/.test(r.path));
    expect(coingecko.length).toBeGreaterThan(0);
    for (const request of coingecko) {
      expect(header(request, 'x-cg-pro-api-key')).toBe(KEYS.coingecko);
    }
    const news = called('/v1/news');
    expect(news.length).toBeGreaterThan(0);
    for (const request of news) {
      expect(header(request, 'authorization')).toBe(`Bearer ${KEYS.angler}`);
    }
    expect(called('/rpc').length).toBeGreaterThan(0);
    expect(called('/llm/chat/completions')).toHaveLength(1);
  });
});
