import type { Config } from '../../config/config.ts';
import { fixturesRoot } from '../../util/files/fixtures.ts';
import { createCoingeckoSource } from './source.ts';
import { fixtureTransport, liveTransport } from './transport.ts';
import type { CoingeckoSource } from './types.ts';

export { fixtureDirs } from './fixture-dirs.ts';
export { InvalidIdError, tokenSymbol } from './ids.ts';
export {
  lookupMint,
  type SolanaCoin,
  type SolanaCoinSearch,
  searchSolanaCoins,
} from './lookup.ts';
export { isMissing } from './missing.ts';
export {
  type RecordedFile,
  type RecordTokenOptions,
  recordMarketData,
  recordToken,
  recordTopHolders,
} from './record.ts';
export { createCoingeckoSource } from './source.ts';
export type { TradesOptions } from './trades.ts';
export {
  countCalls,
  endpointOf,
  fixtureTransport,
  liveTransport,
  type Request,
  type Transport,
} from './transport.ts';
export type {
  CoingeckoSource,
  OhlcvOptions,
  OhlcvTimeframe,
  Sourced,
  TrendingDuration,
} from './types.ts';

/**
 * Demo mode reads the recorded fixtures; live mode calls CoinGecko. Keep one instance per process:
 * each call builds a new response cache, so a caller that rebuilds it every poll loses the cache.
 */
export function coingeckoSource(config: Config): CoingeckoSource {
  const transport = config.demoMode
    ? fixtureTransport(`${fixturesRoot(config)}/coingecko`)
    : liveTransport(config);
  return createCoingeckoSource(config, transport);
}
