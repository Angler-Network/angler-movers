import type { SeriesFlow } from '../../../trades-before-news/index.ts';
import type { PoolSummary } from '../../note-schema.ts';
import type { Ids } from '../sentence.ts';
import type { Key } from './draft-types.ts';

/** The ids of the evidence a view shows in a table: nothing here is computed, every cell is an item. */
export function summaryOf(pool: string, flow: SeriesFlow, ids: Ids): PoolSummary | undefined {
  const key = (name: string) => `${pool}.${name}`;
  const id = (name: string) => ids.get(name);
  const address = id(`${pool}.address`);
  if (!address) return undefined;
  const { buyCount, sellCount, largestBuyers, boughtAndSold } = flow.analysis.window;
  const { windowCovered, from } = flow.analysis.coverage;
  const dataFor = windowCovered ? 'whole' : from > flow.analysis.windowStart ? 'none' : 'part';
  const dataStart = dataFor === 'none' ? id(key('dataStart')) : undefined;
  const dataEnd = id(key('dataEnd'));
  return {
    pool: address,
    series: 'all',
    empty: buyCount + sellCount === 0,
    dataFor,
    ...(dataStart && { dataStart }),
    ...(dataEnd && { dataEnd }),
    window: id(key('windowRange')),
    ...optionalId('covers', id(key('coveredRange'))),
    covered: id(key('windowCovered')),
    buyUsd: id(key('window.buyUsd')),
    buyCount: id(key('window.buyCount')),
    sellUsd: id(key('window.sellUsd')),
    sellCount: id(key('window.sellCount')),
    wallets: id(key('window.wallets')),
    ...optionalId('net', id(key('window.net'))),
    ...optionalId('against', id(key('window.against'))),
    ...baselineSummary(key, ids),
    buyers: largestBuyers.flatMap((_, index) => {
      const wallet = id(key(`buyer.${index}.wallet`));
      const usd = id(key(`buyer.${index}.usd`));
      const tx = id(key(`buyer.${index}.tx`));
      const txUsd = id(key(`buyer.${index}.txUsd`));
      const receiver = id(key(`buyer.${index}.receiver`));
      const soldUsd = id(key(`buyer.${index}.soldUsd`));
      const soldCount = id(key(`buyer.${index}.soldCount`));
      const signers = id(key(`buyer.${index}.signers`));
      const trades = id(key(`buyer.${index}.trades`));
      const signs = id(key(`buyer.${index}.signs`));
      return wallet && usd && tx && txUsd
        ? [
            {
              wallet,
              usd,
              tx,
              txUsd,
              ...(receiver && { receiver }),
              ...(soldUsd && { soldUsd }),
              ...(soldCount && { soldCount }),
              ...(signers && { signers }),
              ...(trades && { trades }),
              ...(signs && { signs }),
            },
          ]
        : [];
    }),
    boughtAndSold: boughtAndSold.flatMap((_, index) => {
      const wallet = id(key(`both.${index}.wallet`));
      const usd = id(key(`both.${index}.usd`));
      const soldUsd = id(key(`both.${index}.soldUsd`));
      const soldCount = id(key(`both.${index}.soldCount`));
      return wallet && usd && soldUsd && soldCount ? [{ wallet, usd, soldUsd, soldCount }] : [];
    }),
    ...afterSummary(pool, ids),
  };
}

/** `{ name: id }` when the item exists, nothing otherwise. */
const optionalId = <K extends string>(name: K, id: string | undefined) =>
  id === undefined ? {} : ({ [name]: id } as Record<K, string>);

/** The ids of the baseline items of one series, when the data holds its period. */
function baselineSummary(key: Key, ids: Ids): Pick<PoolSummary, 'baseline'> {
  const range = ids.get(key('baselineRange'));
  const covered = ids.get(key('baselineCovered'));
  if (!range || !covered) return {};
  const buyUsd = ids.get(key('baseline.buyUsd'));
  const sellUsd = ids.get(key('baseline.sellUsd'));
  const net = ids.get(key('baseline.net'));
  return {
    baseline: {
      range,
      covered,
      ...(buyUsd && { buyUsd }),
      ...(sellUsd && { sellUsd }),
      ...(net && { net }),
    },
  };
}

/** The ids of the price-after items of one pool, when it has a change to show. */
export function afterSummary(pool: string, ids: Ids): Pick<PoolSummary, 'after'> {
  const after = (name: string) => ids.get(`${pool}.after.${name}`);
  return after('change') === undefined
    ? {}
    : {
        after: {
          horizon: after('horizon'),
          complete: after('complete'),
          candles: after('candles'),
          range: after('range'),
          open: after('open'),
          close: after('close'),
          change: after('change'),
        },
      };
}
