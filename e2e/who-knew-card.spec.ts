import { expect, test } from '@playwright/test';
import {
  expectNoSeriousViolation,
  expectNoSidewaysScroll,
  shotOnScreens,
  whoKnew,
} from './support.ts';

const NARROWEST = { width: 320, height: 700 };

test.skip(({ isMobile }) => isMobile, 'the test sets its own screen sizes');

test('a Who knew card holds the token picture, the verdict and the figures in few rows', async ({
  page,
}, testInfo) => {
  await page.goto('/who-knew');
  await shotOnScreens(page, testInfo, 'who-knew-list');

  const card = page.locator('main li', { hasText: whoKnew.symbol }).first();
  await expect(card.locator('img')).toHaveAttribute('src', /^https:\/\//);
  await expect(card).toContainText('Bought');
  await expect(card).toContainText('Price after');
  await expect(card).not.toContainText('buyers before publication');
});

test('at the narrowest phone the verdict stays on the row of the token', async ({ page }) => {
  await page.setViewportSize(NARROWEST);
  await page.goto('/who-knew');
  const card = page.locator('main li', { hasText: whoKnew.symbol }).first();
  const symbol = await card.getByText(whoKnew.symbol, { exact: true }).boundingBox();
  const pill = await card
    .getByText(/^(Unusual|Nothing|Not enough)/)
    .first()
    .boundingBox();
  expect(Math.abs((symbol?.y ?? 0) - (pill?.y ?? 99))).toBeLessThan(symbol?.height ?? 0);
  await expectNoSidewaysScroll(page);
  await expectNoSeriousViolation(page);
});
