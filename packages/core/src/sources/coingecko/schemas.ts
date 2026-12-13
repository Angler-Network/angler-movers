import { z } from 'zod';

export const trendingDurationSchema = z.enum(['5m', '1h', '6h', '24h']);
export const ohlcvTimeframeSchema = z.enum(['minute', 'hour', 'day']);

/** Onchain routes send numbers as strings; this keeps a number and rejects empty or non-numeric text. */
const decimal = z
  .union([z.number(), z.string().min(1)])
  .transform(Number)
  .pipe(z.number().finite());

/**
 * A picture CoinGecko names, when it names a usable one. The routes answer a bare file name
 * ("missing_large.png") for a token with no picture: that drops the picture, not the response.
 */
const picture = z
  .unknown()
  .transform((value) => z.httpUrl().safeParse(value).data)
  .optional();

/** What the onchain routes say about a token, wherever they embed it. */
const tokenIdentity = {
  address: z.string(),
  name: z.string(),
  symbol: z.string(),
  coingecko_coin_id: z.string().nullable(),
  /** The token's picture, for the avatar of a note. */
  image_url: picture,
};

/** What `/coins/{id}` and `/search` both say about a coin. */
const coinIdentity = {
  id: z.string(),
  symbol: z.string(),
  name: z.string(),
  market_cap_rank: z.number().nullable(),
};

const windows = z.object({ h1: decimal, h6: decimal, h24: decimal });
const trades = z.object({ buys: z.number(), sells: z.number() });

export const marketsSchema = z.array(
  z.object({
    id: z.string(),
    symbol: z.string(),
    name: z.string(),
    image: picture,
    current_price: z.number().nullable(),
    market_cap: z.number().nullable(),
    total_volume: z.number().nullable(),
    price_change_percentage_1h_in_currency: z.number().nullable(),
    price_change_percentage_24h_in_currency: z.number().nullable(),
    last_updated: z.string(),
  }),
);

const poolSchema = z.object({
  id: z.string(),
  attributes: z.object({
    address: z.string(),
    name: z.string(),
    pool_created_at: z.string().nullable(),
    base_token_price_usd: decimal,
    fdv_usd: decimal.nullable(),
    market_cap_usd: decimal.nullable(),
    reserve_in_usd: decimal.nullable(),
    price_change_percentage: windows,
    volume_usd: windows,
    transactions: z.object({ h1: trades, h24: trades }),
  }),
  relationships: z.object({
    base_token: z.object({ data: z.object({ id: z.string() }) }),
  }),
});

export const trendingPoolsSchema = z.object({
  data: z.array(poolSchema),
  included: z
    .array(
      z.object({
        id: z.string(),
        type: z.string(),
        attributes: z.object(tokenIdentity),
      }),
    )
    .optional(),
});

export const tokenPoolsSchema = z.object({
  data: z.array(poolSchema),
  /** The base tokens of the pools, asked for with `include=base_token`. */
  included: z
    .array(z.object({ id: z.string(), type: z.string(), attributes: z.object(tokenIdentity) }))
    .optional(),
});

export const tokenSchema = z.object({
  data: z.object({
    attributes: z.object({
      ...tokenIdentity,
      decimals: z.number(),
      normalized_total_supply: decimal.nullable(),
      price_usd: decimal.nullable(),
      fdv_usd: decimal.nullable(),
      market_cap_usd: decimal.nullable(),
      total_reserve_in_usd: decimal.nullable(),
      volume_usd: z.object({ h24: decimal.nullable() }),
    }),
  }),
});

/** USD price per mint. A mint CoinGecko has no price for is left out of the answer or null. */
export const tokenPricesSchema = z.object({
  data: z.object({
    attributes: z.object({ token_prices: z.record(z.string(), decimal.nullable()) }),
  }),
});

/** Price, 24 h change and 24 h volume of several tokens at once, each map keyed by mint. A token with no trade is null. */
export const tokenMarketsSchema = z.object({
  data: z.object({
    attributes: z.object({
      token_prices: z.record(z.string(), decimal.nullable()),
      h24_volume_usd: z.record(z.string(), decimal.nullable()).optional(),
      h24_price_change_percentage: z.record(z.string(), decimal.nullable()).optional(),
    }),
  }),
});

