import { AvatarImage } from '@/components/ui/token/avatar-image.tsx';

const AVATAR_SIZE = {
  card: 'size-avatar-card',
  /** A news row: the 32 px icon of the Angler feeds. */
  row: 'size-8',
  list: 'size-avatar-list',
  detail: 'size-avatar-detail',
} as const;
/** The letters that fit the circle: a 24 px mark holds two at the smallest type size. */
const AVATAR_LETTERS = { card: 2, row: 2, list: 3, detail: 3 } as const;

/** A round mark: the token's picture from CoinGecko, and the first letters of the ticker where it has none or does not load. */
export function TokenAvatar({
  symbol,
  image,
  size = 'list',
}: {
  symbol: string;
  image?: string | undefined;
  size?: keyof typeof AVATAR_SIZE;
}) {
  const letters = symbol.slice(0, AVATAR_LETTERS[size]).toUpperCase();
  return (
    <span
      aria-hidden
      className={`${AVATAR_SIZE[size]} relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-app-chip text-label font-semibold text-app-muted`}
    >
      {letters}
      {image && <AvatarImage src={image} />}
    </span>
  );
}
