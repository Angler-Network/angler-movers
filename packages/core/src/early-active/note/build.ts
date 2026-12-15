import { numberKeyed } from '../../evidence/collect/draft.ts';
import { checkGrounding, describeIssues, plural, UngroundedNoteError } from '../../note/index.ts';
import { NOTE_FORMATS } from '../../store/format.ts';
import { present, say, type Tagged } from '../../whoknew/view/sentence.ts';
import { type BuildInput, evidenceItems, type Group, groupBuys } from '../scan/evidence.ts';
import type { EarlierBuy } from './earlier.ts';
import { EARLIER_START } from './fold.ts';
import type { EarlyActiveNote } from './note-schema.ts';

function earlierSentence(
  ids: ReadonlyMap<string, string>,
  key: string,
  wallet: string,
  e: EarlierBuy,
) {
  const scope = e.largeOnly ? ' The figure counts large trades only.' : '';
  const window = e.covered
    ? ' The trade data held the whole window.'
    : ' The trade data did not hold the whole window.';
  return say(
    ids,
    e.credited
      ? `${EARLIER_START}[[${wallet}]] received the token in a transaction worth [[${key}.usd]], signed by another wallet, before the news item [[${key}.title]], published [[${key}.published]], in the window [[${key}.window]].${scope}${window}`
      : `${EARLIER_START}[[${wallet}]] was among the largest buyers before the news item [[${key}.title]], published [[${key}.published]]: it bought [[${key}.usd]] in the window [[${key}.window]].${scope}${window}`,
  );
}

const LIMITS =
  'This note covers only the pools that the agent buffers, so purchases in other pools are not seen. A wallet is watched where it signs its own buys: CoinGecko names the signer, so a purchase made through a wallet that signs for it is not seen. A buy whose transaction credits another wallet is left out, and one that could not be read is counted for the signer. The data does not show who owns the wallets or why they traded.';

/** The sentences of the note, in order. A sentence whose figure has no evidence is left out. */
function sentencesOf(
  input: BuildInput,
  ids: ReadonlyMap<string, string>,
  groups: readonly Group[],
  wallets: readonly string[],
): Tagged[] {
  const { candidate, earlier } = input;
  const poolKey = (pool: string) => `p${candidate.reads.findIndex((read) => read.pool === pool)}`;
  return present([
    say(
      ids,
      'The Angler feed returned [[check.count]] items that have this token as their subject in [[check.window]].',
      {
        brief: true,
      },
    ),
    say(
      ids,
      'Wallets that were among the largest buyers before earlier news items bought this token in a pool the agent buffers.',
      { cite: ['token.symbol'] },
    ),
    ...candidate.reads.map((read, index) =>
      say(
        ids,
        `The trade buffer of the pool [[p${index}.address]] was read for [[p${index}.window]]. ${
          read.covered
            ? 'It covers the whole look-back window.'
            : 'It does not cover the whole look-back window, so purchases before it are not seen.'
        }${read.largeOnly ? ' The buffer holds only the large trades of this pool, so smaller purchases are not seen.' : ''}`,
        { cite: [`p${index}.covered`], brief: true },
      ),
    ),
    ...groups.map((group, index) => {
      const walletKey = `w${wallets.indexOf(group.wallet)}.address`;
      return say(
        ids,
        `Wallet [[${walletKey}]] bought [[g${index}.usd]] in [[g${index}.count]] ${plural(group.count, 'buy')} of at least [[g${index}.min]] each in the pool [[${poolKey(group.pool)}.address]], the latest at [[g${index}.last]]. Its largest purchase was transaction [[g${index}.tx]].`,
      );
    }),
    ...wallets.flatMap((wallet, wi) =>
      (earlier.get(wallet) ?? []).map((e, ei) =>
        earlierSentence(ids, `w${wi}.e${ei}`, `w${wi}.address`, e),
      ),
    ),
    say(ids, LIMITS, { cite: ['check.window'], brief: true }),
  ]);
}

/**
 * The note for a watched wallet buying a token with no item in the Angler feed. Every figure is an
 * evidence item with its source. Throws if the draft fails the grounding check, which is a bug and
 * never a note.
 */
export function buildEarlyActive(input: BuildInput): EarlyActiveNote {
  const { token, candidate, earlier, at, demo, warn } = input;
  const groups = groupBuys(candidate.buys);
  const wallets = [...new Set(groups.map((group) => group.wallet))];
  const { evidence, ids } = numberKeyed(evidenceItems(input, groups, wallets), warn);

  const tagged = sentencesOf(input, ids, groups, wallets);
  const headline = say(ids, '[[token.symbol]]: early buyers are active');
  if (!headline || tagged.length === 0) {
    throw new UngroundedNoteError('Early buyers note has no sentence with a source.');
  }
  const draft = { headline: headline.sentence.text, sentences: tagged.map((t) => t.sentence) };
  const grounding = checkGrounding(draft, evidence);
  if (!grounding.ok) {
    throw new UngroundedNoteError(
      `Early buyers note is not grounded:\n${describeIssues(grounding.issues)}`,
    );
  }
  const first = candidate.buys.reduce((a, b) => (b.at < a.at ? b : a));
  const noted = [
    ...new Set(wallets.flatMap((wallet) => earlier.get(wallet) ?? []).map((e) => e.noteId)),
  ];
  return {
    id: `${token.mint.slice(0, 8)}-${first.txHash.slice(0, 16)}`,
    token: { symbol: token.symbol, mint: token.mint },
    draft,
    brief: tagged.flatMap((t, index) => (t.brief ? [index] : [])),
    evidence,
    txs: candidate.buys.map((buy) => buy.txHash),
    earlier: noted.flatMap((noteId) => {
      const found = [...earlier.values()].flat().find((e) => e.noteId === noteId);
      return found ? [{ noteId, symbol: found.symbol, newsId: found.newsId }] : [];
    }),
    format: NOTE_FORMATS.whoknew,
    createdAt: at,
    demo,
  };
}
