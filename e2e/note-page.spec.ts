import { expect, type Page, test } from '@playwright/test';
import {
  expectNoSeriousViolation,
  expectNoSidewaysScroll,
  shotOnScreens,
  whoKnew,
  whoKnewNews,
} from './support.ts';

test.skip(({ isMobile }) => isMobile, 'the test sets its own screen sizes');

const NOTE = `/who-knew/${whoKnew.id}`;
const buyersCard = (page: Page) =>
  page.locator('section', {
    has: page.getByRole('heading', { name: 'Buyers before publication', exact: true }),
  });

test("a title in another language shows Angler's English title first and the post's own under it", async ({
  page,
}) => {
  test.skip(!whoKnewNews.english, 'the recorded item has no English title from Angler');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(NOTE);
  const header = page.locator('main header');
  await expect(header.getByRole('heading', { level: 1 })).toHaveText(whoKnewNews.english ?? '');
  const original = header.locator(`[lang="${whoKnewNews.lang}"]`);
  await expect(original).toHaveText(whoKnewNews.original);
  const [title, own] = await Promise.all([
    header.getByRole('heading', { level: 1 }).boundingBox(),
    original.boundingBox(),
  ]);
  expect(own?.y ?? 0, 'the original title is under the English one').toBeGreaterThan(title?.y ?? 0);
  await expectNoSidewaysScroll(page);
});

for (const width of [1280, 1440]) {
  test(`at ${width} px the header and the cards of a note share a left edge`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(NOTE);
    const back = await page.getByRole('link', { name: 'All Who knew notes' }).boundingBox();
    const card = await page.locator('main section').first().boundingBox();
    const rail = await page.getByRole('complementary', { name: 'About this note' }).boundingBox();
    expect(Math.abs((back?.x ?? 0) - (card?.x ?? 99))).toBeLessThan(2);
    expect(rail?.x ?? 0, 'the rail is to the right of the cards').toBeGreaterThan(
      (card?.x ?? 0) + (card?.width ?? 0),
    );
  });
}

test('the figures of the verdict are on one row at 1280 px and no fact shows twice', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(NOTE);
  const labels = page.locator('main section').first().locator('dt');
  const tops = await labels.evaluateAll((nodes) =>
    nodes.map((node) => Math.round(node.getBoundingClientRect().top)),
  );
  expect(tops.length).toBeGreaterThan(2);
  expect(new Set(tops).size, 'one row of tiles').toBe(1);
  await expect(page.getByText('Key facts')).toHaveCount(0);
  await expect(page.getByRole('complementary', { name: 'About this note' })).not.toContainText(
    'Price after',
  );
  await shotOnScreens(page, testInfo, 'who-knew-note');
});

test('the buyers of a note have one row for each receiver, and the heading counts them', async ({
  page,
}) => {
  await page.goto(NOTE);
  const line =
    (await page
      .getByText(/buyers? listed for this pool/)
      .first()
      .textContent()) ?? '';
  const inPool = Number(/^(\d+)/.exec(line)?.[1]);
  await expect(buyersCard(page).locator('table tbody tr')).toHaveCount(inPool);
});

test('the note fits a 320 px phone and the transaction link looks like a link', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto(NOTE);
  const tx = buyersCard(page).locator('table a[href*="/tx/"]').first();
  await expect(tx).toHaveClass(/font-mono/);
  await expect(tx.locator('svg')).toBeVisible();
  await expectNoSidewaysScroll(page);
  await expectNoSeriousViolation(page);
});
