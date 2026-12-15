import { describe, expect, it } from 'vitest';
import type { Move } from '../../data-model.ts';
import type { NewsItem, NewsSource } from '../../sources/angler/index.ts';
import { MS_PER_DAY, MS_PER_HOUR } from '../../util/time.ts';
import type { Context } from '../collect/attempt.ts';
import {
  collectNameNews,
  inTokenContext,
  type NameNewsSettings,
  nameNewsLabel,
  namesToken,
} from './name-news.ts';

const END = Date.parse('2026-12-12T06:20:00.000Z');
const MOVE: Move = {
  token: { symbol: 'TA', name: 'Trump Accounts', mint: 'M'.repeat(32) },
  trigger: 'gainers_losers',
  changePct: -26.66,
  window: '1h',
  detectedAt: new Date(END).toISOString(),
};
const SETTINGS: NameNewsSettings = {
  newsLimit: 20,
  nameBaselineDays: 7,
  nameBaselineLimit: 100,
  nameCommonHits: 3,
  nameContextWords: ['token', 'solana', 'swap', 'perps'],
};
const LIMITS = { newsMaxItems: 5, headlineMaxChars: 120 };
const ctx: Context = { at: new Date(END + 60_000).toISOString(), warn: () => undefined };

const story = (id: number, title: string, minutesFromEnd: number, summary?: string): NewsItem => ({
  id,
  url: `https://news.example.com/${id}`,
  title,
  summary,
  coins: [],
  publishedAt: new Date(END + minutesFromEnd * 60_000).toISOString(),
  importanceScore: 50,
});

/** A feed that answers the baseline window and the move window with their own items. */
function feed(baseline: NewsItem[], recent: NewsItem[]): NewsSource {
  return {
    newsForCoin: async () => [],
    newsFeed: async () => ({ items: [], unlinked: [], published: [] }),
    newsByName: async (_name, from) =>
      from.getTime() < END - 2 * MS_PER_HOUR - MS_PER_DAY ? baseline : recent,
  };
}

const collect = async (source: NewsSource, tagged = new Set<string>(), move = MOVE) =>
  (await collectNameNews(move, source, SETTINGS, LIMITS, tagged, ctx)).drafts;

describe('news that names the token without a coin tag', () => {
  it('shows a story that names the token inside the move window, labelled as during the move', async () => {
    const found = story(1, 'Trump Accounts token gets a $2.4 billion boost', -33);
    const drafts = await collect(feed([], [found]));
    expect(drafts).toHaveLength(1);
    expect(drafts[0]).toMatchObject({
      kind: 'news',
      label: nameNewsLabel('during'),
      value: found.title,
      source: { url: found.url },
    });
  });

  it('labels a story before the window starts as before, and one after the move as after', async () => {
    const drafts = await collect(
      feed(
        [],
        [
          story(1, 'Trump Accounts token opens on Monday', -90),
          story(2, 'TA: Trump Accounts listing is delayed', -10),
          story(3, 'Trump Accounts token: what happened next', 30),
        ],
      ),
    );
    expect(drafts.map((draft) => draft.label).sort()).toEqual(
      [nameNewsLabel('before'), nameNewsLabel('during'), nameNewsLabel('after')].sort(),
    );
  });

  it('drops a name that the feed names often before the move', async () => {
    const baseline = [1, 2, 3].map((id) => story(id, 'Trump Accounts again', -(id * 60 * 24)));
    const drafts = await collect(feed(baseline, [story(9, 'Trump Accounts boost', -30)]));
    expect(drafts).toEqual([]);
  });

  it('drops a name whose baseline page reached its limit', async () => {
    const full = Array.from({ length: SETTINGS.nameBaselineLimit }, (_, id) =>
      story(id, 'Something else', -(id + 1) * 60),
    );
    const drafts = await collect(feed(full, [story(900, 'Trump Accounts boost', -30)]));
    expect(drafts).toEqual([]);
  });

  it('counts a name as common only by the stories that name it in their title or summary', async () => {
    const body = [1, 2, 3, 4].map((id) => story(id, 'Overdose deaths surge', -(id * 60 * 24)));
    const drafts = await collect(feed(body, [story(9, 'Trump Accounts token boost', -30)]));
    expect(drafts).toHaveLength(1);
  });

  it('drops a story that holds the name only in its body, and one the coin query already has', async () => {
    const drafts = await collect(
      feed(
        [],
        [story(1, 'Oregon overdose deaths surge', -20), story(2, 'Trump Accounts boost', -30)],
      ),
      new Set(['https://news.example.com/2']),
    );
    expect(drafts).toEqual([]);
  });

  it('asks nothing for a token whose name is its symbol, and drops the items when the call fails', async () => {
    let calls = 0;
    const counting: NewsSource = {
      ...feed([], []),
      newsByName: async () => {
        calls++;
        throw new Error('down');
      },
    };
    expect(
      await collect(counting, new Set(), { ...MOVE, token: { ...MOVE.token, name: 'ta' } }),
    ).toEqual([]);
    expect(calls).toBe(0);
    expect(await collect(counting)).toEqual([]);
    expect(calls).toBe(1);
  });
});

describe('a story that shares the name of the token but is about something else', () => {
  const JUP: Move = {
    ...MOVE,
    token: { symbol: 'JUP', name: 'Jupiter', mint: 'J'.repeat(32) },
    window: '24h',
  };

  it('drops a campus and a planet named Jupiter, and keeps the stories about the JUP token', async () => {
    const campus = story(
      1,
      'Two more buildings topped out at Project Jupiter campus in New Mexico',
      -60,
    );
    const planet = story(
      2,
      'Fantastical Plan To Explore Ice Planet Ceres, Solar System Water Moons',
      -120,
      'Missions to the moons of Jupiter and Saturn could look for water.',
    );
    const perps = story(3, 'Phoenix Overtakes Jupiter in Solana Perps Open Interest', -30);
    const report = story(
      4,
      'Jupiter 2026 Annual Report: Business Is Booming, but What Supports the Value of the JUP Token?',
      -90,
    );
    // The baseline call asks for its own limit; the window call gets the stories.
    const source: NewsSource = {
      ...feed([], []),
      newsByName: async (_name, _from, _to, limit) =>
        limit === SETTINGS.nameBaselineLimit ? [] : [campus, planet, perps, report],
    };
    const drafts = await collect(source, new Set(), JUP);
    expect(drafts.map((draft) => draft.value).sort()).toEqual([perps.title, report.title].sort());
  });

  it('takes the symbol in capitals as a word, not inside another word or in lower case', () => {
    const words: string[] = [];
    expect(
      inTokenContext({ title: 'Jupiter adds $JUP rewards', summary: undefined }, 'JUP', words),
    ).toBe(true);
    expect(inTokenContext({ title: 'Jupiter JUMPS again', summary: undefined }, 'JUP', words)).toBe(
      false,
    );
    expect(
      inTokenContext({ title: 'Jupiter, jup and the moons', summary: undefined }, 'JUP', words),
    ).toBe(false);
  });
});

describe('namesToken', () => {
  it('matches the name as a whole word, any case, in the title or the summary', () => {
    expect(namesToken({ title: 'TRUMP ACCOUNTS grow', summary: undefined }, 'Trump Accounts')).toBe(
      true,
    );
    expect(namesToken({ title: 'Big news', summary: 'on heartbeat.' }, 'Heartbeat')).toBe(true);
    expect(namesToken({ title: 'Heartbeats rise', summary: undefined }, 'Heartbeat')).toBe(false);
  });
});
