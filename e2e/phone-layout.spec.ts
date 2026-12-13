import { expect, type Page, test } from '@playwright/test';
import { expectNoSidewaysScroll } from './support.ts';

/**
 * Screen-reader text placed outside its sideways scroll box. Such text is absolutely positioned: when no ancestor
 * inside the box is positioned, the box does not clip it, and a cell far to the right widens the whole page.
 */
const escapedScreenReaderText = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('.sr-only')].flatMap((text) => {
      if (getComputedStyle(text).position !== 'absolute' || !text.offsetParent) return [];
      let box = text.parentElement;
      while (box && !/auto|scroll/.test(getComputedStyle(box).overflowX)) box = box.parentElement;
      return box && !box.contains(text.offsetParent) ? [text.textContent ?? ''] : [];
    }),
  );

for (const width of [390, 320]) {
  test(`at ${width} px no page scrolls sideways and no hidden text leaves its table`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    for (const path of ['/', '/who-knew', '/who-knew/buyers', '/grades']) {
      await page.goto(path);
      if (path === '/') {
        const table = page.locator('section[aria-labelledby="moving-now"] table');
        expect(await table.locator('tbody tr').count(), 'the moves table has rows').toBeGreaterThan(
          0,
        );
        // Wider than the screen, so it scrolls inside its card: the case this test is about.
        expect((await table.boundingBox())?.width ?? 0).toBeGreaterThan(width);
      }
      expect(await escapedScreenReaderText(page), path).toEqual([]);
      await expectNoSidewaysScroll(page);
    }
  });
}

const HEIGHT = 800;

for (const width of [390, 360, 320]) {
  test(`at ${width} px the tab bar holds the four screens on one row, each a 44 px target`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: HEIGHT });
    await page.goto('/');
    await expect(page.getByRole('navigation', { name: 'Main' }), 'the header nav').toBeHidden();
    const bar = page.getByRole('navigation', { name: 'Primary' });
    const fits = await bar.evaluate((element) => element.scrollWidth <= element.clientWidth);
    expect(fits, 'the bar does not scroll').toBe(true);
    const links = await bar.getByRole('link').all();
    expect(links).toHaveLength(4);
    await expect(bar.getByRole('link', { name: 'Moves' })).toHaveAttribute('aria-current', 'page');
    const tops = new Set<number>();
    for (const link of links) {
      const box = await link.boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
      expect(box?.x ?? -1).toBeGreaterThanOrEqual(0);
      expect((box?.x ?? 0) + (box?.width ?? Infinity)).toBeLessThanOrEqual(width);
      expect((box?.y ?? 0) + (box?.height ?? Infinity)).toBeLessThanOrEqual(HEIGHT);
      tops.add(Math.round(box?.y ?? -1));
    }
    expect(tops.size, 'one row').toBe(1);
    await expectNoSidewaysScroll(page);
  });
}

test('at 320 px the tab bar covers nothing: the foot of each page ends above it', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  for (const path of ['/', '/who-knew', '/grades']) {
    await page.goto(path);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const bar = await page.getByRole('navigation', { name: 'Primary' }).boundingBox();
    const theme = await page.locator('footer').getByRole('button', { name: /theme/ }).boundingBox();
    expect(theme?.height ?? 0, `${path} theme toggle`).toBeGreaterThan(0);
    expect((theme?.y ?? 0) + (theme?.height ?? Infinity), path).toBeLessThanOrEqual(bar?.y ?? 0);
  }
});

test('from sm up the header holds the nav and the tab bar is gone', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: HEIGHT });
  await page.goto('/grades');
  await expect(page.getByRole('navigation', { name: 'Primary' })).toBeHidden();
  const nav = page.getByRole('banner').getByRole('navigation', { name: 'Main' });
  await expect(nav.getByRole('link')).toHaveCount(4);
  await expect(nav.getByRole('link', { name: 'Track record' })).toHaveAttribute(
    'aria-current',
    'page',
  );
});
