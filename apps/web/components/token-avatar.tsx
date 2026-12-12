import { AvatarImage } from '@/components/avatar-image';

const AVATAR_SIZE = { list: 'size-avatar-list', detail: 'size-avatar-detail' } as const;
const AVATAR_LETTERS = 3;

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
  const letters = symbol.slice(0, AVATAR_LETTERS).toUpperCase();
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
