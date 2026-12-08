import { createWhoKnew, loadConfig, renderNote, SHORT_POST_TEXT } from '@angler-movers/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DISCORD_CONTENT_LIMIT } from './discord.ts';
import { fakeChannelServer, type Posted, type Reply } from './fake-server.ts';
import { enabledChannels } from './index.ts';
import { TELEGRAM_MESSAGE_LIMIT } from './telegram.ts';
import { buildNote, CHANGE, PAGE } from './testdata.ts';

const BOT_TOKEN = '123456:SECRET-bot-token';
const WEBHOOK_TOKEN = 'SECRET-webhook-token';

let fake: Awaited<ReturnType<typeof fakeChannelServer>>;
let seen: Posted[];
let reply: Reply;
let origin: string;

beforeEach(async () => {
  reply = { status: 200, body: { ok: true } };
  fake = await fakeChannelServer(() => reply);
  ({ posted: seen, origin } = fake);
});

afterEach(async () => {
  vi.restoreAllMocks();
  await fake.close();
});

function configFor(env: Record<string, string>) {
  return loadConfig({ HTTP_TIMEOUT_MS: '2000', ...env });
}

function telegram() {
  const channel = enabledChannels(
    configFor({
      TELEGRAM_BOT_TOKEN: BOT_TOKEN,
      TELEGRAM_CHAT_ID: '-1001',
      TELEGRAM_API_BASE_URL: origin,
    }),
  )[0];
  if (channel?.name !== 'telegram') throw new Error('telegram channel is not enabled');
  return channel;
}

function discord(extra: Record<string, string> = {}) {
  const channel = enabledChannels(
    configFor({ DISCORD_WEBHOOK_URL: `${origin}/api/webhooks/42/${WEBHOOK_TOKEN}`, ...extra }),
  )[0];
  if (channel?.name !== 'discord') throw new Error('discord channel is not enabled');
  return channel;
}

describe('enabledChannels', () => {
  it('enables a channel only when all its settings are present', () => {
    expect(enabledChannels(configFor({}))).toEqual([]);
    expect(enabledChannels(configFor({ TELEGRAM_BOT_TOKEN: BOT_TOKEN }))).toEqual([]);
    expect(enabledChannels(configFor({ TELEGRAM_CHAT_ID: '-1001' }))).toEqual([]);
    const names = enabledChannels(
      configFor({
        TELEGRAM_BOT_TOKEN: BOT_TOKEN,
        TELEGRAM_CHAT_ID: '-1001',
        DISCORD_WEBHOOK_URL: `${origin}/hook`,
      }),
    ).map((channel) => channel.name);
    expect(names).toEqual(['telegram', 'discord']);
  });
});

describe('a channel whose request fails with its secret URL in the error', () => {
  it.each([
    ['telegram', () => telegram(), () => `${origin}/bot${BOT_TOKEN}/sendMessage`],
    ['discord', () => discord(), () => `${origin}/api/webhooks/42/${WEBHOOK_TOKEN}`],
  ])('keeps the secret of %s out of the result', async (_name, channel, url) => {
    const target = channel();
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(
      new TypeError(`fetch failed for ${url()}`, {
        cause: new Error(`connect ECONNREFUSED ${url()}`),
      }),
    );
    const result = await target.send(buildNote());
    expect(result.ok).toBe(false);
    expect(JSON.stringify(result)).not.toContain('SECRET');
  });
});

