import { describe, expect, it } from 'vitest';
import type { SubjectField } from '../arrival/subject/subject-match.ts';
import type { Move } from '../data-model.ts';
import { checkGrounding } from '../note/grounding.ts';
import type { NewsEntity, NewsFeed, NewsItem, NewsSource } from '../sources/angler/index.ts';
import { silentEvidence } from '../testing/silent.ts';
import { buildFollowUp, OUTCOME_TEXT } from './build.ts';
import { classify } from './classify.ts';
import { followUpDue } from './run.ts';
import { createMemoryFollowUpStore } from './store.ts';

const subjectFields: SubjectField[] = ['title', 'summary'];
const TOKEN = { symbol: 'EXA', name: 'Example', mint: 'mint1' };
const FIRST_LOOK = new Date('2026-12-08T10:00:00.000Z');
const CHECK_END = new Date('2026-12-08T11:00:00.000Z');
const OWN: NewsEntity = { type: 'coin', name: 'Example', symbol: 'EXA', role: 'primary' };

function news(publishedAt: string, ingestedAt: string | undefined, entities = [OWN]): NewsItem {
  return {
    id: 7,
    title: 'Example lists on a new venue',
    url: 'https://news.example.com/a',
    coins: ['EXA'],
    entities,
    coinNames: { EXA: 'Example' },
    publishedAt,
    ...(ingestedAt !== undefined && { ingestedAt }),
    importanceScore: 40,
  };
}

const feedOf = (items: NewsItem[], full = false): NewsFeed & { full: boolean } => ({
  items,
  unlinked: [],
  published: items.map((item) => item.publishedAt),
  full,
});

const WINDOW = {
  firstLook: FIRST_LOOK,
  checkEnd: CHECK_END,
  subjectFields,
};
const check = (items: NewsItem[], full = false) => classify(feedOf(items, full), TOKEN, WINDOW);

describe('one-hour check outcome', () => {
  it('published before the first look, entered the feed after it', () => {
    const verdict = check([news('2026-12-08T09:50:00Z', '2026-12-08T10:20:00Z')]);
    expect(verdict.outcome).toBe('entered_later');
  });

  it('published and entered the feed after the first look', () => {
    const verdict = check([news('2026-12-08T10:30:00Z', '2026-12-08T10:31:00Z')]);
    expect(verdict.outcome).toBe('published_after');
  });

  it('both times before the first look: the first match missed it', () => {
    const verdict = check([news('2026-12-08T09:00:00Z', '2026-12-08T09:01:00Z')]);
    expect(verdict.outcome).toBe('check_first_match');
  });

  it('a feed with no item about the token and room on the page: no match', () => {
    expect(check([])).toEqual({ outcome: 'no_match', matched: 0 });
  });

  it('times that disagree, a missing feed time, a full page or a failed read: unclear', () => {
    expect(check([news('2026-12-08T10:30:00Z', '2026-12-08T10:00:00Z')])).toMatchObject({
      outcome: 'unclear',
      reason: 'times_disagree',
    });
    expect(check([news('2026-12-08T10:30:00Z', undefined)])).toMatchObject({
      outcome: 'unclear',
      reason: 'no_time',
    });
    expect(check([], true)).toMatchObject({ outcome: 'unclear', reason: 'page_full' });
    expect(classify(undefined, TOKEN, WINDOW)).toMatchObject({
      outcome: 'unclear',
      reason: 'read_failed',
    });
  });

  it('an item that entered the feed after the hour is not counted', () => {
    expect(check([news('2026-12-08T10:30:00Z', '2026-12-08T12:00:00Z')]).outcome).toBe('no_match');
  });

  it('a ticker-only match is not linked', () => {
    const tagOnly = news('2026-12-08T10:30:00Z', '2026-12-08T10:31:00Z', []);
    const otherName = news('2026-12-08T10:30:00Z', '2026-12-08T10:31:00Z', [
      { type: 'coin', name: 'Another Coin', symbol: 'EXA', role: 'primary' },
    ]);
    const mentioned = news('2026-12-08T10:30:00Z', '2026-12-08T10:31:00Z', [
      { ...OWN, role: 'mentioned' },
    ]);
    expect(check([tagOnly, otherName, mentioned]).outcome).toBe('no_match');
  });

  it('an item the first look rightly left out is not read as a missed match', () => {
    const notSubject = {
      ...news('2026-12-08T09:00:00Z', '2026-12-08T09:01:00Z'),
      title: 'A market wrap of the week',
    };
    expect(check([notSubject]).outcome).toBe('no_match');
  });
});

