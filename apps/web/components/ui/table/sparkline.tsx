/** Space kept clear inside the box, so the stroke is never cut. */
const PAD = 2;

/**
 * A price line of a few days: green when the period closed up, red when it closed down, as the
 * 7 d column of the Angler Trade markets table. Prices only: the colours are those of direction.
 */
export function Sparkline({
  points,
  width = 76,
  height = 24,
  label,
}: {
  points: readonly number[];
  width?: number;
  height?: number;
  label: string;
}) {
  if (points.length < 2) return null;
  const first = points[0] ?? 0;
  const last = points.at(-1) ?? 0;
  const min = Math.min(...points);
  const span = Math.max(...points) - min || 1;
  const step = (width - PAD * 2) / (points.length - 1);
  const coords = points
    .map((point, index) => {
      const x = PAD + index * step;
      const y = height - PAD - ((point - min) / span) * (height - PAD * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  return (
    <svg
      role="img"
      aria-label={label}
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className={`inline-block shrink-0 ${last >= first ? 'text-app-up' : 'text-app-down'}`}
    >
      <polyline
        points={coords}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
