import { type EvidenceDraft, entry } from '../collect/draft.ts';
import type { TokenResponse } from './coingecko-types.ts';
import { sourceOf } from './source.ts';

export const TOKEN_LABEL = 'Token';

/**
 * CoinGecko gives the onchain token its market cap and its fully diluted value. The market cap is
 * the value of the coin on every chain, so for a bridged form of a coin it can sit far above the
 * value of the supply of the Solana mint, and it would sit in a note beside a total supply worth
 * less. Beyond `maxOverFdv` times the fully diluted value the note states the fully diluted value of
 * the Solana mint instead, and its label says so. A small gap is rounding and keeps the market cap.
 */
function capOf(
  { market_cap_usd: marketCap, fdv_usd: fdv }: TokenResponse['data']['data']['attributes'],
  maxOverFdv: number,
): { label: string; value: number | null } {
  if (marketCap !== null && fdv !== null && marketCap > fdv * maxOverFdv) {
    return { label: 'Fully diluted valuation of the Solana mint', value: fdv };
  }
  return marketCap !== null
    ? { label: 'Market cap', value: marketCap }
    : { label: 'Fully diluted valuation', value: fdv };
}

/**
 * The token endpoint sums the trades of its onchain pools on Solana DEXes only. The volume on a coin
 * page also counts centralised exchanges, so it can be many times larger: the label says which one.
 */
export const ONCHAIN_VOLUME_LABEL = 'Solana DEX volume over the last day (onchain pools only)';

export function tokenItems(
  response: TokenResponse,
  at: string,
  maxCapOverFdv: number,
): EvidenceDraft[] {
  const attributes = response.data.data.attributes;
  const source = sourceOf(response, at);
  const cap = capOf(attributes, maxCapOverFdv);
  return [
    ...entry('token', TOKEN_LABEL, attributes.symbol, 'text', source),
    ...entry('price', 'Price', attributes.price_usd, 'usd', source),
    ...entry('volume', ONCHAIN_VOLUME_LABEL, attributes.volume_usd.h24, 'usd', source),
    ...entry('market_cap', cap.label, cap.value, 'usd', source),
  ];
}
