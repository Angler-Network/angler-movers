import { describe, expect, it } from 'vitest';
import { assertChannelUrls } from './channel-urls.ts';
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

  it.each([
    [
      'a blank CoinGecko key',
      { COINGECKO_API_KEY: ' ', LLM_API_KEY: 'x', LLM_MODEL: 'm' },
      'COINGECKO_API_KEY',
    ],
  ])('refuses live mode with %s, and names what is missing', (_name, env, missing) => {
    expect(() => loadConfig({ DEMO_MODE: 'FALSE', ...env })).toThrow(
      new RegExp(`DEMO_MODE=false needs: ${missing}$`),
    );
  });

  it.each([
    ['no LLM key and no model', { COINGECKO_API_KEY: 'k' }, 'LLM_API_KEY, LLM_MODEL'],
    ['no model', { COINGECKO_API_KEY: 'k', LLM_API_KEY: 'x' }, 'LLM_MODEL'],
  ])('asks for the language model only where a note is written: %s', (_name, env, missing) => {
    expect(() => loadConfig({ DEMO_MODE: 'false', ...env })).not.toThrow();
    expect(() => loadConfig({ DEMO_MODE: 'false', ...env }, { writesNotes: true })).toThrow(
      new RegExp(`DEMO_MODE=false needs: ${missing}$`),
    );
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

  it('names the variable and the reason, on one line, for every invalid variable', () => {
    const message = (env: NodeJS.ProcessEnv) => {
      try {
        loadConfig(env);
      } catch (error) {
        return (error as Error).message;
      }
      return expect.unreachable();
    };
    for (const [env, expected] of [
      [
        { NOTE_BASE_URL: 'ftp://movers.example.com' },
        /NOTE_BASE_URL: must be an http or https URL/,
      ],
      [{ NOTE_BASE_URL: 'movers' }, /NOTE_BASE_URL: must be an http or https URL/],
      [{ WEB_PAGE_SIZE: '2' }, /WEB_PAGE_SIZE: Too small/],
      [{ ANGLER_WS_URL: 'notaurl' }, /ANGLER_WS_URL: Invalid URL/],
      [
        { ANGLER_NEWS_LIMIT: 'many', HTTP_TIMEOUT_MS: '0' },
        /ANGLER_NEWS_LIMIT: .*; HTTP_TIMEOUT_MS: /,
      ],
    ] as const) {
      const text = message(env);
      expect(text).toMatch(expected);
      expect(text).not.toContain('\n');
      expect(text).not.toContain('notaurl');
      expect(text).not.toMatch(/Invalid environment: [A-Z_]+(, |$)/);
    }
  });

  it('accepts a note base URL on the local machine, on any port', () => {
    for (const base of [
      'http://localhost:3000',
      'http://127.0.0.1:8080',
      'https://movers.example.com',
    ]) {
      expect(loadConfig({ NOTE_BASE_URL: base }).noteBaseUrl).toBe(base);
    }
  });

  it('checks the URL of a channel that is set up, naming the variable and not the value', () => {
    const check = (env: NodeJS.ProcessEnv) => assertChannelUrls(loadConfig(env));
    const telegram = { TELEGRAM_BOT_TOKEN: 't', TELEGRAM_CHAT_ID: '-1' };
    expect(() => check({ DISCORD_WEBHOOK_URL: 'notaurl' })).toThrow(
      new ConfigError('Invalid environment: DISCORD_WEBHOOK_URL: Invalid URL'),
    );
    expect(() =>
      check({ ...telegram, TELEGRAM_API_BASE_URL: 'notaurl', DISCORD_WEBHOOK_URL: 'x' }),
    ).toThrow(/^Invalid environment: TELEGRAM_API_BASE_URL: Invalid URL; DISCORD_WEBHOOK_URL: /);
    expect(() => check({ TELEGRAM_API_BASE_URL: 'notaurl' })).not.toThrow();
  });

  it('sends channel secrets over https, or over http to the local machine only', () => {
    const check = (env: NodeJS.ProcessEnv) =>
      assertChannelUrls(loadConfig({ TELEGRAM_BOT_TOKEN: 't', TELEGRAM_CHAT_ID: '-1', ...env }));
    expect(() => check({ TELEGRAM_API_BASE_URL: 'http://api.telegram.org' })).toThrow(
      /TELEGRAM_API_BASE_URL: must use https/,
    );
    expect(() => check({ DISCORD_WEBHOOK_URL: 'http://discord.com/api/webhooks/1/x' })).toThrow(
      /DISCORD_WEBHOOK_URL/,
    );
    expect(() =>
      check({ DISCORD_WEBHOOK_URL: 'https://discord.com/api/webhooks/1/x' }),
    ).not.toThrow();
    expect(() => check({ TELEGRAM_API_BASE_URL: 'http://127.0.0.1:8080' })).not.toThrow();
    expect(() => check({ TELEGRAM_API_BASE_URL: 'http://localhost:8080' })).not.toThrow();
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
  it.each([
    [
      'the window and the baseline',
      { PRENEWS_WINDOW_SEC: '3600', PRENEWS_BUFFER_SPAN_SEC: '7000' },
      true,
    ],
    [
      'the window, the baseline and the wait before a note',
      {
        PRENEWS_WINDOW_SEC: '900',
        PRENEWS_BUFFER_SPAN_SEC: '2399',
        WHOKNEW_ANALYSIS_DELAY_SEC: '600',
        WHOKNEW_AFTER_HORIZON_SEC: '600',
      },
      true,
    ],
    [
      'exactly all three',
      {
        PRENEWS_WINDOW_SEC: '900',
        PRENEWS_BUFFER_SPAN_SEC: '2400',
        WHOKNEW_ANALYSIS_DELAY_SEC: '600',
        WHOKNEW_AFTER_HORIZON_SEC: '600',
      },
      false,
    ],
    [
      'the price-after horizon, which is read again when it has passed',
      {
        PRENEWS_WINDOW_SEC: '900',
        PRENEWS_BUFFER_SPAN_SEC: '2400',
        WHOKNEW_ANALYSIS_DELAY_SEC: '600',
        WHOKNEW_AFTER_HORIZON_SEC: '3600',
      },
      true,
    ],
  ])('has a buffer that holds %s', (_name, env, throws) => {
    const load = () => loadConfig(env);
    if (throws) expect(load).toThrow(/PRENEWS_BUFFER_SPAN_SEC/);
    else expect(load).not.toThrow();
  });

  it('keeps decided news ids longer than the poll window, and the reconnect range ordered', () => {
    expect(() =>
      loadConfig({ WHOKNEW_SEEN_TTL_HOURS: '1', WHOKNEW_POLL_LOOKBACK_SEC: '7200' }),
    ).toThrow(/WHOKNEW_SEEN_TTL_HOURS/);
    expect(() =>
      loadConfig({ WHOKNEW_RECONNECT_MIN_MS: '5000', WHOKNEW_RECONNECT_MAX_MS: '1000' }),
    ).toThrow(/WHOKNEW_RECONNECT_MAX_MS/);
    expect(() => loadConfig({ WHOKNEW_SEEN_TTL_HOURS: '2', WHOKNEW_BACKFILL_HOURS: '24' })).toThrow(
      /WHOKNEW_SEEN_TTL_HOURS/,
    );
    expect(() =>
      loadConfig({
        WHOKNEW_SEEN_TTL_HOURS: '2',
        WHOKNEW_POLL_LOOKBACK_SEC: '7200',
        WHOKNEW_BACKFILL_HOURS: '2',
      }),
    ).not.toThrow();
  });
});
