import { createServer, type Server } from 'node:http';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SchemaError } from '../../util/net/http.ts';
import { fromApiItem, fromEnrichedMessage } from './arrived.ts';
import { fetchNewsItem } from './feed.ts';
import { apiNewsItemSchema, apiNewsPageSchema } from './schema.ts';
import { enrichedChannels, mintTicket } from './ticket.ts';

const message = (item: Record<string, unknown>) => ({
  news_item_id: 1236516,
  item: {
    url: 'https://example.com/a',
    title: 'Original',
    published_at: '2026-12-08T11:29:31Z',
    coins: [
      { symbol: 'QI', relevance: 0.9 },
      { symbol: 'SOL', relevance: 0.5 },
    ],
    entities: [
      { type: 'coin', name: 'Quantum Inu', symbol: 'QI', role: 'primary' },
      { type: 'coin', name: 'Solana', symbol: 'SOL', role: 'mentioned' },
      { type: 'company', name: 'Odaily' },
    ],
    ...item,
  },
});

describe('the language of an item', () => {
  const item = {
    id: 1242397,
    url: 'https://t.me/coinnesskr/241030',
    title: '후마파이낸스, 소각 완료',
    importance_score: 34,
    published_at: '2026-12-08T15:10:32Z',
    coins: ['HUMA'],
  };

  it.each([
    [
      'a translation',
      { lang: 'ko', translations: { en: { title: 'Huma burns tokens' } } },
      'Huma burns tokens',
      'ko',
      true,
    ],
    ['no translation', { lang: 'ko' }, item.title, 'ko', false],
    ['an English post', { lang: 'en', translations: {} }, item.title, 'en', false],
  ])('keeps the post title when Angler gives %s', (_name, extra, title, lang, translated) => {
    const news = fromApiItem(apiNewsItemSchema.parse({ ...item, ...extra }));
    expect(news).toMatchObject({ title, lang, titleTranslated: translated });
  });
});

describe('enriched channel message', () => {
  it('reads the id from the envelope and prefers the English title', () => {
    const news = fromEnrichedMessage(
      message({ title_en: 'Fallback', translations: { en: { title: 'English' } } }),
    );
    expect(news).toEqual({
      id: 1236516,
      title: 'English',
      titleTranslated: true,
      originalTitle: 'Original',
      url: 'https://example.com/a',
      publishedAt: '2026-12-08T11:29:31Z',
      coins: ['QI', 'SOL'],
      coinNames: { QI: 'Quantum Inu', SOL: 'Solana' },
      // The roles reach the subject rule from the realtime channel (#170).
      entities: [
        { type: 'coin', name: 'Quantum Inu', symbol: 'QI', role: 'primary' },
        { type: 'coin', name: 'Solana', symbol: 'SOL', role: 'mentioned' },
        { type: 'company', name: 'Odaily' },
      ],
    });
    expect(fromEnrichedMessage(message({ title_en: 'Fallback' }))?.title).toBe('Fallback');
  });

  it('accepts null where the channel sends null, and no tags as an empty list', () => {
    const news = fromEnrichedMessage(
      message({ title_en: null, translations: null, coins: null, entities: null }),
    );
    expect(news).toMatchObject({ title: 'Original', coins: [] });
  });

  it('accepts a publisher offset and gives the time in UTC', () => {
    const news = fromEnrichedMessage(message({ published_at: '2026-12-08T14:29:31+03:00' }));
    expect(news?.publishedAt).toBe('2026-12-08T11:29:31.000Z');
  });

  it.each([
    ['no news id', { item: message({}).item }],
    ['a flat facet payload', { id: '7', url: 'https://example.com/a', title: 'T' }],
    ['a link that is not http(s)', message({ url: 'javascript:alert(1)' })],
    ['no link', message({ url: undefined })],
    ['a bad publish time', message({ published_at: 'yesterday' })],
  ])('rejects %s', (_name, data) => {
    expect(fromEnrichedMessage(data)).toBeUndefined();
  });
});

describe('items of a news page and of a fixture', () => {
  const page = (entities?: unknown) =>
    apiNewsPageSchema.parse({
      items: [
        {
          id: 7,
          url: 'https://example.com/7',
          title: 'Quantum Inu rallies',
          summary_short: 'QI rises',
          coins: ['QI'],
          importance_score: 10,
          published_at: '2026-12-08T11:29:31Z',
          ...(entities !== undefined && { entities }),
        },
      ],
    }).items;

  it('keeps the coin names and the summary, so the recorder applies the same name rule as the arrival', () => {
    const [item] = page([{ type: 'coin', name: 'Quantum Inu', symbol: 'QI' }]);
    expect(item && fromApiItem(item)).toMatchObject({
      coinNames: { QI: 'Quantum Inu' },
      summary: 'QI rises',
    });
  });

  it('gives no names to a page recorded before entities were kept: the symbol alone matches', () => {
    const [item] = page();
    expect(item && fromApiItem(item)?.coinNames).toBeUndefined();
  });
});

describe('ticket and item routes against a fake server', () => {
  let server: Server;
  let baseUrl: string;
  let seen: {
    method?: string | undefined;
    url?: string | undefined;
    auth?: string | undefined;
    body: string;
  };
  let reply: unknown;

  beforeEach(async () => {
    server = createServer(async (request, response) => {
      let body = '';
      for await (const chunk of request) body += chunk;
      seen = {
        method: request.method,
        url: request.url,
        auth: request.headers.authorization,
        body,
      };
      response.setHeader('content-type', 'application/json');
      response.end(JSON.stringify(reply));
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    const address = server.address();
    baseUrl = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
  });
  afterEach(() => new Promise<void>((done) => server.close(() => done())));

  const options = () => ({ baseUrl, apiKey: 'angler-test-key', timeoutMs: 2_000 });

  it('mints a ticket with a POST and the key, and finds the enriched channel among the grants', async () => {
    reply = {
      ticket: 'abc.def.ghi',
      expires_in: 300,
      channels: ['news.raw', 'news.enriched.p.1', 'news.reaction.p.1', 'coin.*'],
    };
    const ticket = await mintTicket(options());
    expect(seen).toMatchObject({
      method: 'POST',
      url: '/v1/ws/ticket',
      auth: 'Bearer angler-test-key',
    });
    expect(ticket).toEqual({
      value: 'abc.def.ghi',
      expiresInSec: 300,
      grants: ['news.raw', 'news.enriched.p.1', 'news.reaction.p.1', 'coin.*'],
    });
    expect(enrichedChannels(ticket.grants)).toEqual(['news.enriched.p.1']);
    expect(enrichedChannels(['news.enriched', 'news.raw', 'news.enriched.x'])).toEqual([
      'news.enriched',
    ]);
  });

  it('rejects a ticket response without the ticket', async () => {
    reply = { expires_in: 300, channels: [] };
    await expect(mintTicket(options())).rejects.toBeInstanceOf(SchemaError);
  });

  it('reads the ingest time and the late flag of one item; late is false when absent', async () => {
    reply = {
      id: 9,
      url: 'https://example.com/9',
      title: 'T',
      coins: ['QI'],
      importance_score: 5,
      published_at: '2026-12-08T11:29:31Z',
      ingested_at: '2026-12-08T11:30:10.768326Z',
    };
    expect(await fetchNewsItem(options(), 9)).toMatchObject({
      id: 9,
      ingestedAt: '2026-12-08T11:30:10.768326Z',
      late: false,
    });
    expect(seen.url).toBe('/v1/news/9');
  });
});
