'use client';

import { useEffect, useRef, useState } from 'react';
import { MS_PER_MIN } from '@/src/lib/format/time.ts';
import type { FlowChartData } from '@/src/who-knew/flow-chart-data.ts';

const HEIGHT_PX = 340;
const SHADE_ALPHA = 0.14;
const COLORS = [
  'panel',
  'card',
  'ink',
  'muted',
  'faint',
  'hairline',
  'hairline-strong',
  'accent',
  'up',
  'down',
  'warn',
] as const;

/** The colours of the page, so the chart follows its theme. */
function pageColors(): Record<(typeof COLORS)[number], string> {
  const style = getComputedStyle(document.documentElement);
  const read = (name: string) => style.getPropertyValue(`--app-${name}`).trim().replace(/ /g, ', ');
  return Object.fromEntries(COLORS.map((name) => [name, `rgb(${read(name)})`])) as ReturnType<
    typeof pageColors
  >;
}

/** A colour of the page with some transparency, for the shaded window. */
const shade = (color: string) => color.replace(/^rgb\((.*)\)$/, `rgba($1, ${SHADE_ALPHA})`);

type State = 'drawing' | 'ready' | 'unavailable';

/**
 * Buys up and sells down for each minute, the pool price as a line, the publication as a vertical
 * line and the 15 minutes before it shaded. The library draws on the GPU, in the browser only.
 */
export function FlowChart({
  data,
  label,
  tallest,
}: {
  data: FlowChartData;
  label: string;
  /** The largest bar in USD, formatted by the page: the scale the chart axis leaves unnamed. */
  tallest?: string | undefined;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<State>('drawing');
  const windowMinutes = Math.round((data.publishedAt - data.windowStart) / MS_PER_MIN);

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    let destroy: (() => void) | undefined;
    let gone = false;
    (async () => {
      try {
        const { createChart } = await import('@angler-network/charts');
        if (gone) return;
        const color = pageColors();
        const chart = createChart(element, {
          theme: {
            background: color.card,
            surface: color.card,
            chip: color.card,
            text: color.ink,
            mutedText: color.muted,
            faintText: color.faint,
            grid: color.hairline,
            border: color.hairline,
            strongBorder: color['hairline-strong'],
            crosshair: color.muted,
            labelBackground: color['hairline-strong'],
            accent: color.accent,
            upColor: color.up,
            downColor: color.down,
            upWick: color.up,
            downWick: color.down,
            volumeUp: color.up,
            volumeDown: color.down,
            lineColor: color.accent,
            fontFamily: getComputedStyle(document.body).fontFamily,
            fontSize: 11,
          },
          chartType: 'line',
          timeZone: 'utc',
          volume: false,
          legend: false,
          accessibleSummary: false,
          interval: '1m',
          symbol: 'Pool price',
        });
        destroy = () => chart.destroy();
        chart.setData(data.bars);
        chart.setSeries('buys', {
          title: 'Bought, USD',
          kind: 'histogram',
          color: color.up,
          points: data.buys,
        });
        chart.setSeries('sells', {
          title: 'Sold, USD',
          kind: 'histogram',
          color: color.down,
          points: data.sells,
          pane: 'buys',
        });
        const { low, high } = data.price;
        chart.setDrawings([
          {
            id: 'window',
            type: 'rect',
            points: [
              { time: data.windowStart, price: high },
              { time: data.publishedAt, price: low },
            ],
            style: { color: shade(color.muted), width: 1 },
            locked: true,
          },
          {
            id: 'published',
            type: 'vline',
            points: [{ time: data.publishedAt, price: high }],
            style: { color: color.ink, width: 2, dashed: true },
            locked: true,
          },
        ]);
        chart.fit();
        setState('ready');
      } catch {
        if (!gone) setState('unavailable');
      }
    })();
    return () => {
      gone = true;
      destroy?.();
    };
  }, [data]);

  return (
    <figure className="m-0">
      <div
        ref={host}
        role="img"
        aria-label={label}
        style={{ height: HEIGHT_PX }}
        className={state === 'unavailable' ? 'hidden' : 'w-full'}
      />
      {state === 'unavailable' && (
        <p className="text-body text-app-muted">
          The chart needs WebGL, which this browser does not offer. The figures below are the same
          data.
        </p>
      )}
      <figcaption className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-label text-app-muted">
        <span className="text-app-up">Bought, USD per minute</span>
        <span className="text-app-down">Sold, USD per minute</span>
        {tallest && <span>The scale of the bars is in US dollars; the tallest is {tallest}.</span>}
        <span>Dashed line: publication. Shaded: the {windowMinutes} minutes before it.</span>
        {data.coverage === 'before' && (
          <span>
            Bought and sold are read up to the publication. The price line goes on after it.
          </span>
        )}
        {data.coverage === 'part' && (
          <span>The trade data covers only part of this range; the rest is left empty.</span>
        )}
        {data.noPrice && <span>No price candle was read for this window.</span>}
      </figcaption>
    </figure>
  );
}
