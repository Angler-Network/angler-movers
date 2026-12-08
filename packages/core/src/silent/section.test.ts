import { describe, expect, it } from 'vitest';
import { checkGrounding } from '../note/grounding.ts';
import { evidenceById, toPlainText } from '../note/placeholders.ts';
import { LABELS } from './labels.ts';
import { SECTION_TITLE, silentSection } from './section.ts';
import { type Parts, silentEvidence } from './testing.ts';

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
    expect(opening).toMatch(/^No news in the Angler feed in 2026-12-07T10:00:00.000Z to /);
    expect(opening).toContain('the Angler feed returned 0 items for this token in this window');
    expect(opening).toContain('request needs an Angler key');
  });

  it('lists a cause only when its evidence exists', () => {
    const bare = textOf({ pool: false, large: false, liquidity: false }).join('\n');
    expect(bare).not.toMatch(/new pool|Trades above|largest holders|reserve/);
    const full = textOf({ holderShare: 70 }).join('\n');
    expect(full).toMatch(/new pool of this token was created at 2026-12-08T04:00:00.000Z/);
    expect(full).toMatch(
      /Trades above \$1K.*7 between .* 5 buys worth \$21K and 2 sells worth \$4K/,
    );
    expect(full).toMatch(/largest holders Coingecko lists, 10 in all, hold 70%/);
  });

  it('has no section for a token with a news item, even when the Angler check is there', () => {
    expect(silentSection(silentEvidence({ withNews: true }))).toBeUndefined();
  });

  it('states the current liquidity and that no history exists, and no change', () => {
    const text = textOf({}).join('\n');
    expect(text).toMatch(/top pool holds \$250K in reserve now/);
    expect(text).toMatch(/gives no liquidity history, so no change in liquidity is stated/);
    expect(text).not.toMatch(/increased|decreased|dropped|rose|fell|removed|added liquidity/i);
  });

  it('says what the trades route covers and whether it covers the window', () => {
    expect(textOf({}).join('\n')).toMatch(
      /only recent trades.*These trades do not cover the whole window of the move\./,
    );
    expect(textOf({ covers: true }).join('\n')).toMatch(
      /These trades cover the whole window of the move\./,
    );
  });

  it('writes whether the window is covered as a sentence: no figure, no link on a yes or no', () => {
    const evidence = silentEvidence({});
    const sentence = silentSection(evidence)?.sentences.find((item) =>
      /These trades/.test(item.text),
    );
    expect(sentence?.text).not.toMatch(/\{e\d+\}/);
    expect(sentence?.evidence).toHaveLength(1);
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

  it('cites every figure of a sentence', () => {
    const evidence = silentEvidence({ holderShare: 80 });
    for (const sentence of silentSection(evidence)?.sentences ?? []) {
      const shown = [...sentence.text.matchAll(/\{(e\d+)\}/g)].map((match) => match[1]);
      for (const id of shown) expect(sentence.evidence).toContain(id);
    }
  });
});