describe('follow-up text', () => {
  const evidence = silentEvidence();
  const verdicts = [
    check([news('2026-12-08T09:50:00Z', '2026-12-08T10:20:00Z')]),
    check([news('2026-12-08T10:30:00Z', '2026-12-08T10:31:00Z')]),
    check([news('2026-12-08T09:00:00Z', '2026-12-08T09:01:00Z')]),
    check([]),
    check([], true),
  ];

  it.each(verdicts)('states only figures it stores, with the screen text: $outcome', (verdict) => {
    const followUp = buildFollowUp({
      noteId: 'n1',
      verdict,
      firstLook: evidence[0] ?? expect.fail('no window item'),
      firstLookAt: FIRST_LOOK.toISOString(),
      window: { from: '2026-12-07T10:00:00.000Z', to: CHECK_END.toISOString() },
      request: { pageUrl: 'https://news.example.com/news', endpoint: '/v1/news?coin=EXA' },
      checkedAt: CHECK_END.toISOString(),
      firstId: evidence.length + 1,
    });
    const grounding = checkGrounding(
      { headline: 'Check', sentences: followUp.sentences },
      followUp.evidence,
    );
    expect(grounding).toEqual({ ok: true });
    expect(followUp.sentences.map((s) => s.text).join(' ')).toContain(
      OUTCOME_TEXT[verdict.outcome],
    );
    const ids = new Set(evidence.map((item) => item.id));
    expect(followUp.evidence.some((item) => ids.has(item.id))).toBe(false);
  });
});

describe('follow-up run', () => {
  const move: Move = {
    token: TOKEN,
    trigger: 'trending_pool',
    changePct: 30,
    window: '1h',
    detectedAt: FIRST_LOOK.toISOString(),
  };
  const note = { id: 'n1', move, evidence: silentEvidence() };
  const deps = (now: string, newsFeed: NewsSource['newsFeed']) => ({
    config: {
      angler: { baseUrl: 'https://api.example.com', newsLimit: 20, newsPageUrl: 'https://n.ex' },
      arrival: { subjectFields },
      grade: { delaySec: 3600, maxPerRun: 5, maxAttempts: 2 },
    },
    news: { newsFeed },
    store: createMemoryFollowUpStore(),
    now: new Date(now),
    attempts: new Map<string, number>(),
    warn: () => undefined,
  });

  it('waits for the hour, then checks an old note once on the first-look window', async () => {
    const calls: [Date, Date][] = [];
    const read = async (_symbol: string, from: Date, to: Date) => {
      calls.push([from, to]);
      return feedOf([]);
    };
    const early = deps('2026-12-08T10:30:00Z', read);
    expect((await followUpDue([note], early)).waiting).toBe(1);

    const late = deps('2026-12-10T00:00:00Z', read);
    const first = await followUpDue([note], late);
    expect(first.checked.map((item) => item.outcome)).toEqual(['no_match']);
    expect(calls).toEqual([[new Date('2026-12-07T10:00:00.000Z'), CHECK_END]]);
    expect((await followUpDue([note], late)).checked).toEqual([]);
  });

  it('skips a note that had news, and stores "unclear" after the read fails every attempt', async () => {
    const withNews = { ...note, id: 'n2', evidence: silentEvidence({ withNews: true }) };
    const failing = deps('2026-12-08T12:00:00Z', async () => {
      throw new Error('down');
    });
    expect((await followUpDue([note, withNews], failing)).failed).toBe(1);
    const second = await followUpDue([note, withNews], failing);
    expect(second.checked.map((item) => [item.noteId, item.outcome])).toEqual([['n1', 'unclear']]);
  });
});
