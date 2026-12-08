const AVATAR_PX = { list: 40, detail: 48 } as const;
const AVATAR_LETTERS = 3;

/** A round mark with the first letters of the ticker. */
export function TokenAvatar({
  symbol,
  size = 'list',
}: {
  symbol: string;
  size?: keyof typeof AVATAR_PX;
}) {
  const px = AVATAR_PX[size];
  return (
    <span
      aria-hidden
      style={{ width: px, height: px }}
      className="inline-flex shrink-0 items-center justify-center rounded-full bg-app-chip text-[11px] font-semibold text-app-muted"
    >
      {symbol.slice(0, AVATAR_LETTERS).toUpperCase()}
    </span>
  );
}
