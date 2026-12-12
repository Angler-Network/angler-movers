import { expect, test } from '@playwright/test';
import { whoKnew } from './support.ts';

const NOTE = `/who-knew/${whoKnew.id}`;

test('the head of a Who knew note reads as a sentence and names it an article', async ({
  page,
}) => {
  await page.goto(NOTE);
  const content = (selector: string) => page.locator(selector).getAttribute('content');
  const title = (await content('meta[property="og:title"]')) ?? '';
  expect(title).toMatch(
    /^\S+: (unusual (buying|selling) before the news|nothing unusual before the news|trades before the news)$/,
  );
  expect(await content('meta[name="twitter:title"]')).toBe(title);
  expect(await content('meta[property="og:type"]')).toBe('article');
  expect(await content('meta[property="article:published_time"]')).toMatch(/^\d{4}-\d\d-\d\dT/);
});

test('the image of a Who knew note is a 1200 by 630 picture', async ({ request }, testInfo) => {
  const response = await request.get(`${NOTE}/image`);
  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toBe('image/png');
  const png = await response.body();
  expect(png.readUInt32BE(16), 'width').toBe(1200);
  expect(png.readUInt32BE(20), 'height').toBe(630);
  await testInfo.attach('share-image', { body: png, contentType: 'image/png' });
});
