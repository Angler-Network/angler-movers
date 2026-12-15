import { describe, expect, it } from 'vitest';
import type { Evidence } from '../../data-model.ts';
import { checkGrounding } from '../../note/grounding.ts';
import { evidenceById, toPlainText } from '../../note/render/placeholders.ts';
import { type Parts, silentEvidence } from '../../testing/silent.ts';
import { POOL_CREATED_LABEL } from '../items/coingecko-items.ts';
import { LABELS } from './labels.ts';
import { LEFT_OUT_TITLE, leftOutSection, SECTION_TITLE, silentSection } from './section.ts';

/** What the section must never say: it claims an empty feed in a window, not an empty world. */
const FORBIDDEN = /no news (exists?|at all|anywhere)|there is no news|nothing was published/i;

function textOf(parts: Parts): string[] {
  const evidence = silentEvidence(parts);
  const section = silentSection(evidence);
  const byId = evidenceById(evidence);
  return (section?.sentences ?? []).map((sentence) => toPlainText(sentence.text, byId));
}

describe('silentSection causes', () => {
  it('has no section when the evidence holds no Angler check', () => {
    expect(silentSection(silentEvidence({ news: false }))).toBeUndefined();
  });

  it('states the window and the number of items, as "no news in the Angler feed"', () => {
    const [opening] = textOf({ pool: false, large: false, liquidity: false });
    expect(opening).toMatch(
      /^No news in the Angler feed in 7 Dec 2026, 10:00 UTC to 8 Dec 2026, 10:00 UTC:/,
    );
    expect(opening).not.toMatch(/\d:\d\d:\d\d|\.\d{3}Z/);
    expect(opening).toContain(
      'the Angler API returned 0 items that have this token as their subject in this window',
    );
    expect(opening).toContain(
      'The count comes from an Angler API request that needs an Angler key',
    );
    expect(opening).toContain('The linked page is the public Angler news feed');
  });

  it('says in demo mode that the count is a recorded API response, not a request that needs a key', () => {
    const evidence = silentEvidence({});
    const opening = (demo: boolean) =>
      toPlainText(
        silentSection(evidence, { demo })?.sentences[0]?.text ?? '',
        evidenceById(evidence),
      );
    expect(opening(false)).toContain('needs an Angler key');
    expect(opening(true)).toContain('recorded Angler API response');
    expect(opening(true)).not.toContain('Angler key');
  });

  it('does not state the creation of a pool again when the note already states it for its top pool', () => {
    const evidence = silentEvidence({});
    const created = evidence.find((item) => item.label === LABELS.poolCreated);
    const withTop = [
      ...evidence,
      {
        ...(created as Evidence),
        id: `e${evidence.length + 1}`,
        kind: 'pool' as const,
        label: POOL_CREATED_LABEL,
      },
    ];
    const text = (items: Evidence[]) =>
      (silentSection(items)?.sentences ?? [])
        .map((sentence) => toPlainText(sentence.text, evidenceById(items)))
        .join('\n');
    expect(text(evidence)).toMatch(/new pool of this token/);
    expect(text(withTop)).not.toMatch(/new pool of this token|was created at/);
  });

  it('lists a cause only when its evidence exists', () => {
    const bare = textOf({ pool: false, large: false, liquidity: false }).join('\n');
    expect(bare).not.toMatch(/new pool|Trades above|largest holders|reserve/);
    const full = textOf({ holderShare: 70 }).join('\n');
    expect(full).toMatch(
      /new pool of this token, which holds \$42\.40K in reserve now, was created at 8 Dec 2026, 04:00 UTC/,
    );
    expect(full).toMatch(
      /Trades above \$1\.00K.*7 between .* 5 buys worth \$21\.00K and 2 sells worth \$4\.00K/,
    );
    expect(full).toMatch(/largest holders CoinGecko lists, 10 in all, hold 70\.00%/);
  });

  it('has no section for a token with a news item, even when the Angler check is there', () => {
    expect(silentSection(silentEvidence({ withNews: true }))).toBeUndefined();
  });

  it('states the current liquidity and that no history exists, and no change', () => {
    const text = textOf({}).join('\n');
    expect(text).toMatch(/top pool holds \$250\.00K in reserve now/);
    expect(text).toMatch(/gives no liquidity history, so no change in liquidity is stated/);
    expect(text).not.toMatch(/increased|decreased|dropped|rose|fell|removed|added liquidity/i);
  });

  it('says whether the trades cover the window, and states no limit of the API', () => {
    const uncovered = textOf({}).join('\n');
    expect(uncovered).toMatch(/These trades do not cover the whole window of the move/);
    expect(uncovered).not.toMatch(/only recent trades|no wallet stream/);
    expect(textOf({ covers: true }).join('\n')).toMatch(
      /These trades cover the whole window of the move\./,
    );
  });
});

describe('silentSection wording and grounding', () => {
  const variants: Parts[] = [
    {},
    { holderShare: 80 },
    { covers: true },
    { pool: false },
    { large: false, pool: false },
    { liquidity: false, large: false, pool: false },
  ];

  it.each(variants)('never claims that no news exists (%o)', (parts) => {
    for (const line of textOf(parts)) expect(line).not.toMatch(FORBIDDEN);
  });

  it('keeps the forbidden phrase out of every item label and the title', () => {
    for (const label of Object.values(LABELS)) expect(label).not.toMatch(FORBIDDEN);
    expect(SECTION_TITLE).not.toMatch(FORBIDDEN);
  });

  it.each(variants)('passes the grounding check: no figure without a source (%o)', (parts) => {
    const evidence = silentEvidence(parts);
    const section = silentSection(evidence);
    if (!section) throw new Error('no section');
    const result = checkGrounding(
      { headline: section.title, sentences: section.sentences },
      evidence,
    );
    expect(result).toEqual({ ok: true });
  });
});

describe('leftOutSection', () => {
  const left = (count: number): Evidence[] => [
    {
      id: 'e1',
      kind: 'news_check',
      label: LABELS.newsLeftOut,
      value: count,
      unit: 'count',
      source: {
        provider: 'angler',
        url: 'https://news.example.com/news',
        endpoint: '/v1/news?coin=EXA',
        fetchedAt: '2026-12-08T10:00:00.000Z',
      },
    },
  ];

  it('says how many items are not counted, from the evidence, and is grounded', () => {
    const evidence = left(2);
    const section = leftOutSection(evidence);
    expect(section?.title).toBe(LEFT_OUT_TITLE);
    const [sentence] = section?.sentences ?? [];
    expect(toPlainText(sentence?.text ?? '', evidenceById(evidence))).toMatch(
      /^2 more Angler items tagged with this token .* mention it in passing/,
    );
    expect(
      checkGrounding({ headline: LEFT_OUT_TITLE, sentences: section?.sentences ?? [] }, evidence)
        .ok,
    ).toBe(true);
  });

  it('has no section when the evidence holds no count', () => {
    expect(leftOutSection([])).toBeUndefined();
  });
});
