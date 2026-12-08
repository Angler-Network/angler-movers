import { expect, test } from '@playwright/test';
import { manifest, recordedNote, shot } from './support.ts';

const [first] = manifest.tokens;
if (!first || !manifest.wallet) throw new Error('the fixture manifest lists no token or wallet');
const wallet = manifest.wallet;

test('list to a note, a source in a new tab at the right address, and back', async ({
  page,
  context,
}, testInfo) => {
  await page.goto('/');
  await page.locator(`a[href="/notes/${first.mint}"]`).click();
  await expect(page).toHaveURL(`/notes/${first.mint}`);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

  const { draft, evidence } = recordedNote(first.mint);
  const cited = new Set(
    (draft.sentences[0]?.evidence ?? []).flatMap((id) =>
      evidence.filter((item) => item.id === id).map((item) => item.source.url),
    ),
  );
  const source = page.locator('main li a[target="_blank"]').first();
  await expect(source).toHaveAttribute('rel', /noopener/);
  const href = (await source.getAttribute('href')) ?? '';
  expect([...cited]).toContain(href);

  // No page outside this machine is loaded: the address that opens is what counts.
  await context.route(/^https?:\/\/(?!127\.0\.0\.1)/, (route) =>
    route.fulfill({ contentType: 'text/html', body: '<title>source</title>' }),
  );
  const [popup] = await Promise.all([context.waitForEvent('page'), source.click()]);
  expect(popup.url()).toBe(href);
  await popup.close();

  await page.getByRole('link', { name: 'All moves' }).click();
  await expect(page).toHaveURL('/');
  await shot(page, testInfo, 'back-on-the-list');
});

test('the header takes a visitor between the list and the track record', async ({ page }) => {
  await page.goto(`/notes/${first.mint}`);
  await page.getByRole('link', { name: 'Track record' }).click();
  await expect(page).toHaveURL('/grades');
  await expect(page.getByRole('heading', { name: 'Track record', level: 1 })).toBeVisible();
  await page.getByRole('link', { name: 'Angler Movers' }).click();
  await expect(page).toHaveURL('/');
  await expect(page.getByRole('heading', { name: 'Latest moves' })).toBeVisible();
});

test.describe('the wallet field', () => {
  const field = (page: import('@playwright/test').Page) => page.getByLabel('Wallet address');
  const submit = async (page: import('@playwright/test').Page, address: string) => {
    await page.goto('/');
    await field(page).fill(address);
    await page.getByRole('button', { name: 'Preview' }).click();
  };

  test('lists the coins of the recorded wallet and stores nothing', async ({ page }, testInfo) => {
    await submit(page, wallet);
    const result = page.getByRole('status');
    await expect(result).toContainText(/Would follow \d+ tokens?:/);
    await expect(result).toContainText('Nothing is stored');
    await shot(page, testInfo, 'wallet-preview');
  });

  test.describe('refuses', () => {
    for (const [what, address, message] of [
      ['text that is not an address', 'hello <script>', 'That is not a Solana wallet address.'],
      [
        'a valid address that demo mode has no recording for',
        '2'.repeat(44),
        'Demo mode can preview only a recorded wallet.',
      ],
    ] as const) {
      test(what, async ({ page }, testInfo) => {
        await submit(page, address);
        await expect(page.locator('main').getByRole('alert')).toHaveText(message);
        await shot(page, testInfo, `wallet-${what.replace(/\W+/g, '-')}`);
      });
    }
  });
});
