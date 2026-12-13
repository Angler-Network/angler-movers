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

for (const width of [390, 360, 320]) {
  test(`at ${width} px the four screens of the nav fit one row, each a 44 px target`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/');
    const nav = page.getByRole('navigation', { name: 'Main' });
    const fits = await nav.evaluate((element) => element.scrollWidth <= element.clientWidth);
    expect(fits, 'the nav does not scroll').toBe(true);
    const links = await nav.getByRole('link').all();
    expect(links).toHaveLength(4);
    const tops = new Set<number>();
    for (const link of links) {
      const box = await link.boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
      expect((box?.x ?? 0) + (box?.width ?? Infinity)).toBeLessThanOrEqual(width);
      tops.add(Math.round(box?.y ?? -1));
    }
    expect(tops.size, 'one row').toBe(1);
  });
}
