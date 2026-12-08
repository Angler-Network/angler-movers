import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { loadConfig } from '@angler-movers/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DISCORD_CONTENT_LIMIT } from './discord.ts';
import { enabledChannels } from './index.ts';
import { TELEGRAM_MESSAGE_LIMIT } from './telegram.ts';
import { buildNote, CHANGE, PAGE } from './testdata.ts';

const BOT_TOKEN = '123456:SECRET-bot-token';
const WEBHOOK_TOKEN = 'SECRET-webhook-token';

type Seen = { url: string; body: Record<string, unknown> };

let server: Server;
let seen: Seen[];
let reply: { status: number; body: unknown };
let origin: string;

async function readBody(request: IncomingMessage): Promise<string> {
  let raw = '';
  for await (const chunk of request) raw += chunk;
  return raw;
}

beforeEach(async () => {
  seen = [];
  reply = { status: 200, body: { ok: true } };
  server = createServer(async (request, response) => {
    seen.push({
      url: request.url ?? '',
      body: JSON.parse(await readBody(request)) as Record<string, unknown>,
    });
    response.writeHead(reply.status, { 'content-type': 'application/json' });
    response.end(JSON.stringify(reply.body));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterEach(async () => {
  vi.restoreAllMocks();
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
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

  it('returns an error on 5xx with a body that is not JSON', async () => {
    reply = { status: 502, body: 'bad gateway' };
    const result = await telegram().send(buildNote());
    expect(result).toEqual({ ok: false, error: 'HTTP 502' });
  });

  it('treats a 200 with ok false as a failure', async () => {
    reply = { status: 200, body: { ok: false, description: 'Forbidden: bot was blocked' } };
    const result = await telegram().send(buildNote());
    expect(result).toEqual({ ok: false, error: 'HTTP 200: Forbidden: bot was blocked' });
  });

  it('treats a 200 without a Telegram body as a failure', async () => {
    reply = { status: 200, body: 'not json' };
    expect((await telegram().send(buildNote())).ok).toBe(false);
  });

  it('keeps the token out of the result when fetch fails with the URL in its message', async () => {
    const channel = telegram();
    const url = `${origin}/bot${BOT_TOKEN}/sendMessage`;
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(
      new TypeError(`fetch failed for ${url}`, { cause: new Error(`connect ECONNREFUSED ${url}`) }),
    );
    const result = await channel.send(buildNote());
    expect(result.ok).toBe(false);
    expect(JSON.stringify(result)).not.toContain('SECRET');
  });

  it('counts the text Telegram shows, so many source links do not trip the limit', async () => {
    const sentence = `${'x'.repeat(100)} {e1}`;
    const note = buildNote();
    note.draft.sentences = Array.from({ length: 30 }, () => ({ text: sentence, evidence: ['e1'] }));
    const result = await telegram().send(note);
    expect(String(seen[0]?.body.text).length).toBeGreaterThan(TELEGRAM_MESSAGE_LIMIT);
    expect(result).toEqual({ ok: true });
  });

  it('refuses a note over the limit and sends nothing', async () => {
    const result = await telegram().send(buildNote('x'.repeat(TELEGRAM_MESSAGE_LIMIT)));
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

  it('keeps the webhook URL out of the result when fetch fails with it in the message', async () => {
    const channel = discord();
    const url = `${origin}/api/webhooks/42/${WEBHOOK_TOKEN}`;
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(
      new TypeError(`fetch failed for ${url}`, { cause: new Error(`connect ECONNREFUSED ${url}`) }),
    );
    const result = await channel.send(buildNote());
    expect(result.ok).toBe(false);
    expect(JSON.stringify(result)).not.toContain('SECRET');
  });

  it('returns an error on 5xx', async () => {
    reply = { status: 503, body: {} };
    expect(await discord().send(buildNote())).toEqual({ ok: false, error: 'HTTP 503' });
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
      expect(await channel.send(noteOf(20))).toEqual({ ok: true });
      expect(sent().length).toBeLessThanOrEqual(DISCORD_CONTENT_LIMIT);
      expect(sent()).toContain('[Full note](<https://movers.example.com/notes/n1>)');
      expect(sent()).not.toContain('Silent move');
    });

    it('posts the headline alone when no web address is set', async () => {
      reply = { status: 204, body: {} };
      expect(await discord().send(noteOf(20))).toEqual({ ok: true });
      expect(sent()).not.toContain('Full note');
      expect(sent()).toContain('Example Token rose');
    });
  });
});
