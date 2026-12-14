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

/** The WCAG contrast of an element's text against the first opaque background behind it. */
const contrastOf = (element: Element) => {
  const rgb = (css: string) => (css.match(/[\d.]+/g) ?? []).map(Number);
  const linear = (c: number) =>
    c / 255 <= 0.03928 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4;
  const luminance = ([r = 0, g = 0, b = 0]: number[]) =>
    0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
  let back: number[] = [255, 255, 255];
  for (let box: Element | null = element; box; box = box.parentElement) {
    const color = rgb(getComputedStyle(box).backgroundColor);
    if (color.length === 3 || (color[3] ?? 0) > 0.5) {
      back = color;
      break;
    }
  }
  const [light, dark] = [luminance(rgb(getComputedStyle(element).color)), luminance(back)].sort(
    (a, b) => b - a,
  );
  return ((light ?? 0) + 0.05) / ((dark ?? 0) + 0.05);
};

// The amber of an unusual flow was a fixed colour: 2.04 to 1 on the white card of the light theme.
test('in the light theme the price after an unusual flow keeps a readable contrast', async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem('angler-movers.theme', 'angler-navy'));
  await page.goto('/who-knew');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'angler-navy');
  const after = whoKnewRow(page).getByTitle('Price change after the news');
  await expect(whoKnewRow(page)).toContainText(/Unusual/i);
  expect(await after.evaluate(contrastOf)).toBeGreaterThanOrEqual(4.5);
});
