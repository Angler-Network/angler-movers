import { readdirSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import {
  expectNoSeriousViolation,
  expectNoSidewaysScroll,
  manifest,
  ROW_TAGS,
  recordedNote,
  searchOnlyToken,
  shot,
  whoKnew,
  whoKnewRow,
} from './support.ts';

const [first] = manifest.tokens;
if (!first || !manifest.wallet) throw new Error('the fixture manifest lists no token or wallet');
const wallet = manifest.wallet;
const dataDir = process.env.E2E_DATA_DIR ?? '';

test('list to a note, a source in a new tab at the right address, and back', async ({
  page,
  context,
}, testInfo) => {
  // No page outside this machine is loaded: the address that opens is what counts.
  await context.route(/^https?:\/\/(?!127\.0\.0\.1)/, (route) =>
    route.fulfill({ contentType: 'text/html', body: '<title>source</title>' }),
  );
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

  const [popup] = await Promise.all([context.waitForEvent('page'), source.click()]);
  expect(popup.url()).toBe(new URL(href).href);
  await popup.close();

  await page.getByRole('link', { name: 'All moves' }).click();
  await expect(page).toHaveURL('/');
  await shot(page, testInfo, 'back-on-the-list');

  // The header, on the screen of the project: to the track record and home again.
  await page.getByRole('link', { name: 'Track record' }).click();
  await expect(page).toHaveURL('/grades');
  await page.getByRole('banner').getByRole('link', { name: 'Angler Movers' }).click();
  await expect(page).toHaveURL('/');
});

test('Who knew: list to an event, a buyer in the explorer in a new tab, and back', async ({
  page,
  context,
}, testInfo) => {
  await context.route(/^https?:\/\/(?!127\.0\.0\.1)/, (route) =>
    route.fulfill({ contentType: 'text/html', body: '<title>explorer</title>' }),
  );
  await page.goto('/');
  // The header nav on a wide screen, the tab bar on a phone: one of the two is shown.
  await page.getByRole('navigation').getByRole('link', { name: 'Who knew', exact: true }).click();
  await expect(page).toHaveURL('/who-knew');
  await page.locator(`a[href="/who-knew/${whoKnew.id}"]`).click();
  await expect(page).toHaveURL(`/who-knew/${whoKnew.id}`);
  // The recorded range holds the whole window, and the page says so.
  await expect(page.locator('main')).toContainText('Whole window covered');

  // The reason the news is linked to the token and the stored figures are in closed groups.
  const why = page.locator('details', { hasText: 'Why this news is linked to' });
  await expect(why).not.toHaveAttribute('open', '');
  await why.locator('summary').click();
  await expect(why).toContainText('Linked to this token: Angler tagged the news with');
  const data = page.locator('details', { hasText: /^Data \(/ });
  await expect(data).not.toHaveAttribute('open', '');
  await data.locator('summary').click();
  await expect(data.getByRole('heading', { name: /^Pool / }).first()).toBeVisible();

  const buyer = page.getByRole('link', { name: /in the explorer/ }).first();
  await expect(buyer).toHaveAttribute('rel', /noopener/);
  const href = (await buyer.getAttribute('href')) ?? '';
  expect(href).toMatch(/^https:\/\/solscan\.io\/account\/[1-9A-HJ-NP-Za-km-z]{32,44}$/);
  const [popup] = await Promise.all([context.waitForEvent('page'), buyer.click()]);
  expect(popup.url()).toBe(new URL(href).href);
  await popup.close();

  await page.getByRole('link', { name: 'All Who knew notes' }).click();
  await expect(page).toHaveURL('/who-knew');
  await shot(page, testInfo, 'who-knew-back-on-the-list');
});

test('a figure of the Who knew note opens the transactions that add up to it and the API call', async ({
  page,
}) => {
  await page.goto(`/who-knew/${whoKnew.id}`);
  await page
    .locator('dt', { hasText: /^Bought$/ })
    .locator('xpath=following-sibling::dd[1]//a')
    .first()
    .click();
  const sheet = page.getByRole('dialog');
  await expect(sheet).toBeVisible();
  await expect(sheet).toContainText(/Sum of \d+ transactions?/);
  await expect(sheet.getByRole('heading', { level: 2 })).toContainText(
    /^(Bought|Sold|Wallets|Buys|Sells)/,
  );
  await expect(sheet).toContainText(/Read \d+ \w+ \d{4}, \d\d:\d\d UTC\. The key is not shown/);
  await expect(sheet).not.toContainText('not a sum of stored transactions');
  await expect(sheet.getByRole('link', { name: /in the explorer/ }).first()).toHaveAttribute(
    'href',
    /^https:\/\/solscan\.io\/tx\//,
  );
  await expect(sheet).toContainText('GET /onchain/');
  await expect(sheet).not.toContainText(/api[_-]?key|x-cg/i);
  await expectNoSeriousViolation(page);
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
});

test('the news id alone opens the Who knew note of that news item', async ({ page }) => {
  await page.goto(`/who-knew/${whoKnew.newsId}`);
  await expect(page).toHaveURL(`/who-knew/${whoKnew.id}`);
  await expect(page.locator('main header')).toContainText(whoKnew.symbol);
});

test('the home page leads with the Who knew note; the wallet field is open after the moves', async ({
  page,
}, testInfo) => {
  await page.goto('/');
  const lead = whoKnewRow(page);
  const firstMove = page.locator(`a[href="/notes/${first.mint}"]`);
  await expect(lead).toContainText(whoKnew.symbol);
  const [leadBox, moveBox] = [await lead.boundingBox(), await firstMove.boundingBox()];
  expect(leadBox?.y, 'the Who knew note sits above the moves').toBeLessThan(moveBox?.y ?? 0);
  const wallet = page.getByLabel('Wallet address');
  await expect(wallet).toBeVisible();
  expect((await wallet.boundingBox())?.y, 'the wallet panel is after the moves').toBeGreaterThan(
    moveBox?.y ?? Infinity,
  );
  await shot(page, testInfo, 'home-first-screen');
});

test('the home field explains a token by its symbol, and says plainly when it cannot', async ({
  page,
}, testInfo) => {
  await page.goto('/');
  const field = page.getByLabel('Why did this token move?', { exact: true });
  await field.fill(first.symbol);
  await page.getByRole('button', { name: 'Explain' }).click();
  // The note of the recorded token is written from its recording and opens by itself.
  await expect(page).toHaveURL(new RegExp(`/notes/${first.mint}`), { timeout: 15_000 });
  await shot(page, testInfo, 'ask-note');

  await page.goto('/ask?q=zzzzqq');
  await expect(page.getByRole('status')).toContainText('Demo mode has recorded data for');
  await expect(page.getByLabel('Why did this token move?', { exact: true })).toHaveValue('zzzzqq');
  await expectNoSeriousViolation(page);
});

test('the Who knew note splits the move around the publication, from the minute closes', async ({
  page,
}, testInfo) => {
  await page.goto(`/who-knew/${whoKnew.id}`);
  const card = page.getByRole('figure').filter({ hasText: 'came before the news' });
  await expect(card).toContainText(
    /\d+% of the (rise|drop) came before the news, \u2212?\d+% after it\./,
  );
  await expect(card).toContainText('When published');
  await expectNoSidewaysScroll(page);
  await shot(page, testInfo, 'who-knew-split');
});

test('the home page fits a 320 px screen', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/');
  await expectNoSidewaysScroll(page);
  await expectNoSeriousViolation(page);
});

for (const width of [390, 320]) {
  test(`a Who knew card at ${width} px: one-line badges, the time in the first row above the headline`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/who-knew');
    const card = whoKnewRow(page);
    const badges = await card.locator(ROW_TAGS).all();
    expect(badges.length).toBeGreaterThan(0);
    for (const badge of badges) {
      const box = await badge.boundingBox();
      // A pill of one line of small text is under 28 px high; two lines are over 36.
      expect(box?.height, `badge "${await badge.textContent()}" wraps`).toBeLessThan(28);
    }
    const [time, headline] = [
      await card.locator('time').boundingBox(),
      await card.locator('h3').first().boundingBox(),
    ];
    expect(time?.y, 'the time is above the headline').toBeLessThan(headline?.y ?? 0);
  });
}

