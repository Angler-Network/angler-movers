import { plural } from '../../../note/index.ts';
import type { SeriesFlow } from '../../../trades-before-news/index.ts';
import { type Ids, say } from '../sentence.ts';
import type { Key, Receivers } from './draft-types.ts';

/**
 * A listed wallet is the signer of its transactions. The note calls it a buyer only where the
 * transaction shows it, or the wallet it credited, received the token; else it is a signer.
 */
export function buyerSentences(key: Key, flow: SeriesFlow, receivers: Receivers, ids: Ids) {
  const { largestBuyers, boughtAndSold, buyCount } = flow.analysis.window;
  const listed = largestBuyers.map((buyer, index) => {
    const name = (field: string) => key(`buyer.${index}.${field}`);
    const none = buyer.soldCount === 0;
    const sold = none
      ? 'The same signer made no sell in the window.'
      : `The same signer sold [[${name('soldUsd')}]] in [[${name('soldCount')}]] sell ${plural(buyer.soldCount, 'trade')} in the window.`;
    const several =
      (buyer.signers ?? 1) > 1 ? ` [[${name('signers')}]] signers credited this wallet.` : '';
    const automated =
      buyer.signs && buyer.signs.length > 0
        ? ` The trades of the signer show: [[${name('signs')}]], in [[${name('trades')}]] trades in the window. The note lists it after the others.`
        : '';
    // A short post keeps the largest buyer of a pool; the others are in the full note.
    const options = {
      brief: index === 0,
      cite: [name('soldUsd'), name('soldCount')],
    };
    const receiver = receivers[index];
    if (receiver?.status === 'other') {
      return say(
        ids,
        `Buyer before publication: wallet [[${name('receiver')}]] received the token in transaction [[${name('tx')}]], which wallet [[${name('wallet')}]] signed. The signer bought [[${name('usd')}]] in the window, and its largest purchase was [[${name('txUsd')}]]. ${sold}${several}${automated}`,
        options,
      );
    }
    if (receiver?.status === 'same') {
      return say(
        ids,
        `Buyer before publication: wallet [[${name('wallet')}]] signed transaction [[${name('tx')}]] and received the token in it. The signer bought [[${name('usd')}]] in the window, and its largest purchase was [[${name('txUsd')}]]. ${sold}${several}${automated}`,
        { ...options, cite: [...options.cite, name('receiver')] },
      );
    }
    return say(
      ids,
      `Signer of buys before publication: wallet [[${name('wallet')}]] signed transaction [[${name('tx')}]]. The signer bought [[${name('usd')}]] in the window, and its largest purchase was [[${name('txUsd')}]]. ${sold} The data does not show which wallet received the token.${several}${automated}`,
      options,
    );
  });
  const both = boughtAndSold.map((buyer, index) => {
    const name = (field: string) => key(`both.${index}.${field}`);
    return say(
      ids,
      `Bought and sold in the window: wallet [[${name('wallet')}]] signed buys worth [[${name('usd')}]] and [[${name('soldCount')}]] sell ${plural(buyer.soldCount, 'trade')} worth [[${name('soldUsd')}]]. It sold as much as it bought or more, so the note does not list it as a buyer before publication.`,
    );
  });
  if (listed.length === 0 && both.length === 0) {
    return [
      say(
        ids,
        `The data lists no wallet that bought [[${key('buyers.minUsd')}]] or more before publication, out of [[${key('window.buyCount')}]] buy ${plural(buyCount, 'trade')}.`,
        { brief: true },
      ),
    ];
  }
  if (listed.length === 0) {
    return [
      say(
        ids,
        `The data lists no buyer before publication: no wallet bought [[${key('buyers.minUsd')}]] or more and more than it sold, out of [[${key('window.buyCount')}]] buy ${plural(buyCount, 'trade')}.`,
        { brief: true },
      ),
      ...both,
    ];
  }
  return [...listed, ...both];
}
