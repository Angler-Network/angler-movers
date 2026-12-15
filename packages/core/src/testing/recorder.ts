import { loadConfig } from '../config/config.ts';
import { type CoingeckoSource, coingeckoSource, isMissing } from '../sources/coingecko/index.ts';
import type { Rpc } from '../sources/solana/index.ts';
import { fixturesRoot } from '../util/files/fixtures.ts';
import { readManifest } from '../util/files/manifest.ts';

/** The committed set stands in for the live APIs: its responses are the ones a recording reads. */
export const committed = loadConfig({});
export const { tokens } = await readManifest(fixturesRoot(committed));
export const WALLET = 'W'.repeat(44);

/**
 * The committed set holds the large trades of its silent token only. Any other token reads as a
 * pool with no large trade, which is what the live route says of a quiet pool.
 */
export function committedSource(): CoingeckoSource {
  const source = coingeckoSource(committed);
  return {
    ...source,
    async largeTrades(pool, minUsd, options) {
      try {
        return await source.largeTrades(pool, minUsd, options);
      } catch (error) {
        if (!isMissing(error)) throw error;
        return {
          data: { data: [] },
          endpoint: '',
          pageUrl: source.poolPageUrl(pool),
          fixture: `trades/${pool}.large.json`,
        };
      }
    },
  };
}

export const rpc: Rpc = async (method, _params, schema) => {
  const results: Record<string, unknown> = {
    getAccountInfo: {
      context: { slot: 1 },
      value: {
        data: {
          parsed: {
            type: 'mint',
            info: { decimals: 6, supply: '1000000', mintAuthority: null, freezeAuthority: null },
          },
        },
      },
    },
    getTransaction: { transaction: { message: { accountKeys: [{ pubkey: WALLET }] } } },
    getTokenAccountsByOwner: {
      value: tokens.map(({ mint }) => ({
        account: {
          data: { parsed: { info: { mint, tokenAmount: { amount: '5', decimals: 6 } } } },
        },
      })),
    },
  };
  return schema.parse(results[method]);
};
