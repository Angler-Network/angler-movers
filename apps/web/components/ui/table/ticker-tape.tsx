'use client';

import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import Link from 'next/link';
import { type CSSProperties, useEffect, useRef, useState } from 'react';
import { pctDirection, signedPctText, TONE } from '@/src/lib/format/format.ts';

const ARROW = {
  up: { Icon: ArrowUpRight, label: 'Up' },
  down: { Icon: ArrowDownRight, label: 'Down' },
  flat: { Icon: Minus, label: 'Flat' },
} as const;

export interface TapeItem {
  symbol: string;
  mint: string;
  /** The price as the table shows it, already formatted. */
  price: string;
  change24h: number;
}

/** Pixels a second the tape moves: slow enough to read a symbol and its change. */
const SPEED = 40;
const MIN_COPIES = 2;

function Pill({ item, focusable }: { item: TapeItem; focusable: boolean }) {
  const direction = pctDirection(item.change24h);
  const { Icon, label } = ARROW[direction];
  return (
    <li className="flex shrink-0 items-center pr-2">
      <Link
        href={`/token/${item.mint}`}
        tabIndex={focusable ? undefined : -1}
        className="flex items-center gap-1.5 whitespace-nowrap rounded-md px-2 py-0.5 transition-colors hover:bg-app-chip"
      >
        <span className="text-[13px] font-semibold text-app-ink">{item.symbol}</span>
        <span className="text-[13px] tabular-nums text-app-ink">{item.price}</span>
        <span
          className={`inline-flex items-center gap-0.5 text-[13px] font-medium tabular-nums ${TONE[direction]}`}
        >
          <span className="text-[11px] font-normal text-app-faint">24h</span>
          {signedPctText(item.change24h)}
          <Icon className="size-3" aria-label={label} />
        </span>
      </Link>
    </li>
  );
}

/**
 * The ticker tape of Angler Trade: the watched tokens with their price and 24 h change, moving left
 * in a loop. It pauses under the pointer, stands still for a reader who asked for less motion, and
 * both edges fade so a pill passing under them never looks cut.
 */
export function TickerTape({ items }: { items: readonly TapeItem[] }) {
  const viewport = useRef<HTMLDivElement>(null);
  const group = useRef<HTMLUListElement>(null);
  const [layout, setLayout] = useState({ copies: MIN_COPIES, width: 0 });
  useEffect(() => {
    const outer = viewport.current;
    const inner = group.current;
    if (!outer || !inner) return;
    const measure = () => {
      const width = inner.scrollWidth;
      if (!width) return;
      const copies = Math.max(MIN_COPIES, Math.ceil(outer.clientWidth / width) + 1);
      setLayout((now) =>
        now.copies === copies && Math.abs(now.width - width) < 1 ? now : { copies, width },
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(outer);
    observer.observe(inner);
    return () => observer.disconnect();
  }, []);
  if (items.length === 0) return null;
  return (
    <div
      ref={viewport}
      className="ticker-tape min-w-0 flex-1 overflow-hidden [mask-image:linear-gradient(90deg,transparent,#000_48px,#000_calc(100%-48px),transparent)]"
    >
      <div
        className="ticker-tape-track flex w-max"
        style={
          {
            '--tape-duration': `${layout.width / SPEED}s`,
            '--tape-shift': `${-100 / layout.copies}%`,
          } as CSSProperties
        }
      >
        <ul
          ref={group}
          aria-label="Tokens that moved: price and change over 24 hours"
          className="flex shrink-0 items-center"
        >
          {items.map((item) => (
            <Pill key={item.mint} item={item} focusable />
          ))}
        </ul>
        {Array.from({ length: layout.copies - 1 }, (_, copy) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: the copies are identical and never reorder.
          <ul key={copy} aria-hidden className="flex shrink-0 items-center">
            {items.map((item) => (
              <Pill key={item.mint} item={item} focusable={false} />
            ))}
          </ul>
        ))}
      </div>
    </div>
  );
}
