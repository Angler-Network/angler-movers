import type { SplitView } from '@angler-movers/core';
import { formatTime, formatValue, MINUS } from '@/src/core';

const WHOLE = 100;

/** "05:06 UTC": the clock of a time; the date is said once, on the publication. */
const clock = (iso: string) => formatTime(iso).split(',')[0] ?? iso;

const price = (usd: number) => formatValue({ kind: 'price', value: usd, unit: 'usd' });
/** A share of the move in whole percent: a split is read at a glance, not to the decimal. */
const pct = (value: number) => {
  const rounded = Math.round(value);
  return `${rounded < 0 ? MINUS : ''}${Math.abs(rounded)}%`;
};
const change = (value: number) => formatValue({ kind: 'price_change', value, unit: 'pct' });
/** The width of a segment: a share past the whole move fills the bar, one below none is empty. */
const width = (share: number) => `${Math.min(WHOLE, Math.max(0, share))}%`;

/** The sentence of a split, as a reader says it. */
export function splitSentence(split: SplitView, subject = 'the news'): string {
  const move = split.changePct >= 0 ? 'rise' : 'drop';
  if (split.kind === 'flat' || split.beforePct === undefined || split.afterPct === undefined) {
    return `Too small to split: the price changed ${change(split.changePct)}, under ${split.flatPct}%.`;
  }
  if (split.beforePct > WHOLE) {
    return `The price went past the whole ${move} before ${subject} (${pct(split.beforePct)}), then turned back after it (${pct(split.afterPct)}).`;
  }
  if (split.beforePct < 0) {
    return `The price first went the other way before ${subject} (${pct(split.beforePct)}); the whole ${move} came after it (${pct(split.afterPct)}).`;
  }
  return `${pct(split.beforePct)} of the ${move} came before ${subject}, ${pct(split.afterPct)} after it.`;
}

/**
 * How much of a move came before a news item and how much after: one bar in two parts with the
 * shares, and under it the three prices it is computed from, each with the time it stands for, so
 * a reader can check the split. A flat move shows the words "too small to split" and no bar.
 */
export function SplitBar({
  split,
  title,
  compact = false,
}: {
  split: SplitView;
  /** What the bar is about, above it; none on a card. */
  title?: string;
  compact?: boolean;
}) {
  const sentence = splitSentence(split, compact ? 'the first news item' : 'the news');
  const isSplit = split.kind === 'split' && split.beforePct !== undefined;
  return (
    <figure className="text-body">
      {title && (
        <figcaption className="mb-1 font-semibold [overflow-wrap:anywhere]">{title}</figcaption>
      )}
      <p className={compact ? 'text-label text-app-muted' : ''}>{sentence}</p>
      {isSplit && (
        <div
          aria-hidden
          className={`relative mt-1.5 flex overflow-hidden rounded-full bg-app-chip ${compact ? 'h-1.5' : 'h-2.5'}`}
        >
          <span className="bg-app-warn" style={{ width: width(split.beforePct ?? 0) }} />
          <span className="flex-1 bg-app-faint/40" />
        </div>
      )}
      {isSplit && !compact && (
        <p aria-hidden className="mt-0.5 flex justify-between text-label text-app-muted">
          <span>Before the news</span>
          <span>After</span>
        </p>
      )}
      {!compact && (
        <dl className="mt-2 grid grid-cols-1 gap-x-4 gap-y-0.5 text-label text-app-muted sm:grid-cols-3">
          <div>
            <dt className="inline">Start: </dt>
            <dd className="inline tabular-nums">
              {price(split.start.usd)} at {clock(split.start.at)}
            </dd>
          </div>
          {split.published && (
            <div>
              <dt className="inline">When published ({formatTime(split.publishedAt)}): </dt>
              <dd className="inline tabular-nums">
                {price(split.published.usd)}, the close at {clock(split.published.at)}
              </dd>
            </div>
          )}
          <div>
            <dt className="inline">End: </dt>
            <dd className="inline tabular-nums">
              {price(split.end.usd)} at {clock(split.end.at)} ({change(split.changePct)})
            </dd>
          </div>
          <div className="sm:col-span-3">
            <dt className="sr-only">Read from</dt>
            <dd>
              Each price is the close of the last candle that had ended by then ({split.candles}).
            </dd>
          </div>
        </dl>
      )}
    </figure>
  );
}
