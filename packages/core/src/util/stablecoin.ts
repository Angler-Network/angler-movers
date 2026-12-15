/**
 * CoinGecko has about thirty categories that end in this word ("Stablecoins", "Bridged Stablecoin",
 * "EUR Stablecoin"). A coin of any of them is a stablecoin.
 */
export const stablecoinCategory = (suffix: string): RegExp => new RegExp(`${suffix}s?$`, 'i');

export const isStablecoin = (categories: readonly string[], matcher: RegExp): boolean =>
  categories.some((name) => matcher.test(name));
