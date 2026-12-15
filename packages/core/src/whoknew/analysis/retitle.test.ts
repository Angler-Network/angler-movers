import { describe, expect, it } from 'vitest';
import type { NewsEvent } from '../../arrival/feed/event.ts';
import { loadConfig } from '../../config/config.ts';
import type { ArrivedNews } from '../../sources/angler/index.ts';
import { createRetitle } from './retitle.ts';

const config = loadConfig({});
const event: NewsEvent = {
  newsId: 7,
  title: 'TRUMP团队分配地址转移1000万枚代币',
  lang: 'zh',
  url: 'https://news.example/7',
  publishedAt: '2026-12-11T02:29:00Z',
  mint: 'm',
  symbol: 'TRUMP',
};
const item = (title: string, titleTranslated: boolean): ArrivedNews => ({
  id: 7,
  title,
  titleTranslated,
  url: event.url,
  publishedAt: event.publishedAt,
  coins: ['TRUMP'],
});

describe('retitle', () => {
  it('gives a post in another language the English title Angler added later', async () => {
    const retitle = createRetitle(config, async () => item('TRUMP team moves 10M tokens', true));
    expect(await retitle(event)).toMatchObject({
      title: 'TRUMP team moves 10M tokens',
      titleTranslated: true,
      originalTitle: event.title,
      language: 'Chinese',
    });
  });

  it('keeps the title when Angler has no English one yet, or the post is in English', async () => {
    const none = createRetitle(config, async () => item(event.title, false));
    expect(await none(event)).toBe(event);
    const reads: number[] = [];
    const english = createRetitle(config, async (id) => {
      reads.push(id);
      return undefined;
    });
    const en = { ...event, lang: 'en' };
    expect(await english(en)).toBe(en);
    expect(reads).toEqual([]);
  });

  it('rules the item out when its English title reads as a price alert', async () => {
    const retitle = createRetitle(config, async () => item('TRUMP fell 10.4% in 24 hours', true));
    expect(await retitle(event)).toBe('the English title reads as a price alert or market recap');
  });
});
