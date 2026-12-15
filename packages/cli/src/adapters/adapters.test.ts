import {
  createWhoKnew,
  DEMO_POST_TEXT,
  loadConfig,
  renderNote,
  SHORT_POST_TEXT,
} from '@angler-movers/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeChannelServer, type Posted, type Reply } from '../testing/fake-server.ts';
import { buildNote, CHANGE, PAGE } from '../testing/testdata.ts';
import { CARD_TEXT_LIMIT, withCard } from './card.ts';
import {
  DISCORD_CONTENT_LIMIT,
  DISCORD_EMBED_DESCRIPTION_LIMIT,
  DISCORD_EMBED_TOTAL_LIMIT,
} from './discord.ts';
import { enabledChannels } from './index.ts';
import { TELEGRAM_MESSAGE_LIMIT } from './telegram.ts';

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
    expect(text).toContain(`<a href="${PAGE}">+23.40%</a>`);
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
    expect(result).toEqual({ ok: true, short: { link: false, attribution: true, sentences: 0 } });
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

type SentEmbed = { title: string; url?: string; description: string; footer?: { text: string } };
const sentEmbed = (): SentEmbed => {
  const [embed] = (seen[0]?.body.embeds ?? []) as SentEmbed[];
  if (!embed) throw new Error('no embed was posted');
  return embed;
};
const embedLength = ({ title, description, footer }: SentEmbed) =>
  title.length + description.length + (footer?.text.length ?? 0);