test('a Who knew card holds at most two pills when the data is whole', async ({ page }) => {
  await page.goto('/who-knew');
  const pills = whoKnewRow(page).locator(ROW_TAGS);
  const texts = await pills.allTextContents();
  expect(texts.filter((text) => text !== 'Demo data').length).toBeLessThanOrEqual(2);
});

test('the site header keeps its place from the list to a wide note page', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const logoAt = async (path: string) => {
    await page.goto(path);
    return (await page.locator('header a').first().boundingBox())?.x;
  };
  expect(await logoAt(`/who-knew/${whoKnew.id}`)).toBe(await logoAt('/who-knew'));
});

for (const width of [390, 320]) {
  test(`the Who knew note at ${width} px: no sideways scroll, a buyer in two lines, no serious violation`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(`/who-knew/${whoKnew.id}`);
    const row = page.locator('main table tbody tr').first();
    expect((await row.boundingBox())?.height ?? 0, 'a buyer takes two lines').toBeLessThan(130);
    await expectNoSidewaysScroll(page);
    await expectNoSeriousViolation(page);
  });
}

test('the first note of the Who knew list starts on the first screen of a 320 px phone', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/who-knew');
  const bar = await page.getByRole('navigation', { name: 'Primary' }).boundingBox();
  expect((await whoKnewRow(page).boundingBox())?.y ?? Infinity, 'above the tab bar').toBeLessThan(
    bar?.y ?? 0,
  );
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
    await expect(result.getByRole('listitem').first()).toBeVisible();
    await expect(field(page), 'the address stays in the field').toHaveValue(wallet);
    expect(readdirSync(dataDir), 'the data directory').toEqual([]);
    await shot(page, testInfo, 'wallet-preview');
  });

  test('says so when the browser has no Solana wallet to connect', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Connect wallet' }).click();
    await expect(page.locator('main').getByRole('alert')).toContainText('No Solana wallet found');
  });

  test('keeps the list in the browser and shows the followed tokens first', async ({ page }) => {
    await submit(page, wallet);
    await expect(page.getByRole('status')).toContainText(/Would follow \d+ tokens?:/);
    const mints = await page.evaluate(() => {
      const kept = JSON.parse(localStorage.getItem('angler-movers.followed') ?? 'null');
      return kept?.mints as string[];
    });
    expect(mints.length).toBeGreaterThan(0);

    await page.reload();
    const chip = page.getByRole('button', { name: /^Followed tokens \(\d+\)$/ });
    await expect(chip).toBeVisible();
    await chip.click();
    const shown = await page
      .locator('[data-mint]:not([hidden])')
      .evaluateAll((items) => items.map((item) => (item as HTMLElement).dataset.mint));
    expect(shown.every((mint) => mint && mints.includes(mint))).toBe(true);
    await page.getByRole('button', { name: 'Forget' }).click();
    await expect(chip).toBeHidden();
  });

  test.describe('refuses', () => {
    for (const [what, address, message] of [
      ['an empty field', '', 'Paste a Solana wallet address first.'],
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

test.describe('the preview of a shared link', () => {
  const pages = [
    { name: 'a Who knew note', path: `/who-knew/${whoKnew.id}`, symbol: whoKnew.symbol },
    { name: 'a move note', path: `/notes/${first.mint}`, symbol: first.symbol },
  ];
  for (const { name, path, symbol } of pages) {
    test(`${name} has its own title and its own picture`, async ({ page, request }) => {
      await page.goto(path);
      const title = await page.locator('meta[property="og:title"]').getAttribute('content');
      expect(title).toContain(symbol);
      expect(title).not.toBe('Angler Movers');
      expect(await page.locator('meta[property="og:description"]').getAttribute('content')).toMatch(
        /\S+/,
      );
      const image = await request.get(`${path}/image`);
      expect(image.status()).toBe(200);
      expect(image.headers()['content-type']).toBe('image/png');
      expect((await image.body()).length).toBeGreaterThan(5_000);
    });
  }

  test('a note that does not exist has no picture', async ({ request }) => {
    expect((await request.get('/who-knew/no-such-note/image')).status()).toBe(404);
    expect((await request.get('/notes/no-such-note/image')).status()).toBe(404);
  });
});

test('the token field filters the Who knew list in the browser', async ({ page }) => {
  await page.goto('/who-knew');
  const rows = page.locator('li[data-search]');
  const before = await rows.count();
  expect(before).toBeGreaterThan(0);
  const field = page.getByLabel('Filter the notes by token');
  await field.fill(whoKnew.symbol.toLowerCase());
  await expect(rows.filter({ visible: true }).first()).toContainText(whoKnew.symbol);
  await field.fill(whoKnew.mint);
  expect(await rows.filter({ visible: true }).count()).toBeGreaterThan(0);
  await field.fill('zzz-no-such-token');
  await expect(rows.filter({ visible: true })).toHaveCount(0);
  await expect(page.getByRole('status')).toContainText('No note about “zzz-no-such-token”.');
  await page.getByRole('button', { name: 'Clear the filter' }).click();
  await expect(field).toHaveValue('');
  await expect(rows.filter({ visible: true })).toHaveCount(before);
  await field.fill('');
  await expect(rows.filter({ visible: true })).toHaveCount(before);
});

test('the token field filters within the chosen chip of followed tokens', async ({ page }) => {
  const follow = async (mint: string) => {
    await page.evaluate(
      (kept) =>
        localStorage.setItem(
          'angler-movers.followed',
          JSON.stringify({ wallet: 'w', mints: [kept] }),
        ),
      mint,
    );
    await page.reload();
  };
  const rows = page.locator('li[data-search]').filter({ visible: true });
  const field = page.getByLabel('Filter the notes by token');
  await page.goto('/who-knew');
  await follow(whoKnew.mint);
  await page.getByRole('button', { name: /^Followed tokens \(1\)$/ }).click();
  await expect(rows).toHaveCount(1);
  await field.fill('zzz-no-such-token');
  await expect(page.getByRole('status')).toContainText('No note about');
  await field.fill(whoKnew.symbol);
  await expect(rows).toHaveCount(1);

  // A followed list that holds none of the listed tokens leaves the chip with nothing to show.
  await follow(manifest.tokens.find((token) => token.mint !== whoKnew.mint)?.mint ?? 'none');
  await page.getByRole('button', { name: /^Followed tokens/ }).click();
  await expect(rows).toHaveCount(0);
  await expect(page.getByRole('status')).toContainText('None of the followed tokens appears here.');
});

test('a 404 page has a token field that opens the page of the token', async ({ page }) => {
  await page.goto('/who-knew/no-such-note');
  await page.getByLabel('Find a token by symbol or mint').fill(whoKnew.symbol.toLowerCase());
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(`/token/${whoKnew.mint}`);
});

test.describe('the token field in the header', () => {
  test('a symbol opens the page of the token, with its events', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('link', { name: 'Find a token' }).click();
    await page.getByLabel('Token or mint').fill(whoKnew.symbol.toLowerCase());
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(`/token/${whoKnew.mint}`);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(whoKnew.symbol);
    await expect(page.locator(`a[href="/who-knew/${whoKnew.id}"]`)).toBeVisible();
  });

  test('a mint with no note says what was read, and in demo mode that the feed was not', async ({
    page,
  }) => {
    const unknown = '1'.repeat(32);
    await page.goto('/');
    await page.getByRole('link', { name: 'Find a token' }).click();
    await page.getByLabel('Token or mint').fill(unknown);
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(`/token/${unknown}`);
    await expect(page.locator('main')).toContainText(
      /No Who knew note yet.*The agent reads news about .* as it arrives\./,
    );
  });

  test('a symbol the agent knows nothing about is answered, not guessed', async ({ page }) => {
    await page.goto('/token?q=zzzzqq');
    await expect(page.locator('main')).toContainText('Demo mode searches the notes only');
    await expect(page.locator('main')).toContainText('CoinGecko');
  });

  test('a symbol with no note is resolved through the CoinGecko search to its token page', async ({
    page,
  }) => {
    await page.goto(`/token?q=${searchOnlyToken.symbol.toLowerCase()}`);
    await expect(page).toHaveURL(`/token/${searchOnlyToken.mint}`);
  });

  test('suggests tokens as you type and works with the keyboard only', async ({ page }) => {
    await page.goto('/token');
    const field = page.getByRole('combobox', { name: 'Token or mint' });
    await field.fill(whoKnew.symbol.slice(0, 2));
    await expect(page.getByRole('option').first()).toContainText(whoKnew.symbol);
    await expectNoSeriousViolation(page);
    await page.keyboard.press('ArrowDown');
    await expect(field).toHaveAttribute('aria-activedescendant', /.+/);
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(`/token/${whoKnew.mint}`);
  });

  test('a text that is not a mint is not a page', async ({ page }) => {
    expect((await page.goto('/token/not-a-mint'))?.status()).toBe(404);
  });
});

test('the Who knew list can be put in order and filtered, and says so when no note matches', async ({
  page,
}) => {
  await page.goto('/who-knew?order=strongest');
  await expect(page.getByRole('link', { name: 'Strongest first' })).toHaveAttribute(
    'aria-current',
    'true',
  );
  await expect(page.locator(`a[href="/who-knew/${whoKnew.id}"]`).first()).toBeVisible();

  await page.getByRole('link', { name: 'With a price move' }).click();
  await expect(page).toHaveURL(/show=move/);
  const note = page.locator(`a[href="/who-knew/${whoKnew.id}"]`);
  if ((await note.count()) === 0) {
    await expect(page.locator('main')).toContainText('No note matches this filter');
    await page.getByRole('link', { name: 'Show all notes' }).click();
    await expect(note.first()).toBeVisible();
  }
});

test('the data table of a move note is closed, with its count, until the reader opens it', async ({
  page,
}) => {
  await page.goto(`/notes/${first.mint}`);
  const fold = page.locator('details', { hasText: 'Data behind the note' });
  await expect(fold.locator('summary').first()).toContainText(/\(\d+ figures\)/);
  await expect(fold).not.toHaveAttribute('open', '');
  await fold.locator('summary').first().click();
  await expect(fold).toHaveAttribute('open', '');
  await expect(fold.locator('a').first()).toBeVisible();
});

test('in demo mode the home page says "Demo data" once, in the header, and not on every card', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.getByText('Demo data', { exact: true })).toHaveCount(1);
  await expect(page.getByText('Recorded data', { exact: true })).toHaveCount(0);
});

for (const width of [1280, 390, 360, 320]) {
  test(`at ${width} px the header is one row and each screen holds one text field`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    for (const path of ['/', '/who-knew', '/token', '/no-such-page']) {
      await page.goto(path);
      const header = await page.locator('header').boundingBox();
      // One row of 44 px targets; on a phone the nav is the tab bar at the bottom, not a second row.
      expect(header?.height, `${path} header`).toBeLessThan(70);
      expect(
        await page.locator('main input[type="search"], main input[type="text"]').count(),
        `${path} fields`,
      ).toBeLessThanOrEqual(1);
    }
  });
}