export const tokenInfoSchema = z.object({
  data: z.object({
    attributes: z.object({
      ...tokenIdentity,
      mint_authority: z.string().nullable(),
      freeze_authority: z.string().nullable(),
      holders: z
        .object({
          count: z.number(),
          distribution_percentage: z.object({
            top_10: decimal,
            // null for a token with 10 holders or fewer.
            '11_20': decimal.nullable(),
            // null for a token with 20 holders or fewer.
            '21_40': decimal.nullable(),
            rest: decimal,
          }),
          last_updated: z.string(),
        })
        .nullable()
        .optional(),
    }),
  }),
});

/** Each candle is [unix seconds, open, high, low, close, volume in USD]. */
export const ohlcvSchema = z.object({
  data: z.object({
    attributes: z.object({
      ohlcv_list: z.array(
        z.tuple([z.number(), z.number(), z.number(), z.number(), z.number(), z.number()]),
      ),
    }),
  }),
});

/** A block time that does not parse fails at the boundary, not later as a missing trade. */
const blockTime = z.string().refine((value) => !Number.isNaN(Date.parse(value)), 'not a time');

export const tradesSchema = z.object({
  data: z.array(
    z.object({
      attributes: z.object({
        block_timestamp: blockTime,
        tx_hash: z.string(),
        // Fixtures recorded before the schema listed these two lack them; the live route sends both.
        tx_from_address: z.string().optional(),
        is_anomalous: z.boolean().optional(),
        kind: z.enum(['buy', 'sell']),
        from_token_address: z.string(),
        to_token_address: z.string(),
        from_token_amount: decimal,
        to_token_amount: decimal,
        volume_in_usd: decimal,
      }),
    }),
  ),
});

/** The range route adds `meta.next_cursor`: null on the last page. */
export const tradesRangeSchema = tradesSchema.extend({
  meta: z.object({ next_cursor: z.string().nullable() }),
});

export const coinSchema = z.object({
  ...coinIdentity,
  /** The chain the coin is native to; null for a coin with no home chain (SOL, BTC). */
  asset_platform_id: z.string().nullable(),
  categories: z.array(z.string()),
  platforms: z.record(z.string(), z.string().nullable()),
  links: z.object({
    homepage: z.array(z.string()),
    twitter_screen_name: z.string().nullable(),
  }),
});

/** `/coins/categories`: each category with its market cap and the change of it over 24 hours; both are null for a category CoinGecko has no figure for. */
export const categoriesSchema = z.array(
  z.object({
    id: z.string(),
    name: z.string(),
    market_cap: z.number().nullable(),
    market_cap_change_24h: z.number().nullable(),
  }),
);

/** `/insights?coin_id=`: CoinGecko's own short items about a coin, newest first. */
export const insightsSchema = z.array(
  z.object({
    title: z.string(),
    description: z.string(),
    related_coin_ids: z.array(z.string()),
    posted_at: blockTime,
  }),
);

/** `/search`: the coins whose name or symbol match a query. */
export const searchSchema = z.object({
  /** `thumb` is the coin's small picture; a recorded fixture holds none. */
  coins: z.array(z.object({ ...coinIdentity, thumb: picture })),
});

const percent = decimal.pipe(z.number().min(0).max(100));

/** `/tokens/{address}/top_holders`. `percentage` is the share of the total supply. */
export const topHoldersSchema = z.object({
  data: z.object({
    id: z.string(),
    attributes: z.object({
      last_updated_at: z.string(),
      holders: z.array(
        z.object({
          rank: z.number().int(),
          address: z.string(),
          percentage: percent,
        }),
      ),
    }),
  }),
});

/** The wallet's realized and unrealized profit and loss on one network, from `/onchain/wallets/{address}/pnl`. */
export const walletPnlSchema = z.object({
  data: z.object({
    attributes: z.object({
      wallet_address: z.string(),
      total_realized_pnl_usd: decimal,
      /** Null or absent where CoinGecko holds no figure: the line then shows neither profit figure. */
      total_unrealized_pnl_usd: decimal.nullable().optional(),
      total_tokens: z.number().int(),
      /** Each token of the wallet with its realized profit, to tell how much of it is stablecoin. */
      token_stats: z
        .array(z.object({ address: z.string(), realized_pnl_usd: decimal.nullable() }))
        .optional(),
    }),
  }),
});

/** The traders of a token ranked by realized profit, from `/onchain/networks/{network}/tokens/{mint}/top_traders`. */
export const topTradersSchema = z.object({
  data: z.object({
    attributes: z.object({
      traders: z.array(
        z.object({
          address: z.string(),
          realized_pnl_usd: decimal.nullable(),
        }),
      ),
    }),
  }),
});
