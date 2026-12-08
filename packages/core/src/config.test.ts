import { describe, expect, it } from 'vitest';
import { ConfigError, loadConfig } from './config.ts';

describe('loadConfig', () => {
  it('runs in demo mode with an empty environment', () => {
    const config = loadConfig({});
    expect(config.demoMode).toBe(true);
    expect(config.coingecko.keyHeader).toBe('x-cg-pro-api-key');
  });

  it('refuses live mode without the keys it needs, and names them without values', () => {
    expect(() => loadConfig({ DEMO_MODE: 'false', LLM_API_KEY: 'secret-value' })).toThrow(
      new ConfigError('DEMO_MODE=false needs: COINGECKO_API_KEY, LLM_BASE_URL, LLM_MODEL'),
    );
  });
});
