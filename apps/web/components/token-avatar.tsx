export function TokenAvatar({ symbol, size = 40 }: { symbol: string; size?: number }) {
  return (
    <span
      aria-hidden
      style={{ width: size, height: size }}
      className="inline-flex shrink-0 items-center justify-center rounded-full bg-app-chip text-[11px] font-semibold text-app-muted"
    >
      {symbol.slice(0, 3).toUpperCase()}
    </span>
  );
}