describe('discord channel', () => {
  it('posts the note as an embed: headline as the title, body with its sources, attribution in the footer, mentions off', async () => {
    reply = { status: 204, body: {} };
    const channel = discord({ NOTE_BASE_URL: 'https://movers.example.com/' });
    expect(await channel.send(buildNote())).toEqual({ ok: true });
    expect(seen).toHaveLength(1);
    expect(seen[0]?.url).toBe(`/api/webhooks/42/${WEBHOOK_TOKEN}`);
    expect(seen[0]?.body.allowed_mentions).toEqual({ parse: [] });
    expect(seen[0]?.body.content).toBeUndefined();
    expect(sentEmbed()).toEqual({
      title: 'Example Token rose 23.40%',
      url: 'https://movers.example.com/notes/n1',
      description: expect.stringContaining(`[+23.40%](<${PAGE}>)`),
      footer: { text: 'Powered by CoinGecko API' },
    });
    expect(sentEmbed().description).not.toContain('Example Token rose');
    expect(sentEmbed().description).toContain('](<https://www.coingecko.com/en/api/>)');
  });

  it('leaves the title unlinked when no web address is set', async () => {
    reply = { status: 204, body: {} };
    expect(await discord().send(buildNote())).toEqual({ ok: true });
    expect(sentEmbed().url).toBeUndefined();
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

  it('posts a Who knew note over 2000 characters whole when its compact render fits the embed', async () => {
    reply = { status: 204, body: {} };
    const [note] = await createWhoKnew(loadConfig({ DEMO_MODE: 'true' })).list();
    if (!note) throw new Error('the demo set holds no Who knew note');
    const trimmed = {
      ...note,
      page: 'who-knew',
      draft: { ...note.draft, sentences: note.draft.sentences.slice(0, 10) },
    };
    const full = renderNote(trimmed, 'discord', {
      coingeckoUrl: 'https://www.coingecko.com/en/api/',
    });
    expect(full.length).toBeGreaterThan(DISCORD_CONTENT_LIMIT);

    const channel = discord({ NOTE_BASE_URL: 'https://movers.example.com' });
    expect(await channel.send(trimmed)).toEqual({ ok: true });
    const embed = sentEmbed();
    expect(embed.url).toBe(`https://movers.example.com/who-knew/${note.id}`);
    expect(embedLength(embed)).toBeLessThanOrEqual(DISCORD_EMBED_TOTAL_LIMIT);
    expect(embed.description).not.toContain(SHORT_POST_TEXT);
  });

  describe('a note over the embed limits', () => {
    const LONG_PAGE = `${PAGE}?${'q'.repeat(150)}`;
    const noteOf = (sentences: number) => {
      const note = buildNote('Example Token rose {e1}', [
        { ...CHANGE, source: { ...CHANGE.source, url: LONG_PAGE } },
      ]);
      const sentence = { text: 'Price {e1}, then {e1}, then {e1}.', evidence: ['e1'] };
      return {
        ...note,
        sections: [
          { title: 'No matching Angler news', sentences: Array(sentences).fill(sentence) },
        ],
      };
    };

    it('posts the render with one source link per sentence and plain figures when that fits', async () => {
      reply = { status: 204, body: {} };
      expect(await discord().send(noteOf(6))).toEqual({ ok: true });
      expect(sentEmbed().description.length).toBeLessThanOrEqual(DISCORD_EMBED_DESCRIPTION_LIMIT);
      expect(sentEmbed().description).toContain('**No matching Angler news**');
      expect(sentEmbed().description).toContain('Price +23.40%, then +23.40%, then +23.40%.');
    });

    it('falls back to the short post, with a link to the full note, when even that is too long', async () => {
      reply = { status: 204, body: {} };
      const channel = discord({ NOTE_BASE_URL: 'https://movers.example.com/' });
      expect(await channel.send(noteOf(20))).toEqual({
        ok: true,
        short: { link: true, attribution: true, sentences: 0 },
      });
      const embed = sentEmbed();
      expect(embed.description).toContain(SHORT_POST_TEXT);
      expect(embed.description).toContain('[Full note](<https://movers.example.com/notes/n1>)');
      expect(embed.description).toContain('Powered by CoinGecko API');
      expect(embed.description).not.toContain('No matching Angler news');
      expect(embedLength(embed)).toBeLessThanOrEqual(DISCORD_EMBED_TOTAL_LIMIT);
    });

    it('keeps the news line, the flow, the buyers, the price after, the coverage and the limits of a Who knew note in the short post, and drops the baseline and the horizon', async () => {
      reply = { status: 204, body: {} };
      const [note] = await createWhoKnew(loadConfig({ DEMO_MODE: 'true' })).list();
      if (!note) throw new Error('the demo set holds no Who knew note');
      // The recorded note may be short: repeat its sentences after the brief ones, so it is over the limit whatever the recording.
      const { sentences } = note.draft;
      const long = {
        ...note,
        draft: { ...note.draft, sentences: [...sentences, ...Array(12).fill(sentences).flat()] },
      };
      const channel = discord({ NOTE_BASE_URL: 'https://movers.example.com' });
      expect(await channel.send({ ...long, page: 'who-knew' })).toEqual({
        ok: true,
        short: { link: true, attribution: true, sentences: note.brief?.length },
      });
      expect(note.brief?.length).toBeGreaterThan(0);
      const { description } = sentEmbed();
      expect(description).toContain(SHORT_POST_TEXT);
      expect(description).toContain(note.news.title);
      expect(description).toContain('After publication the pool price went from');
      expect(description).toContain('buy trades worth');
      expect(description).toContain('Buyer before publication');
      expect(description).not.toContain('The horizon of the price after');
      expect(description).not.toContain('flow is not compared');
      expect(description).toContain('does not show who owns the wallets or why they traded');
      expect(description).toContain('covers the whole window');
    });

    it('posts the headline alone when no web address is set', async () => {
      reply = { status: 204, body: {} };
      expect(await discord().send(noteOf(20))).toEqual({
        ok: true,
        short: { link: false, attribution: true, sentences: 0 },
      });
      expect(sentEmbed().description).toContain(SHORT_POST_TEXT);
      expect(sentEmbed().description).not.toContain('Full note');
      expect(sentEmbed().title).toBe('Example Token rose 23.40%');
    });

    it('refuses a headline over the title limit and sends nothing', async () => {
      const result = await discord().send(buildNote('x'.repeat(DISCORD_CONTENT_LIMIT)));
      expect(result.ok).toBe(false);
      expect(result.ok ? '' : result.error).toContain('over the discord limit');
      expect(seen).toEqual([]);
    });
  });
});

describe('the demo marker of a post', () => {
  const longNote = (demo: boolean) => {
    const note = { ...buildNote(), demo };
    note.draft.sentences = Array.from({ length: 80 }, () => ({
      text: `${'x'.repeat(100)} {e1}`,
      evidence: ['e1'],
    }));
    return note;
  };
  const posted = () => String(seen[0]?.body.text ?? sentEmbed().description);

  it.each([
    ['telegram', () => telegram(), 'a full post', () => buildNote()],
    ['telegram', () => telegram(), 'a short post', () => longNote(true)],
    ['discord', () => discord(), 'a full post', () => buildNote()],
    ['discord', () => discord(), 'a short post', () => longNote(true)],
  ])('%s: %s of a demo note says it is demo data', async (_name, channel, _kind, note) => {
    reply = { status: 200, body: { ok: true } };
    await channel().send(note());
    expect(posted()).toContain(DEMO_POST_TEXT);
  });

  it.each([
    ['telegram', () => telegram()],
    ['discord', () => discord()],
  ])('%s: a post of a live note has no demo marker', async (_name, channel) => {
    await channel().send({ ...buildNote(), demo: false });
    expect(posted()).not.toContain(DEMO_POST_TEXT);
  });
});

describe('the card post of a note', () => {
  const NOTE_BASE = 'https://movers.example.com';
  const demo = loadConfig({ DEMO_MODE: 'true' });
  const whoKnew = async () => {
    const [note] = await createWhoKnew(demo).list();
    if (!note) throw new Error('the demo set holds no Who knew note');
    return { ...note, page: 'who-knew' };
  };
  const visible = (html: string) => html.replace(/<[^>]*>/g, '').replace(/&amp;/g, '&');

  it('posts to Discord with a colour, the finding first, three inline fields, a linked title and the attribution in the footer', async () => {
    reply = { status: 204, body: {} };
    const note = withCard(configFor({ NOTE_BASE_URL: NOTE_BASE }), await whoKnew());
    expect(await discord({ NOTE_BASE_URL: NOTE_BASE }).send(note)).toEqual({ ok: true });
    const embed = sentEmbed() as SentEmbed & {
      color: number;
      fields: { name: string; inline: boolean }[];
    };
    expect(embed.title).toMatch(
      /^\w+: (Unusual (buying|selling) before|Nothing unusual|Not enough data)$/,
    );
    expect(embed.url).toBe(`${NOTE_BASE}/who-knew/${note.id}`);
    expect(embed.color).toBeGreaterThan(0);
    expect(embed.fields.map((field) => field.name)).toEqual(['Bought', 'Sold', 'Price after']);
    expect(embed.fields.every((field) => field.inline)).toBe(true);
    expect(embed.footer?.text).toBe('Powered by CoinGecko API');
    // The finding comes first; the demo marker comes last.
    expect(embed.description).toMatch(/^In the /);
    expect(embed.description.endsWith(DEMO_POST_TEXT)).toBe(true);
    expect(embed.description).toContain(`[Full note](<${NOTE_BASE}/who-knew/${note.id}>)`);
    expect(embed.description.replace(/\(<[^>]*>\)/g, '').length).toBeLessThanOrEqual(
      CARD_TEXT_LIMIT,
    );
  });

  it('posts to Telegram in the same order and length', async () => {
    const note = withCard(configFor({ NOTE_BASE_URL: NOTE_BASE }), await whoKnew());
    const config = configFor({
      TELEGRAM_BOT_TOKEN: BOT_TOKEN,
      TELEGRAM_CHAT_ID: '-1001',
      TELEGRAM_API_BASE_URL: origin,
      NOTE_BASE_URL: NOTE_BASE,
    });
    const channel = enabledChannels(config)[0];
    expect(await channel?.send(note)).toEqual({ ok: true });
    const text = String(seen[0]?.body.text);
    const lines = visible(text).split('\n');
    expect(lines[0]).toMatch(/^\w+: /);
    expect(lines[2]).toMatch(/^Bought: .* \| Sold: .* \| Price after: /);
    expect(text).toContain(`<a href="${NOTE_BASE}/who-knew/${note.id}">Full note</a>`);
    expect(lines.at(-1)).toContain('Powered by CoinGecko API');
    expect(visible(text).length).toBeLessThanOrEqual(CARD_TEXT_LIMIT);
  });

  it('gives a move note the token, the change and its period, the cause label and the first sentence', () => {
    const { card } = withCard(configFor({}), buildNote());
    expect(card).toMatchObject({
      title: 'EXMPL +23.40% in 24h. Cause not known',
      tone: 'up',
      verdict: 'The price changed +23.40% in a day.',
    });
    expect(card?.fields.map((field) => field.name)).toEqual(['Change']);
  });

  it('leaves a note with no card to the full render', () => {
    const { move: _move, ...early } = buildNote();
    expect(withCard(configFor({}), early)).toBe(early);
  });
});
