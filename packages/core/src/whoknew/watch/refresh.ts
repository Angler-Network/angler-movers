import type { Evidence } from '../../data-model.ts';
import { numberKeyed } from '../../evidence/collect/draft.ts';
import { iso } from '../../util/time.ts';
import type { After } from '../analysis/after.ts';
import { type BuildDeps, priceAfter } from '../analysis/pool-evidence.ts';
import type { WhoKnewNote } from '../note-schema.ts';
import { withPrices } from '../view/flow-chart.ts';
import { afterSentences } from '../view/sentences/after-sentences.ts';
import { afterSummary } from '../view/sentences/pool-summary.ts';

const idNumber = (id: string) => Number(id.slice(1));
const evidenceId = (n: number): `e${number}` => `e${n}`;

/**
 * The stored note with the price after of each pool read again, and nothing else changed: the
 * buyers, the coverage and every other sentence stay as they were posted. Each pool's price-after
 * items and sentences are replaced where they stood. Undefined when the note keeps no record of
 * where they stand (a note stored before it did), or when the candles of any pool cannot be read:
 * a partial refresh would mix two readings, so the stored note is kept.
 */
export async function refreshPriceAfter(
  note: WhoKnewNote,
  deps: BuildDeps,
): Promise<WhoKnewNote | undefined> {
  const parts = note.priceAfter?.pools;
  if (!note.priceAfter || !parts || parts.length === 0) return undefined;
  const nowMs = deps.now();
  const publishedAt = Date.parse(note.news.publishedAt);
  const byId = new Map(note.evidence.map((item) => [item.id, item]));

  const reads: After[] = [];
  for (const part of parts) {
    const address = byId.get(part.pool)?.value;
    if (typeof address !== 'string') return undefined;
    const after = await priceAfter(address, publishedAt, nowMs, deps);
    if (!after.read) return undefined;
    reads.push(after);
  }

  const dropped = new Set(parts.flatMap((part) => part.items));
  const kept = note.evidence.filter((item) => !dropped.has(item.id));
  const first = Math.max(0, ...note.evidence.map((item) => idNumber(item.id))) + 1;
  const items = reads.flatMap((after, index) =>
    after.items.map(({ key, draft }) => ({ key: `r${index}.${key}`, draft })),
  );
  const numbered = numberKeyed(items, deps.warn);
  const added: Evidence[] = numbered.evidence.map((item) => ({
    ...item,
    id: evidenceId(first + idNumber(item.id) - 1),
  }));
  const ids = new Map<string, string>(
    [...numbered.ids].map(([key, id]) => [key, evidenceId(first + idNumber(id) - 1)]),
  );
  for (const [index, part] of parts.entries()) ids.set(`r${index}.address`, part.pool);

  const sentences = parts.map((_part, index) =>
    afterSentences(`r${index}`, reads[index] ?? { candles: 0, complete: false, read: true }, ids),
  );
  if (sentences.some((s) => s.length === 0)) return undefined;

  // Each pool's new sentences go where its first old one stood; the brief indexes follow.
  const out: WhoKnewNote['draft']['sentences'] = [];
  const moved = new Map<number, number>();
  const placed = parts.map((): number[] => []);
  const briefNew: number[] = [];
  note.draft.sentences.forEach((sentence, index) => {
    const owner = parts.findIndex((part) => part.sentences.includes(index));
    if (owner < 0) {
      moved.set(index, out.length);
      out.push(sentence);
      return;
    }
    if (index !== Math.min(...(parts[owner]?.sentences ?? []))) return;
    for (const tagged of sentences[owner] ?? []) {
      placed[owner]?.push(out.length);
      if (tagged.brief) briefNew.push(out.length);
      out.push(tagged.sentence);
    }
  });

  const summary = note.summary?.map((pool) => {
    const index = parts.findIndex((part) => part.pool === pool.pool);
    const { after: _old, ...rest } = pool;
    return index < 0 ? pool : { ...rest, ...afterSummary(`r${index}`, ids) };
  });

  const complete = reads.every((after) => after.complete);
  const chartRead = note.chart && reads[parts.findIndex((part) => part.pool === note.chart?.pool)];
  return {
    ...note,
    ...(note.chart && chartRead && { chart: withPrices(note.chart, chartRead.prices) }),
    draft: { ...note.draft, sentences: out },
    evidence: [...kept, ...added],
    ...(summary && { summary }),
    ...(note.brief && {
      brief: [
        ...note.brief.flatMap((index) => {
          const next = moved.get(index);
          return next === undefined ? [] : [next];
        }),
        ...briefNew,
      ].sort((a, b) => a - b),
    }),
    priceAfter: {
      horizonEndsAt: note.priceAfter.horizonEndsAt,
      complete,
      refreshedAt: iso(nowMs),
      pools: parts.map((part, index) => ({
        pool: part.pool,
        items: [...ids].filter(([key]) => key.startsWith(`r${index}.after.`)).map(([, id]) => id),
        sentences: placed[index] ?? [],
      })),
    },
  };
}
