import type { FlowChartData } from '../../../src/who-knew/flow-chart-data.ts';

/** The colours the chart of the image takes from the drawing: the dark tokens of the site, as RGB. */
export interface ChartColors {
  ink: string;
  muted: string;
  up: string;
  down: string;
}

const PRICE_SHARE = 0.4;
const FLOW_BASE_SHARE = 0.7;
const BAR_ROOM_SHARE = 0.94;
const BAR_GAP_PX = 1;
const MIN_BAR_PX = 2;
const SHADE_ALPHA = 0.14;
const STROKE_PX = 3;
const DASH = '6 6';
const LABEL_PX = 20;
const LABEL_GAP_PX = 8;
/** A label that would pass this share of the width goes to the left of the line. */
const LABEL_FLIP_SHARE = 0.8;

/**
 * The flow chart of a note as a still picture, drawn from the same stored series as the chart of the
 * page: the pool price as a line, the USD bought in each minute up and the USD sold down, the
 * publication as a dashed line and the window before it shaded.
 */
export function ShareChart({
  data,
  width,
  height,
  colors,
}: {
  data: FlowChartData;
  width: number;
  height: number;
  colors: ChartColors;
}) {
  const [first] = data.bars;
  const last = data.bars.at(-1);
  if (!first || !last) return null;
  const span = Math.max(1, last.time - first.time);
  const x = (time: number) => Math.min(width, Math.max(0, ((time - first.time) / span) * width));
  const priceHeight = height * PRICE_SHARE;
  const base = height * FLOW_BASE_SHARE;
  const room = height - base;
  const priceRange = Math.max(Number.EPSILON, data.price.high - data.price.low);
  const line = data.noPrice
    ? ''
    : data.bars
        .map(
          ({ time, close }) =>
            `${x(time).toFixed(1)},${(priceHeight - ((close - data.price.low) / priceRange) * (priceHeight - STROKE_PX) - STROKE_PX / 2).toFixed(1)}`,
        )
        .join(' ');
  const tallest = Math.max(1, ...[...data.buys, ...data.sells].map(({ value }) => Math.abs(value)));
  const barWidth = Math.max(MIN_BAR_PX, width / data.bars.length - BAR_GAP_PX);
  const shaded = `${colors.ink.replace(/^rgb\((.*)\)$/, `rgba($1, ${SHADE_ALPHA})`)}`;
  const published = x(data.publishedAt);
  const flip = published > width * LABEL_FLIP_SHARE;
  return (
    <div style={{ display: 'flex', position: 'relative', width, height }}>
      <svg
        role="img"
        aria-label="Flow around the news"
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
      >
        <rect
          x={x(data.windowStart)}
          y={0}
          width={Math.max(0, x(data.publishedAt) - x(data.windowStart))}
          height={height}
          fill={shaded}
        />
        <line x1={0} y1={base} x2={width} y2={base} stroke={colors.muted} strokeWidth={1} />
        {line && <polyline points={line} fill="none" stroke={colors.ink} strokeWidth={STROKE_PX} />}
        {data.buys.map(({ time, value }) => (
          <rect
            key={`buy-${time}`}
            x={x(time)}
            y={base - Math.max(MIN_BAR_PX, (value / tallest) * (room * BAR_ROOM_SHARE))}
            width={barWidth}
            height={Math.max(MIN_BAR_PX, (value / tallest) * (room * BAR_ROOM_SHARE))}
            fill={colors.up}
          />
        ))}
        {data.sells.map(({ time, value }) => (
          <rect
            key={`sell-${time}`}
            x={x(time)}
            y={base}
            width={barWidth}
            height={Math.max(MIN_BAR_PX, (Math.abs(value) / tallest) * (room * BAR_ROOM_SHARE))}
            fill={colors.down}
          />
        ))}
        <line
          x1={x(data.publishedAt)}
          y1={0}
          x2={x(data.publishedAt)}
          y2={height}
          stroke={colors.ink}
          strokeWidth={2}
          strokeDasharray={DASH}
        />
      </svg>
      <div
        style={{
          position: 'absolute',
          bottom: 0,
          fontSize: LABEL_PX,
          color: colors.ink,
          ...(flip
            ? { right: width - published + LABEL_GAP_PX }
            : { left: published + LABEL_GAP_PX }),
        }}
      >
        Published
      </div>
    </div>
  );
}
