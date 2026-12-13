import { describe, expect, it } from 'vitest';
import { newsTitles, newsTitleText } from './translation.ts';

describe('the titles of a news item', () => {
  it('shows a title in English once', () => {
    const news = { title: 'Binance lists QI', lang: 'en' };
    expect(newsTitles(news)).toEqual({ title: 'Binance lists QI' });
    expect(newsTitleText(news)).toBe('Binance lists QI');
  });

  it("shows Angler's English title first and the post's own title second", () => {
    const news = {
      title: 'Binance will adjust the minimum price tick size',
      originalTitle: 'Binance 将调整最小价格变动单位',
      lang: 'zh-CN',
    };
    expect(newsTitles(news)).toEqual({
      title: 'Binance will adjust the minimum price tick size',
      original: 'Binance 将调整最小价格变动单位',
      lang: 'zh-CN',
    });
    expect(newsTitleText(news)).toBe(
      'Binance will adjust the minimum price tick size (in Chinese: Binance 将调整最小价格变动单位)',
    );
  });

  it('shows the post title only, in its language, when Angler gives no English title', () => {
    const news = { title: '후마파이낸스, 소각 완료', lang: 'ko' };
    expect(newsTitles(news)).toEqual({ title: '후마파이낸스, 소각 완료', lang: 'ko' });
    expect(newsTitleText(news)).toBe('후마파이낸스, 소각 완료');
  });

  it("shows an English post's own title once, whatever Angler's English title says", () => {
    const news = { title: 'QI lists on Binance', originalTitle: 'Binance lists QI', lang: 'en' };
    expect(newsTitles(news)).toEqual({ title: 'Binance lists QI' });
  });
});