describe('telegram channel', () => {
  it('posts the HTML render to the chat with the links intact', async () => {
    expect(await telegram().send(buildNote())).toEqual({ ok: true });
    expect(seen).toHaveLength(1);
    expect(seen[0]?.url).toBe(`/bot${BOT_TOKEN}/sendMessage`);
    expect(seen[0]?.body).toMatchObject({ chat_id: '-1001', parse_mode: 'HTML' });
    const text = String(seen[0]?.body.text);
    expect(text).toContain(`<a href="${PAGE}">+23.4%</a>`);
    expect(text).toContain('<a href="https://www.coingecko.com/en/api/">');
  });

  it('returns an error without the token when Telegram answers 4xx', async () => {
    reply = {
      status: 400,
      body: { ok: false, description: `Bad Request: chat not found for ${BOT_TOKEN}` },
    };
    const result = await telegram().send(buildNote());
    expect(result.ok).toBe(false);
    const error = result.ok ? '' : result.error;
    expect(error).toContain('HTTP 400');
    expect(error).toContain('chat not found');
    expect(error).not.toContain(BOT_TOKEN);
    expect(error).not.toContain('SECRET');
  });

  it.each([
    ['5xx with a body that is not JSON', { status: 502, body: 'bad gateway' }, 'HTTP 502'],
    [
      '200 with ok false',
      { status: 200, body: { ok: false, description: 'Forbidden: bot was blocked' } },
      'HTTP 200: Forbidden: bot was blocked',
    ],
    ['200 without a Telegram body', { status: 200, body: 'not json' }, 'HTTP 200'],
  ])('treats %s as a failure', async (_name, answer, error) => {
    reply = answer;
    expect(await telegram().send(buildNote())).toEqual({ ok: false, error });
  });

  it('counts the text Telegram shows, so many source links do not trip the limit', async () => {
    const sentence = `${'x'.repeat(100)} {e1}`;
    const note = buildNote();
    note.draft.sentences = Array.from({ length: 30 }, () => ({ text: sentence, evidence: ['e1'] }));
    const result = await telegram().send(note);
    expect(String(seen[0]?.body.text).length).toBeGreaterThan(TELEGRAM_MESSAGE_LIMIT);
    expect(result).toEqual({ ok: true });
  });

  it('posts a short post that says it is shortened when the visible text is over the limit', async () => {
    const sentence = `${'x'.repeat(100)} {e1}`;
    const note = buildNote();
    note.draft.sentences = Array.from({ length: 80 }, () => ({ text: sentence, evidence: ['e1'] }));
    const result = await telegram().send(note);
    expect(result).toEqual({ ok: true, short: { link: false, attribution: true } });
    const text = String(seen[0]?.body.text);
    expect(text.length).toBeLessThanOrEqual(TELEGRAM_MESSAGE_LIMIT);
    expect(text).toContain(SHORT_POST_TEXT);
    expect(text).toContain('Powered by CoinGecko API');
  });

  it('refuses a note over the limit and sends nothing', async () => {
    const result = await telegram().send(buildNote('x'.repeat(TELEGRAM_MESSAGE_LIMIT + 1)));
    expect(result.ok).toBe(false);
    expect(result.ok ? '' : result.error).toContain('over the telegram limit');
    expect(seen).toEqual([]);
  });

  it('refuses an ungrounded note and sends nothing', async () => {
    const result = await telegram().send(buildNote('Example Token rose 99%'));
    expect(result.ok).toBe(false);
    expect(seen).toEqual([]);
  });
});

