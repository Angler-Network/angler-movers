import type { Config } from '../../config.ts';
import { fixturesRoot } from '../../fixtures.ts';
import { type CoingeckoSource, createCoingeckoSource } from './source.ts';
import { fixtureTransport, liveTransport } from './transport.ts';

export {
  type RecordedFile,
  type RecordTokenOptions,
  recordMarketData,
  recordToken,
} from './record.ts';
export {
  type CoingeckoSource,
  createCoingeckoSource,
  fixtureDirs,
  type OhlcvOptions,
  type OhlcvTimeframe,
  type Sourced,
  type TrendingDuration,
} from './source.ts';
export {
  endpointOf,
  fixtureTransport,
  liveTransport,
  type Request,
  type Transport,
} from './transport.ts';

/** Demo mode reads the recorded fixtures; live mode calls Coingecko. */
export function coingeckoSource(config: Config): CoingeckoSource {
  const transport = config.demoMode
    ? fixtureTransport(`${fixturesRoot(config)}/coingecko`)
    : liveTransport(config);
  return createCoingeckoSource(config, transport);
}
