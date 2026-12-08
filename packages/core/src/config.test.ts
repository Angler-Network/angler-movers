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

  it('refuses a large band edge that is not above the flat one', () => {
    expect(() => loadConfig({ GRADE_FLAT_PCT: '3', GRADE_LARGE_PCT: '3' })).toThrow(ConfigError);
    expect(() => loadConfig({ GRADE_CANDLE_MINUTES: '7' })).toThrow(ConfigError);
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

  it('sends channel secrets over https, or over http to the local machine only', () => {
    const plain = { TELEGRAM_API_BASE_URL: 'http://api.telegram.org' };
    expect(() => loadConfig(plain)).toThrow(/TELEGRAM_API_BASE_URL/);
    expect(() =>
      loadConfig({ DISCORD_WEBHOOK_URL: 'http://discord.com/api/webhooks/1/x' }),
    ).toThrow(/DISCORD_WEBHOOK_URL/);
    expect(() =>
      loadConfig({ DISCORD_WEBHOOK_URL: 'https://discord.com/api/webhooks/1/x' }),
    ).not.toThrow();
    expect(() => loadConfig({ TELEGRAM_API_BASE_URL: 'http://127.0.0.1:8080' })).not.toThrow();
    expect(() => loadConfig({ TELEGRAM_API_BASE_URL: 'http://localhost:8080' })).not.toThrow();
  });

  it('sends the Angler ticket over wss, or over ws to the local machine only', () => {
    expect(() => loadConfig({ ANGLER_WS_URL: 'ws://ws.angler.network/ws' })).toThrow(
      /ANGLER_WS_URL/,
    );
    expect(() => loadConfig({ ANGLER_WS_URL: 'https://ws.angler.network/ws' })).toThrow(
      /ANGLER_WS_URL/,
    );
    expect(() => loadConfig({ ANGLER_WS_URL: 'wss://ws.example.com/ws' })).not.toThrow();
    expect(() => loadConfig({ ANGLER_WS_URL: 'ws://127.0.0.1:8000/ws' })).not.toThrow();
  });
});

describe('trade buffer settings', () => {
  it('has a buffer that holds the window and the baseline', () => {
    expect(() =>
      loadConfig({ PRENEWS_WINDOW_SEC: '3600', PRENEWS_BUFFER_SPAN_SEC: '7000' }),
    ).toThrow(/PRENEWS_BUFFER_SPAN_SEC/);
  });

  it('keeps decided news ids longer than the poll window, and the reconnect range ordered', () => {
    expect(() =>
      loadConfig({ WHOKNEW_SEEN_TTL_HOURS: '1', WHOKNEW_POLL_LOOKBACK_SEC: '7200' }),
    ).toThrow(/WHOKNEW_SEEN_TTL_HOURS/);
    expect(() =>
      loadConfig({ WHOKNEW_RECONNECT_MIN_MS: '5000', WHOKNEW_RECONNECT_MAX_MS: '1000' }),
    ).toThrow(/WHOKNEW_RECONNECT_MAX_MS/);
    expect(() =>
      loadConfig({ WHOKNEW_SEEN_TTL_HOURS: '2', WHOKNEW_POLL_LOOKBACK_SEC: '7200' }),
    ).not.toThrow();
  });
});
