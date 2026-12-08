import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { loadConfig } from '../config.ts';
import { manifestSchema } from '../manifest.ts';
import { createStaging, swapIn, writeJson } from './staging.ts';
import { onchainProvider, recordingTransport } from './transport.ts';

const dirs: string[] = [];
async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'recorder-test-'));
  dirs.push(dir);
  return dir;
}

afterEach(async () => {
  vi.unstubAllGlobals();
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('fixture swap', () => {
  it('replaces the whole old set with the staged one', async () => {
    const parent = await tempDir();
    const root = join(parent, 'fixtures');
    await mkdir(join(root, 'old'), { recursive: true });
    await writeFile(join(root, 'old', 'a.json'), '{}');
    const staging = await createStaging(root);
    await writeJson(staging, 'new/b.json', { ok: true });

    await swapIn(root, staging);

    expect(await readdir(root)).toEqual(['new']);
    expect(JSON.parse(await readFile(join(root, 'new', 'b.json'), 'utf8'))).toEqual({ ok: true });
    expect(await readdir(parent)).toEqual(['fixtures']);
  });

  it('refuses to write outside the staging directory', async () => {
    const staging = await tempDir();
    await expect(writeJson(staging, '../escape.json', {})).rejects.toThrow('outside');
  });
});

describe('manifest', () => {
  it('needs at least one token with a valid mint', () => {
    const base = { recordedAt: '2026-12-08T10:00:00.000Z', onchainProvider: 'coingecko' };
    expect(manifestSchema.safeParse({ ...base, tokens: [] }).success).toBe(false);
    const bad = { symbol: 'ABC', mint: 'not-a-mint', coingeckoId: null };
    expect(manifestSchema.safeParse({ ...base, tokens: [bad] }).success).toBe(false);
  });
});

describe('recording transport', () => {
  const request = (path: string) => ({
    path,
    query: { a: 1 },
    schema: z.object({ ok: z.boolean() }),
    fixture: 'x.json',
  });
  const env = {
    RECORDER_REQUEST_DELAY_MS: '0',
    RECORDER_RETRY_WAIT_MS: '0',
    COINGECKO_API_TIER: 'demo',
  };

  function stubFetch(responses: Response[]) {
    const fetchMock = vi.fn(async () => responses.shift() ?? Response.json({ ok: true }));
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
  }

  it('without a key reads onchain routes from GeckoTerminal and sends no key', async () => {
    const fetchMock = stubFetch([]);
    const config = loadConfig(env);
    const transport = recordingTransport(config);
    await transport(request('/onchain/networks/solana/trending_pools'));
    await transport(request('/coins/markets'));

    const [onchain, markets] = fetchMock.mock.calls.map(
      (call) => (call as unknown as [string, RequestInit])[0],
    );
    expect(onchain).toBe(
      `${config.recorder.geckoTerminalApiUrl}/networks/solana/trending_pools?a=1`,
    );
    expect(markets).toBe(`${config.coingecko.baseUrl}/coins/markets?a=1`);
    expect(onchainProvider(config)).toBe('geckoterminal');
    for (const call of fetchMock.mock.calls) {
      const headers = (call as unknown as [string, RequestInit])[1].headers as Record<
        string,
        string
      >;
      expect(Object.keys(headers).join()).not.toMatch(/api-key/);
    }
  });

  it('with a key reads every route from Coingecko with the key header', async () => {
    const fetchMock = stubFetch([]);
    const config = loadConfig({ ...env, COINGECKO_API_KEY: 'cg-test' });
    await recordingTransport(config)(request('/onchain/networks/solana/trending_pools'));

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${config.coingecko.baseUrl}/onchain/networks/solana/trending_pools?a=1`);
    expect((init.headers as Record<string, string>)['x-cg-demo-api-key']).toBe('cg-test');
    expect(onchainProvider(config)).toBe('coingecko');
  });

  it('waits and retries on HTTP 429, then fails after the retry limit', async () => {
    const limited = () => new Response('slow down', { status: 429 });
    const fetchMock = stubFetch([limited(), limited(), Response.json({ ok: true })]);
    const transport = recordingTransport(loadConfig(env));
    expect(await transport(request('/coins/a'))).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(3);

    const always = vi.fn(async () => limited());
    vi.stubGlobal('fetch', always);
    const retries = loadConfig({ ...env, RECORDER_MAX_RETRIES: '2' }).recorder.maxRetries;
    await expect(
      recordingTransport(loadConfig({ ...env, RECORDER_MAX_RETRIES: '2' }))(request('/coins/b')),
    ).rejects.toThrow('429');
    expect(always).toHaveBeenCalledTimes(retries + 1);
  });

  it('asks once for a route within a run', async () => {
    const fetchMock = stubFetch([]);
    const transport = recordingTransport(loadConfig(env));
    await Promise.all([transport(request('/coins/a')), transport(request('/coins/a'))]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('refuses a keyless run on the pro tier', () => {
    expect(() => recordingTransport(loadConfig({ COINGECKO_API_TIER: 'pro' }))).toThrow('demo');
  });
});
