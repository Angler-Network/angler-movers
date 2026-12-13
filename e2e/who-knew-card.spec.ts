import { expect, test } from '@playwright/test';
import {
  expectNoSeriousViolation,
  expectNoSidewaysScroll,
  shotOnScreens,
  whoKnew,
  whoKnewRow,
} from './support.ts';

const NARROWEST = { width: 320, height: 700 };

test.skip(({ isMobile }) => isMobile, 'the test sets its own screen sizes');

test('a Who knew card holds the token picture, the verdict and the figures in few rows', async ({
  page,
}, testInfo) => {
  await page.goto('/who-knew');
  await shotOnScreens(page, testInfo, 'who-knew-list');

  const card = whoKnewRow(page);
  await expect(card).toContainText(whoKnew.symbol);
  await expect(card.locator('img')).toHaveAttribute('src', /^https:\/\//);
  await expect(card).toContainText('Bought');
  await expect(card).toContainText('Price after');
  await expect(card).not.toContainText('buyers before publication');
});

test('at the narrowest phone the verdict stays on the first line, beside the token picture', async ({
  page,
}) => {
  await page.setViewportSize(NARROWEST);
  await page.goto('/who-knew');
  const card = whoKnewRow(page);
  const picture = await card.locator('img').first().boundingBox();
  const pill = await card
    .getByText(/^(Unusual|Nothing|Not enough)/i)
    .first()
    .boundingBox();
  // The pill starts within the height of the 32 px picture, at the top of the row.
  expect((pill?.y ?? 999) - (picture?.y ?? 0)).toBeLessThan(picture?.height ?? 0);
  await expectNoSidewaysScroll(page);
  await expectNoSeriousViolation(page);
});
