import { describe, expect, it } from 'vitest';
import { span } from '../../lib/format/span.ts';
import { detectToNote, leadEnd, leadOf, newsSeenToNote, spanText } from './note-lead.ts';

const AT = '2026-12-13T14:02:11.000Z';
const after = (ms: number) => new Date(Date.parse(AT) + ms).toISOString();

describe('the time from a trigger to its note', () => {
  it('is the time between the two stored instants', () => {
    expect(leadOf(AT, after(89_000))).toEqual({ from: AT, to: after(89_000), ms: 89_000 });
  });

  it.each([
    ['no start', undefined, after(1_000)],
    ['no end', AT, undefined],
    ['an unreadable start', 'not a time', after(1_000)],
    ['an end before the start (clock skew)', AT, after(-1_000)],
    ['the same instant twice (a fixture copies its detection time)', AT, AT],
  ])('is null for %s', (_name, from, to) => {
    expect(leadOf(from, to)).toBeNull();
  });

  it('reads the detection and the note of a move note', () => {
    const lead = detectToNote({ move: { detectedAt: AT }, createdAt: after(16_082), demo: false });
    expect(lead?.ms).toBe(16_082);
  });

  it('skips a demo note: a recorded detection and a replayed note', () => {
    const replayed = { move: { detectedAt: AT }, createdAt: after(468_120_151), demo: true };
    expect(detectToNote(replayed)).toBeNull();
  });

  it('skips a Who knew note that stores no ingest time', () => {
    expect(newsSeenToNote({ news: {}, createdAt: AT, demo: false })).toBeNull();
  });

  it('reads the ingest time of a Who knew note when it is stored', () => {
    const news = { ingestedAt: AT };
    expect(newsSeenToNote({ news, createdAt: after(134_000), demo: false })?.ms).toBe(134_000);
  });
});

describe('how a lead reads', () => {
  it.each([
    [16_082, '16 s'],
    [89_000, '1 min 29 s'],
    [134_000, '2 min 14 s'],
  ])('%i ms is %s', (ms, text) => {
    expect(span(ms)).toBe(text);
  });

  it('drops the day of the end on the day of the start', () => {
    expect(leadEnd({ from: AT, to: after(89_000) })).toBe('14:03:40 UTC');
  });

  it('drops the day of an end with fewer digits of a second on the same day', () => {
    expect(leadEnd({ from: '2026-12-13T23:00:00Z', to: '2026-12-13T23:00:30.5Z' })).toBe(
      '23:00:30 UTC',
    );
  });

  it('keeps the day of an end in the next month', () => {
    expect(leadEnd({ from: '2026-11-30T23:59:50.000Z', to: '2026-12-01T00:00:20.000Z' })).toBe(
      '1 Dec 2026, 00:00:20 UTC',
    );
  });

  it('keeps the day of an end on the next day', () => {
    expect(leadEnd({ from: '2026-12-13T23:59:50.000Z', to: '2026-12-14T00:00:20.000Z' })).toBe(
      '14 Dec 2026, 00:00:20 UTC',
    );
  });
});

describe('the time of a run step', () => {
  const START = '2026-12-13T18:58:32.000Z';

  it('says how long a step took when it took a second or more', () => {
    expect(spanText({ startedAt: START, endedAt: '2026-12-13T18:58:51.000Z' })).toBe(
      '13 Dec 2026, 18:58:32 UTC, took 19 s',
    );
  });

  it('claims no length for a step under half a second or with no end', () => {
    expect(spanText({ startedAt: START, endedAt: '2026-12-13T18:58:32.300Z' })).toBe(
      '13 Dec 2026, 18:58:32 UTC',
    );
    expect(spanText({ startedAt: START })).toBe('13 Dec 2026, 18:58:32 UTC');
  });
});
