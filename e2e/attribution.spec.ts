import { expect, type Locator, type Page, test } from '@playwright/test';
import { manifest, whoKnew } from './support.ts';

const TEXT = 'Powered by CoinGecko API';

const [first] = manifest.tokens;
if (!first || !manifest.wallet) throw new Error('the fixture manifest lists no token or wallet');
const wallet = manifest.wallet;

const titled = (page: Page, name: string) =>
  page.locator('section', { has: page.getByRole('heading', { name, exact: true }) });

/** The attribution sits inside the block of CoinGecko data, linked to the CoinGecko API page. */
async function expectAttributed(block: Locator) {
  const link = block.getByRole('link', { name: TEXT });
  await expect(link).toHaveCount(1);
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute('href', /coingecko\.com/);
}

test('the Moving now table and the ticker tape each carry the CoinGecko line', async ({ page }) => {
  await page.goto('/');
  await expectAttributed(titled(page, 'Moving now'));
  // Demo mode reads no live market, so its tape is empty and not drawn.
  const tape = page.locator('div.sticky', {
    has: page.getByRole('list', { name: 'Tokens that moved: price and change over 24 hours' }),
  });
  if ((await tape.count()) > 0) await expectAttributed(tape);
});

test('the coins of a wallet carry the CoinGecko line', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Wallet address').fill(wallet);
  await page.getByRole('button', { name: 'Preview' }).click();
  const result = page.getByRole('status');
  await expect(result).toContainText(/Would follow \d+ tokens?:/);
  await expectAttributed(result);
});

test('the figures of a move note carry the CoinGecko line', async ({ page }) => {
  await page.goto(`/notes/${first.mint}`);
  await expectAttributed(page.locator('main section').first());
});

test('the flow chart and the buyers of a Who knew note each carry the CoinGecko line', async ({
  page,
}) => {
  await page.goto(`/who-knew/${whoKnew.id}`);
  await expectAttributed(titled(page, 'Flow around the news'));
  await expectAttributed(titled(page, 'Buyers before publication'));
});

test('the moves and the notes of a token page each carry the CoinGecko line', async ({ page }) => {
  await page.goto(`/token/${whoKnew.mint}`);
  await expectAttributed(titled(page, 'Before the news'));
  const moving = titled(page, 'Moving now');
  if ((await moving.count()) > 0) await expectAttributed(moving);
});

test('the grades tables carry the CoinGecko line', async ({ page }) => {
  for (const [path, name] of [
    ['/grades', 'Last graded notes'],
    ['/grades/method', 'Graded notes'],
  ] as const) {
    await page.goto(path);
    await expectAttributed(page.getByRole('region', { name, exact: true }));
  }
});
