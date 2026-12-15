import { plural } from '../../../note/index.ts';
import { type Ids, present, say, type Tagged } from '../sentence.ts';
import { afterSentences } from './after-sentences.ts';
import { buyerSentences } from './buyer-sentences.ts';
import { baselineSentence, coverageSentence, emptySentence } from './coverage-sentences.ts';
import type { Chosen } from './draft-types.ts';

/** What one pool's trades showed before the publication, then what its price did after. */
export function poolSentences(
  { pool, flow, receivers, after }: Chosen,
  context: { anyFlow: boolean },
  ids: Ids,
): Tagged[] {
  const key = (name: string) => `${pool}.${name}`;
  const { buyCount, sellCount } = flow.analysis.window;
  if (buyCount + sellCount === 0) {
    return present([
      emptySentence(pool, flow, key, context, ids),
      ...afterSentences(pool, after, ids),
    ]);
  }
  return present([
    say(
      ids,
      `Trades of the pool [[${pool}.address]] in the window [[${key('windowRange')}]] before publication.`,
      { brief: true },
    ),
    coverageSentence(key, flow, ids),
    say(
      ids,
      `Before publication, the data holds [[${key('window.buyCount')}]] buy ${plural(buyCount, 'trade')} worth [[${key('window.buyUsd')}]] and [[${key('window.sellCount')}]] sell ${plural(sellCount, 'trade')} worth [[${key('window.sellUsd')}]], made by [[${key('window.wallets')}]] ${plural(flow.analysis.window.wallets, 'wallet')}.`,
      { brief: true },
    ),
    baselineSentence(key, flow, ids),
    ...buyerSentences(key, flow, receivers, ids),
    ...afterSentences(pool, after, ids),
  ]);
}