describe('discord channel', () => {
  it('posts the Discord render as content, with mentions off', async () => {
    reply = { status: 204, body: {} };
    expect(await discord().send(buildNote())).toEqual({ ok: true });
    expect(seen).toHaveLength(1);
    expect(seen[0]?.url).toBe(`/api/webhooks/42/${WEBHOOK_TOKEN}`);
    expect(seen[0]?.body.allowed_mentions).toEqual({ parse: [] });
    const content = String(seen[0]?.body.content);
    expect(content).toContain(`[+23.4%](<${PAGE}>)`);
    expect(content).toContain('](<https://www.coingecko.com/en/api/>)');
  });

  it('returns an error without the webhook URL when Discord answers 4xx', async () => {
    reply = { status: 404, body: { message: `Unknown Webhook ${WEBHOOK_TOKEN}`, code: 10015 } };
    const result = await discord().send(buildNote());
    expect(result.ok).toBe(false);
    const error = result.ok ? '' : result.error;
    expect(error).toContain('HTTP 404');
    expect(error).not.toContain(WEBHOOK_TOKEN);
  });

  it('returns an error on 5xx', async () => {
    reply = { status: 503, body: {} };
    expect(await discord().send(buildNote())).toEqual({ ok: false, error: 'HTTP 503' });
  });

  it('keeps the coverage and the limits of a Who knew note that overflows, in the short post', async () => {
    reply = { status: 204, body: {} };
    const [note] = await createWhoKnew(loadConfig({ DEMO_MODE: 'true' })).list();
    if (!note) throw new Error('the demo set holds no Who knew note');
    const full = renderNote(note, 'discord', { coingeckoUrl: 'https://www.coingecko.com/en/api/' });
    expect(full.length).toBeGreaterThan(DISCORD_CONTENT_LIMIT);

    expect(await discord().send({ ...note, page: 'who-knew' })).toEqual({
      ok: true,
      short: { link: false, attribution: true },
    });
    const content = String(seen[0]?.body.content);
    expect(content.length).toBeLessThanOrEqual(DISCORD_CONTENT_LIMIT);
    expect(content).toContain('does not show who owns the wallets or why they traded');
    expect(content).toContain('do not cover the whole window');
    expect(content).toContain('Powered by CoinGecko API');
  });

  it('refuses a note over the limit and sends nothing', async () => {
    const result = await discord().send(buildNote('x'.repeat(DISCORD_CONTENT_LIMIT)));
    expect(result.ok).toBe(false);
    expect(result.ok ? '' : result.error).toContain('over the discord limit');
    expect(seen).toEqual([]);
  });

  describe('a note whose full render passes the limit', () => {
    const LONG_PAGE = `${PAGE}?${'q'.repeat(150)}`;
    const noteOf = (sentences: number) => {
      const note = buildNote('Example Token rose {e1}', [
        { ...CHANGE, source: { ...CHANGE.source, url: LONG_PAGE } },
      ]);
      const sentence = { text: 'Price {e1}, then {e1}, then {e1}.', evidence: ['e1'] };
      return {
        ...note,
        sections: [{ title: 'Silent move', sentences: Array(sentences).fill(sentence) }],
      };
    };
    const sent = () => String(seen[0]?.body.content);

    it('posts the render with one source link per sentence and plain figures', async () => {
      reply = { status: 204, body: {} };
      expect(await discord().send(noteOf(4))).toEqual({ ok: true });
      expect(sent().length).toBeLessThanOrEqual(DISCORD_CONTENT_LIMIT);
      expect(sent()).toContain('**Silent move**');
      expect(sent()).toContain('Price +23.4%, then +23.4%, then +23.4%.');
    });

    it('posts the headline with a link to the full note when even that is too long', async () => {
      reply = { status: 204, body: {} };
      const channel = discord({ NOTE_BASE_URL: 'https://movers.example.com/' });
      expect(await channel.send(noteOf(20))).toEqual({
        ok: true,
        short: { link: true, attribution: true },
      });
      expect(sent()).toContain(SHORT_POST_TEXT);
      expect(sent().length).toBeLessThanOrEqual(DISCORD_CONTENT_LIMIT);
      expect(sent()).toContain('[Full note](<https://movers.example.com/notes/n1>)');
      expect(sent()).toContain('Powered by CoinGecko API');
      expect(sent()).not.toContain('Silent move');
    });

    it('posts the headline alone when no web address is set', async () => {
      reply = { status: 204, body: {} };
      expect(await discord().send(noteOf(20))).toEqual({
        ok: true,
        short: { link: false, attribution: true },
      });
      expect(sent()).toContain(SHORT_POST_TEXT);
      expect(sent()).toContain('Powered by CoinGecko API');
      expect(sent()).not.toContain('Full note');
      expect(sent()).toContain('Example Token rose');
    });
  });
});
