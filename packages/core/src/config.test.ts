import { describe, expect, it } from 'vitest';
import { ConfigError, loadConfig } from './config.ts';

describe('loadConfig', () => {
  it('treats blank variables as unset, so a blanked .env line keeps the default', () => {
    const config = loadConfig({
      DEMO_MODE: '',
      LLM_BASE_URL: ' ',
      MOVE_THRESHOLD_PCT: '',
      COINGECKO_API_TIER: '',
      COINGECKO_API_KEY: '   ',
    });
    expect(config.demoMode).toBe(true);
    expect(config.llm.baseUrl).toBeUndefined();
    expect(config.coingecko.apiKey).toBeUndefined();
    expect(config.detector.thresholdPct).toBeGreaterThan(0);
  });

  it('refuses live mode when a key is blank', () => {
    expect(() =>
      loadConfig({ DEMO_MODE: 'FALSE', COINGECKO_API_KEY: ' ', LLM_API_KEY: 'x' }),
    ).toThrow(/DEMO_MODE=false needs: COINGECKO_API_KEY/);
  });

  it('needs no LLM_BASE_URL in live mode: the provider SDK has its own default', () => {
    expect(() =>
      loadConfig({
        DEMO_MODE: 'false',
        COINGECKO_API_KEY: 'k',
        LLM_API_KEY: 'k',
        LLM_MODEL: 'm',
      }),
    ).not.toThrow();
  });

  it('names an invalid variable without echoing its value', () => {
    const secret = 'not-a-url-secret-value';
    try {
      loadConfig({ ANGLER_API_BASE_URL: secret });
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(ConfigError);
      expect((error as Error).message).toContain('ANGLER_API_BASE_URL');
      expect((error as Error).message).not.toContain(secret);
    }
  });
});
