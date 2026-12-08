const AVATAR_SIZE = { list: 'size-avatar-list', detail: 'size-avatar-detail' } as const;
const AVATAR_LETTERS = 3;

/** A round mark with the first letters of the ticker. */
export function TokenAvatar({
  symbol,
  size = 'list',
}: {
  symbol: string;
  size?: keyof typeof AVATAR_SIZE;
}) {
  return (
    <span
      aria-hidden
      className={`${AVATAR_SIZE[size]} inline-flex shrink-0 items-center justify-center rounded-full bg-app-chip text-micro font-semibold text-app-muted`}
    >
      {symbol.slice(0, AVATAR_LETTERS).toUpperCase()}
    </span>
  );
}