test('the token page names a token once when its ticker and its name are the same', async ({
  page,
}) => {
  await page.goto(`/token/${whoKnew.mint}`);
  const head = page.locator('main > div').first();
  const text = (await head.textContent()) ?? '';
  const count = (text.match(new RegExp(whoKnew.symbol, 'g')) ?? []).length;
  expect(count, 'the ticker in the header of the page').toBe(1);
});

test('no page names an earlier version of the agent', async ({ page }) => {
  for (const path of [
    '/',
    '/who-knew',
    '/who-knew/buyers',
    '/who-knew/active',
    '/grades',
    '/grades/method',
  ]) {
    await page.goto(path);
    await expect(page.locator('main'), path).not.toContainText(/earlier version/i);
  }
});

test('the moving now table has one row per token, each change a link to its source', async ({
  page,
}) => {
  await page.goto('/');
  const rows = page.locator('section[aria-labelledby="moving-now"] tbody tr[data-mint]');
  expect(await rows.count()).toBeGreaterThan(0);
  const mints = await rows.evaluateAll((items) =>
    items.map((item) => (item as HTMLElement).dataset.mint),
  );
  expect(new Set(mints).size, 'one row per token').toBe(mints.length);
  for (const row of await rows.all()) {
    await expect(row.locator('a[data-figure]').first()).toHaveAttribute('href', /^https:\/\//);
  }
});
