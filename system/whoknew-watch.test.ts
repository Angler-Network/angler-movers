import { createServer } from 'node:http';
import { describe, expect, it } from 'vitest';
import { listenLoopback } from '../packages/cli/src/testing/helpers.ts';
import { cleanEnv, dataDir, movers } from './support.ts';

const EXIT_WITHIN_MS = 20_000;

describe('movers whoknew watch with a key that Angler rejects', () => {
  it('names the key and exits with a failure code, with no poller or timer left running', async () => {
    const api = await listenLoopback(
      createServer((_, response) => {
        response.statusCode = 401;
        response.end('{}');
      }),
    );
    const env = cleanEnv({
      MOVERS_DATA_DIR: await dataDir(),
      DEMO_MODE: 'false',
      COINGECKO_API_KEY: 'cg-key',
      COINGECKO_PRO_BASE_URL: api.origin,
      LLM_API_KEY: 'llm-key',
      LLM_MODEL: 'test-model',
      ANGLER_API_KEY: 'rejected-key',
      ANGLER_API_BASE_URL: api.origin,
    });
    const startedAt = Date.now();

    const result = await movers(['whoknew', 'watch'], env).finally(api.close);

    expect(result.stderr).toContain(
      'movers: Angler rejected the key (HTTP 401). Check ANGLER_API_KEY.',
    );
    expect(result.code).toBe(1);
    expect(Date.now() - startedAt).toBeLessThan(EXIT_WITHIN_MS);
  });
});
