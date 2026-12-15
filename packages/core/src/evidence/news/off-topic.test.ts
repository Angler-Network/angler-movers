import { describe, expect, it } from 'vitest';
import type { Evidence, Note } from '../../data-model.ts';
import { feedUnreadItems } from '../silent/evidence.ts';
import { splitNewsLabels } from '../split/items.ts';
import { nameNewsLabel } from './name-news.ts';
import { withoutOffTopicNames } from './off-topic.ts';

const WORDS = ['token', 'solana', 'swap', 'perps'];
const SOURCE = {
  provider: 'angler',
  url: 'https://news.test/x',
  fetchedAt: '2026-12-12T22:15:00Z',
} as const;

const item = (
  id: string,
  kind: Evidence['kind'],
  label: string,
  value: string | number,
): Evidence =>
  ({
    id,
    kind,
    label,
    value,
    unit: typeof value === 'number' ? 'pct' : 'text',
    source: SOURCE,
  }) as Evidence;

/** The five name stories of the live JUP note of 12 Dec 22:00, and the split share of each. */
const HEADLINES = {
  e22: 'Jupiter上线Adaptive Swap测试版，大额兑换仅在拆单更有利时自动拆分',
  e23: 'Two more buildings topped out at Project Jupiter campus in New Mexico',
  e24: 'Phoenix Overtakes Jupiter in Solana Perps Open Interest',
  e25: 'Jupiter 2026 Annual Report: Business Is Booming on Multiple Fronts, but What Supports the Value of the JUP Token?',
  e26: 'Fantastical Plan To Explore Ice Planet Ceres, Solar System Water Moons',
};
const news = Object.entries(HEADLINES).map(([id, title]) =>
  item(id, 'news', nameNewsLabel('before'), title),
);
const shares = Object.entries(HEADLINES).map(([id, title]) =>
  item(`s${id}`, 'news_split', splitNewsLabels(title).before, 50),
);

const note = {
  id: 'jup',
  move: { token: { symbol: 'JUP', name: 'Jupiter', mint: 'J'.repeat(32) } },
  draft: { headline: '{e1}: {e5}', sentences: [{ text: 'JUP rose {e5}.', evidence: ['e5'] }] },
  evidence: [
    item('e1', 'token', 'Token', 'JUP'),
    item('e5', 'price_change', 'Change', 6.2),
    ...news,
    ...shares,
  ],
  sections: [
    {
      title: 'Before and after the news',
      sentences: [
        { text: 'The top pool price went from {e5}.', evidence: ['e5'] },
        ...Object.keys(HEADLINES).map((id) => ({
          text: `{s${id}} of the rise came before {${id}}.`,
          evidence: [`s${id}`, id],
        })),
      ],
    },
  ],
} as unknown as Note;

describe('a stored note without the name stories about something else', () => {
  it('drops the campus and the planet, with their split shares and sentences, and keeps the JUP stories', () => {
    const shown = withoutOffTopicNames(note, WORDS);
    const titles = shown.evidence.filter((e) => e.kind === 'news').map((e) => e.value);
    expect(titles).toEqual([HEADLINES.e22, HEADLINES.e24, HEADLINES.e25]);
    expect(shown.evidence.map((e) => e.id)).not.toContain('se23');
    expect(shown.sections?.[0]?.sentences.map((s) => s.evidence[1])).toEqual([
      undefined,
      'e22',
      'e24',
      'e25',
    ]);
    expect(shown.draft).toEqual(note.draft);
  });

  it('drops every name story when the note says the Angler feed could not be read', () => {
    const unread = feedUnreadItems(
      'https://news.test/x',
      SOURCE.fetchedAt,
      'Angler could not be reached.',
    ).map((draft, index) => ({ ...draft, id: `u${index}` }) as Evidence);
    const shown = withoutOffTopicNames({ ...note, evidence: [...note.evidence, ...unread] }, WORDS);
    expect(shown.evidence.filter((e) => e.kind === 'news' || e.kind === 'news_split')).toEqual([]);
    expect(shown.sections).toEqual([]);
    expect(shown.evidence.filter((e) => e.kind === 'news_check')).toHaveLength(unread.length);
  });

  it('leaves a note as it was when its own text cites one of them', () => {
    const cited = {
      ...note,
      draft: { ...note.draft, sentences: [{ text: 'A story: {e23}.', evidence: ['e23'] }] },
    };
    expect(withoutOffTopicNames(cited, WORDS)).toBe(cited);
  });
});
