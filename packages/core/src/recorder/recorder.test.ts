import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { loadConfig } from '../config.ts';
import { HttpError } from '../http.ts';
import { manifestSchema } from '../manifest.ts';
import { createPacer } from './pace.ts';
import { createStaging, restoreInterrupted, swapIn, writeJson } from './staging.ts';
import { onchainProvider, recordingTransport } from './transport.ts';

const transportFor = (config: ReturnType<typeof loadConfig>) =>
  recordingTransport(config, createPacer(config.recorder));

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

describe('fixture swap failure', () => {
  it('keeps the old set when the staged directory is missing', async () => {
    const parent = await tempDir();
    const root = join(parent, 'fixtures');
    await mkdir(root, { recursive: true });
    await writeFile(join(root, 'kept.json'), '{}');

    await expect(swapIn(root, join(parent, 'fixtures.staging-none'))).rejects.toThrow();

    expect(await readdir(root)).toEqual(['kept.json']);
    expect((await readdir(parent)).sort()).toEqual(['fixtures']);
  });
});

describe('interrupted swap', () => {
  it('puts the old set back when a signal came between the two renames', async () => {
    const parent = await tempDir();
    const root = join(parent, 'fixtures');
    const staging = join(parent, 'fixtures.staging-x');
    await mkdir(`${staging}.previous`);
    await writeFile(join(`${staging}.previous`, 'kept.json'), '{}');

    restoreInterrupted(root, staging);

    expect(await readdir(root)).toEqual(['kept.json']);
  });

  it('leaves a complete fixtures directory alone', async () => {
    const parent = await tempDir();
    const root = join(parent, 'fixtures');
    const staging = join(parent, 'fixtures.staging-x');
    await mkdir(root);
    await writeFile(join(root, 'new.json'), '{}');
    await mkdir(`${staging}.previous`);

    restoreInterrupted(root, staging);

    expect(await readdir(root)).toEqual(['new.json']);
  });
});

describe('pacer', () => {
  const settings = loadConfig({
    RECORDER_REQUEST_DELAY_MS: '0',
    RECORDER_RETRY_WAIT_MS: '0',
  }).recorder;

  it('runs one task at a time, in order', async () => {
    const pace = createPacer(settings);
    const log: string[] = [];
    const task = (name: string) => async () => {
      log.push(`start ${name}`);
      await new Promise((resolve) => setTimeout(resolve, 5));
      log.push(`end ${name}`);
    };
    await Promise.all([pace(task('a')), pace(task('b'))]);
    expect(log).toEqual(['start a', 'end a', 'start b', 'end b']);
  });

  it('retries a task that fails with HTTP 429 once, and passes any other error on at once', async () => {
    const pace = createPacer(settings);
    let calls = 0;
    const flaky = async () => {
      calls += 1;
      if (calls === 1) throw new HttpError(429, '/news');
      return 'ok';
    };
    expect(await pace(flaky)).toBe('ok');
    const unauthorized = vi.fn(async () => {
      throw new HttpError(401, '/news');
    });
    await expect(pace(unauthorized)).rejects.toThrow(HttpError);
    expect(unauthorized).toHaveBeenCalledTimes(1);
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
    const transport = transportFor(config);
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
    await transportFor(config)(request('/onchain/networks/solana/trending_pools'));

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${config.coingecko.baseUrl}/onchain/networks/solana/trending_pools?a=1`);
    expect((init.headers as Record<string, string>)['x-cg-demo-api-key']).toBe('cg-test');
    expect(onchainProvider(config)).toBe('coingecko');
  });

  it('waits and retries on HTTP 429, then fails after the retry limit', async () => {
    const limited = () => new Response('slow down', { status: 429 });
    const fetchMock = stubFetch([limited(), limited(), Response.json({ ok: true })]);
    const transport = transportFor(loadConfig({ ...env, RECORDER_MAX_RETRIES: '2' }));
    expect(await transport(request('/coins/a'))).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(3);

    const always = vi.fn(async () => limited());
    vi.stubGlobal('fetch', always);
    const retries = loadConfig({ ...env, RECORDER_MAX_RETRIES: '2' }).recorder.maxRetries;
    await expect(
      transportFor(loadConfig({ ...env, RECORDER_MAX_RETRIES: '2' }))(request('/coins/b')),
    ).rejects.toThrow('429');
    expect(always).toHaveBeenCalledTimes(retries + 1);
  });

  it('asks once for a route within a run', async () => {
    const fetchMock = stubFetch([]);
    const transport = transportFor(loadConfig(env));
    await Promise.all([transport(request('/coins/a')), transport(request('/coins/a'))]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('refuses a keyless run on the pro tier', () => {
    expect(() => transportFor(loadConfig({ COINGECKO_API_TIER: 'pro' }))).toThrow('demo');
  });
});
