import { expect, test } from '@playwright/test';
import {
  expectNoSeriousViolation,
  expectNoSidewaysScroll,
  hasNews,
  manifest,
  shot,
} from './support.ts';

type Visit = {
  name: string;
  path: string;
  status: number;
  /** Text the page shows. */
  shows: string[];
  /** Sections the page has (true) or must not have (false), by heading. */
  sections?: Record<string, boolean>;
};

const noteVisits: Visit[] = manifest.tokens.map(({ symbol, mint, silent }) => ({
  name: `note of ${symbol}${silent ? ' (silent move)' : ''}${hasNews(mint) ? '' : ' (no news)'}`,
  path: `/notes/${mint}`,
  status: 200,
  shows: [symbol, 'Data behind the note'],
  sections: { 'Silent move': silent === true, News: hasNews(mint) },
}));

const visits: Visit[] = [
  {
    name: 'moves list',
    path: '/',
    status: 200,
    shows: ['Latest moves', ...manifest.tokens.map((token) => token.symbol)],
  },
  { name: 'track record', path: '/grades', status: 200, shows: ['Track record', 'Hit rate'] },
  ...noteVisits,
  {
    name: 'unknown note',
    path: '/notes/no-such-note',
    status: 404,
    shows: ['This note does not exist.', 'All moves'],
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
        await expect(main.getByRole('heading', { name, exact: true })).toHaveCount(present ? 1 : 0);
      }

      await shot(page, testInfo, visit.name.replace(/\W+/g, '-'));
      await expectNoSidewaysScroll(page);
      await expectNoSeriousViolation(page);
    });
  }
});
