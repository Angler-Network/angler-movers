import type { z } from 'zod';
import { InvalidIdError, segment } from '../ids.ts';
import {
  tokenInfoSchema,
  tokenMarketsSchema,
  tokenPoolsSchema,
  tokenPricesSchema,
  tokenSchema,
  topHoldersSchema,
  topTradersSchema,
  walletPnlSchema,
} from '../schemas.ts';
import type { Request } from '../transport.ts';
import type { CoingeckoSource } from '../types.ts';
import type { RouteKit } from './route-kit.ts';

type TokenRoutes = Pick<
  CoingeckoSource,
  | 'token'
  | 'tokenPrices'
  | 'tokenMarkets'
  | 'tokenInfo'
  | 'tokenPools'
  | 'topHolders'
  | 'topTraders'
  | 'walletPnl'
>;

export function tokenRoutes({ config, load, onchain, terminalPage }: RouteKit): TokenRoutes {
  const { network, docsUrl, topHolders } = config.coingecko;
  /** A wallet has no public page on GeckoTerminal: the source of its figure is the documented route. */
  const walletPnlDocsUrl = `${docsUrl}/wallet-pnl`;

  /** A route under `/tokens/{mint}`: its page is the token page, its recorded answer `<fixtureDir>/<mint>.json`. */
  async function tokenCall<S extends z.ZodType>(
    rawMint: string,
    suffix: string,
    query: Request<S>['query'],
    schema: S,
    fixtureDir: string,
  ) {
    const mint = segment.mint(rawMint);
    return load(
      {
        path: `${onchain}/tokens/${mint}${suffix}`,
        query,
        schema,
        fixture: `${fixtureDir}/${mint}.json`,
      },
      terminalPage(`/tokens/${mint}`),
    );
  }

  /** The token price route for up to a batch of mints; `fixtureDir` names the recorded answer of this variant. */
  async function priceCall<S extends z.ZodType>(
    rawMints: readonly string[],
    query: Record<string, string>,
    schema: S,
    fixtureDir: string,
  ) {
    const mints = rawMints.map(segment.mint);
    const [first] = mints;
    if (first === undefined) throw new InvalidIdError('No Solana mint address to price');
    return load(
      {
        path: `/onchain/simple/networks/${network}/token_price/${mints.join(',')}`,
        query,
        schema,
        fixture: `${fixtureDir}/${first}.${mints.length}.json`,
      },
      terminalPage(`/tokens/${first}`),
    );
  }

  return {
    token: (rawMint) => tokenCall(rawMint, '', {}, tokenSchema, 'tokens'),
    tokenPrices: (rawMints) => priceCall(rawMints, {}, tokenPricesSchema, 'token_prices'),
    tokenMarkets: (rawMints) =>
      priceCall(
        rawMints,
        { include_24hr_vol: 'true', include_24hr_price_change: 'true' },
        tokenMarketsSchema,
        'token_markets',
      ),
    tokenInfo: (rawMint) => tokenCall(rawMint, '/info', {}, tokenInfoSchema, 'token_info'),
    tokenPools: (rawMint, options) =>
      tokenCall(
        rawMint,
        '/pools',
        options?.withToken ? { include: 'base_token' } : {},
        tokenPoolsSchema,
        'token_pools',
      ),
    topHolders: (rawMint) =>
      tokenCall(rawMint, '/top_holders', { holders: topHolders }, topHoldersSchema, 'top_holders'),
    topTraders: (rawMint) =>
      tokenCall(rawMint, '/top_traders', {}, topTradersSchema, 'top_traders'),
    async walletPnl(rawAddress) {
      const address = segment.wallet(rawAddress);
      return load(
        {
          path: `/onchain/wallets/${address}/pnl`,
          query: { networks: network },
          schema: walletPnlSchema,
          fixture: `wallet_pnl/${address}.json`,
        },
        walletPnlDocsUrl,
      );
    },
  };
}
