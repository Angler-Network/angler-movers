import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, type TestInfo } from '@playwright/test';

const FIXTURES = join(import.meta.dirname, '../packages/core/fixtures');
const read = (file: string): unknown => JSON.parse(readFileSync(join(FIXTURES, file), 'utf8'));

type Manifest = {
  wallet?: string;
  whoknew?: { newsId: number; symbol: string; mint: string };
  tokens: { symbol: string; mint: string; silent?: true }[];
};
type RecordedNote = {
  evidence: { id: string; kind: string; source: { url: string } }[];
  draft: { sentences: { evidence: string[] }[] };
};

/** The recorded set, from its manifest: no coin is named in a test. */
export const manifest = read('manifest.json') as Manifest;
/** The Who knew event of the recorded set, and the address of its page. */
export const whoKnew = (() => {
  if (!manifest.whoknew) throw new Error('The recorded set has no Who knew event.');
  return { ...manifest.whoknew, id: `${manifest.whoknew.newsId}-${manifest.whoknew.mint}` };
})();
/** The recorded Angler item of the Who knew event: its own title, its language and Angler's English title. */
export const whoKnewNews = (() => {
  const page = read(`angler/${whoKnew.symbol}.json`) as {
    items: {
      id: number;
      title: string;
      lang?: string;
      translations?: { en?: { title?: string } };
    }[];
  };
  const item = page.items.find(({ id }) => id === whoKnew.newsId);
  if (!item) throw new Error('The recorded set has no Angler item for its Who knew event.');
  return { original: item.title, lang: item.lang, english: item.translations?.en?.title };
})();
/**
 * A coin with a recorded CoinGecko page and search, a Solana address, and no note: the demo can
 * resolve its symbol only through the search, not through the notes.
 */
/** The row of the recorded Who knew note in a list: the feed row whose headline links to the note. */
export const whoKnewRow = (page: Page) =>
  page.locator('main li', { has: page.locator(`a[href="/who-knew/${whoKnew.id}"]`) }).first();

/** The tags of a row: the pills and the uppercase tag of an unusual flow. */
export const ROW_TAGS = '.rounded-chip, .rounded-sm.uppercase';

export const searchOnlyToken = (() => {
  const noted = new Set([...manifest.tokens.map((token) => token.mint), manifest.whoknew?.mint]);
  const searches = new Set(readdirSync(join(FIXTURES, 'coingecko/search')));
  for (const file of readdirSync(join(FIXTURES, 'coingecko/coins'))) {
    const coin = read(`coingecko/coins/${file}`) as {
      symbol: string;
      market_cap_rank: number | null;
      platforms: Record<string, string | undefined>;
    };
    const mint = coin.platforms.solana;
    if (
      mint &&
      coin.market_cap_rank !== null &&
      !noted.has(mint) &&
      searches.has(`${coin.symbol}.json`)
    ) {
      return { symbol: coin.symbol.toUpperCase(), mint };
    }
  }
  throw new Error('The recorded set has no coin that only the search can resolve.');
})();
export const recordedNote = (mint: string) => read(`llm/${mint}.json`) as RecordedNote;
export const hasNews = (mint: string) =>
  recordedNote(mint).evidence.some((item) => item.kind === 'news');

/** A screenshot kept as a CI artifact. Never compared: a look is judged by a person. */
export async function shot(page: Page, testInfo: TestInfo, name: string) {
  await page.screenshot({ path: testInfo.outputPath(`${name}.png`), fullPage: true });
}

/** The two screens a look is kept at: a phone and a desktop. */
export const SCREENS = [
  { width: 390, height: 844 },
  { width: 1280, height: 800 },
] as const;

/** A screenshot at each of `SCREENS`, named by its width; the page keeps the last size. */
export async function shotOnScreens(page: Page, testInfo: TestInfo, name: string) {
  for (const screen of SCREENS) {
    await page.setViewportSize(screen);
    await shot(page, testInfo, `${name}-${screen.width}`);
  }
}

/** The page does not scroll sideways: its content, and the body, fit the width of the screen. */
export async function expectNoSidewaysScroll(page: Page) {
  const { scroll, width } = await page.evaluate(() => ({
    scroll: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth),
    width: document.documentElement.clientWidth,
  }));
  expect(scroll, 'page is wider than the screen').toBeLessThanOrEqual(width);
}

export async function expectNoSeriousViolation(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  const serious = violations.filter(({ impact }) => impact === 'serious' || impact === 'critical');
  expect(
    serious.map(({ id, impact, nodes }) => `${impact} ${id}: ${nodes[0]?.target.join(' ')}`),
  ).toEqual([]);
}
