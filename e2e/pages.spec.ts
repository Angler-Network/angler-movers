import { expect, test } from '@playwright/test';
import {
  expectNoSeriousViolation,
  expectNoSidewaysScroll,
  hasNews,
  manifest,
  shot,
  whoKnew,
} from './support.ts';

type Visit = {
  name: string;
  path: string;
  status: number;
  /** Text the page shows. */
  shows: string[];
  /** Sections the page has (true) or must not have (false), by heading. */
  /** How many headings of that name the page holds: true is one, false none. */
  sections?: Record<string, boolean | number>;
};

const noteVisits: Visit[] = manifest.tokens.map(({ symbol, mint, silent }) => ({
  name: `note of ${symbol}${silent ? ' (no matching Angler news)' : ''}${hasNews(mint) ? '' : ' (no news)'}`,
  path: `/notes/${mint}`,
  status: 200,
  shows: [symbol, 'Data behind the note'],
  sections: { 'No matching Angler news': silent === true, News: hasNews(mint) },
}));

const visits: Visit[] = [
  {
    name: 'moves list',
    path: '/',
    status: 200,
    shows: [
      'Moving now',
      'recorded data, no agent is running',
      ...manifest.tokens.map((token) => token.symbol),
    ],
  },
  {
    name: 'track record',
    path: '/grades',
    status: 200,
    shows: [
      'Track record',
      'We grade every call',
      'Size',
      'Risk',
      'Held-out backtest',
      'Live graded notes',
      'Too small a sample to rate',
      'Direction is not published',
    ],
  },
  {
    name: 'method',
    path: '/grades/method',
    status: 200,
    shows: [
      'Method',
      'Held-out backtest on moves the model had not seen',
      'Never stated',
      'Where the notes stand',
      'Demo mode: the candles are recorded',
    ],
  },
  {
    name: 'Telegram alerts',
    path: '/alerts',
    status: 200,
    shows: ['Telegram alerts', 'What you get', '/watch <token>', 'What the bot answers to /start'],
  },
  ...noteVisits,
  {
    name: 'Who knew list',
    path: '/who-knew',
    status: 200,
    shows: ['Who knew?', whoKnew.symbol, 'Published'],
  },
  {
    name: 'repeat early buyers (the recorded set has no repeat wallet)',
    path: '/who-knew/buyers',
    status: 200,
    shows: [
      'Repeat early buyers',
      'does not show who owns a wallet or why it bought',
      'No wallet is among the largest buyers before the publication of two news items',
      'How the list is made',
      'Demo data',
    ],
  },
  {
    name: `Who knew note of ${whoKnew.symbol} (whole window)`,
    path: `/who-knew/${whoKnew.id}`,
    status: 200,
    shows: [whoKnew.symbol, 'Whole window covered', 'Audit trail', 'Data ('],
    sections: { 'Buyers before publication': 1 },
  },
  {
    name: 'Early buyers are active (nothing watched in the recorded data)',
    path: '/who-knew/active',
    status: 200,
    shows: ['Early buyers are active', 'Watched wallets: 0', 'keeps no trade buffer'],
  },
  {
    name: 'unknown Who knew note',
    path: '/who-knew/no-such-note',
    status: 404,
    shows: ['This note does not exist.', 'Powered by CoinGecko API'],
  },
  {
    name: 'unknown note',
    path: '/notes/no-such-note',
    status: 404,
    shows: ['This note does not exist.', 'Moves', 'Track record', 'Powered by CoinGecko API'],
  },
  {
    name: 'unknown address (a typo of /who-knew)',
    path: '/whoknew',
    status: 404,
    shows: [
      'This page does not exist.',
      'See all notes',
      'Track record',
      'Powered by CoinGecko API',
    ],
  },
];

test.describe('every page', () => {
  for (const visit of visits) {
    test(`${visit.name}: shows its content, fits the screen, has no serious accessibility violation`, async ({
      page,
    }, testInfo) => {
      const response = await page.goto(visit.path);
      expect(response?.status()).toBe(visit.status);
      const main = page.locator('main');
      for (const text of visit.shows) await expect(main).toContainText(text);
      for (const [name, present] of Object.entries(visit.sections ?? {})) {
        await expect(main.getByRole('heading', { name, exact: true })).toHaveCount(Number(present));
      }

      await shot(page, testInfo, visit.name.replace(/\W+/g, '-'));
      await expectNoSidewaysScroll(page);
      await expectNoSeriousViolation(page);
    });
  }
});
