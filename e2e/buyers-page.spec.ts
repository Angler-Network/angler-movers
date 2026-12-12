import { expect, test } from '@playwright/test';
import { expectNoSeriousViolation, expectNoSidewaysScroll, shotOnScreens } from './support.ts';

test.skip(({ isMobile }) => isMobile, 'the test sets its own screen sizes');

test('the repeat early buyers page says the CoinGecko caveat once and fits a 320 px phone', async ({
  page,
}, testInfo) => {
  await page.goto('/who-knew/buyers');
  await shotOnScreens(page, testInfo, 'repeat-early-buyers');
  await expect(page.getByText('not for these trades')).toHaveCount(1);
  await page.setViewportSize({ width: 320, height: 700 });
  await expectNoSidewaysScroll(page);
  await expectNoSeriousViolation(page);
});
