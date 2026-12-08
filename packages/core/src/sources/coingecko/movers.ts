import type { z } from 'zod';
import type { marketsSchema } from './schemas.ts';

type Markets = z.infer<typeof marketsSchema>;

function size(coin: Markets[number]): number {
  return Math.max(
    Math.abs(coin.price_change_percentage_1h_in_currency ?? 0),
    Math.abs(coin.price_change_percentage_24h_in_currency ?? 0),
  );
}

/**
 * The category list is ordered by market cap, so it is mostly stablecoins and large caps. A mover
 * is a coin outside the stablecoin category, ranked by its largest 1h or 24h change. A coin with
 * no change figure at all cannot be a mover. Whether a coin has a Solana address is checked later,
 * when its mint is looked up on its coin page.
 */
export function selectMovers(category: Markets, stablecoins: Markets): Markets {
  const stable = new Set(stablecoins.map((coin) => coin.id));
  return category
    .filter(
      (coin) =>
        !stable.has(coin.id) &&
        (coin.price_change_percentage_1h_in_currency !== null ||
          coin.price_change_percentage_24h_in_currency !== null),
    )
    .sort((a, b) => size(b) - size(a));
}
