import type { SubjectMatch } from '../../../arrival/subject/subject-match.ts';
import { matchPlace } from '../../../arrival/subject/translation.ts';
import type { WhoKnewNote } from '../../note-schema.ts';
import { type Ids, present, say, type Tagged } from '../sentence.ts';
import type { AfterPart, BuiltDraft, Chosen, DraftParts } from './draft-types.ts';
import { poolSentences } from './pool-sentences.ts';
import { summaryOf } from './pool-summary.ts';

/** Why the news is about the token, in words: what the sentence names, the figures stay evidence. */
function whySentence(match: SubjectMatch | undefined, hasCoin: boolean, ids: Ids) {
  if (!match) return undefined;
  const where = matchPlace(match);
  const name = match.kind === 'symbol' ? 'its symbol' : 'its name';
  return say(
    ids,
    `Angler tagged the news with [[news.tag]]${hasCoin ? ' and names the coin [[news.coin]]' : ''}. The news is linked to this token because ${name} stands as a whole word in ${where}: “[[news.match]]”.`,
  );
}

/** The evidence ids and sentence indexes of the price after of each pool. */
function afterPartsOf(tagged: readonly Tagged[], pools: readonly Chosen[], ids: Ids): AfterPart[] {
  return pools.flatMap(({ pool }) => {
    const address = ids.get(`${pool}.address`);
    if (!address) return [];
    const prefix = `${pool}.after.`;
    return [
      {
        pool: address,
        items: [...ids].filter(([key]) => key.startsWith(prefix)).map(([, id]) => id),
        sentences: tagged.flatMap((t, index) => (t.after === pool ? [index] : [])),
      },
    ];
  });
}

function whyIds(ids: Ids): NonNullable<WhoKnewNote['why']> {
  const coin = ids.get('news.coin');
  return {
    tag: ids.get('news.tag') ?? '',
    match: ids.get('news.match') ?? '',
    ...(coin && { coin }),
  };
}

/** The CoinGecko range of trades of each pool: the source of the limit sentences, which state what those trades show. */
const tradesRanges = (pools: readonly Chosen[]) => pools.map(({ pool }) => `${pool}.windowRange`);

/** What the limits say about the signer, from how many of the listed transactions the agent could read. */
function signerSentence(pools: readonly Chosen[]): string {
  const listed = pools.flatMap(({ receivers }) => receivers);
  const found = listed.filter((receiver) => receiver !== undefined).length;
  const lead =
    'CoinGecko names the wallet that signed each transaction, which can differ from the wallet that received the token.';
  if (listed.length === 0) return lead;
  if (found === listed.length) {
    return `${lead} The agent read each listed transaction on Solana to find the receiving wallet.`;
  }
  return found === 0
    ? `${lead} The agent could not tell from the listed transactions which wallet received the token, so the wallets are signers.`
    : `${lead} The agent found the receiving wallet in some of the listed transactions only; the other wallets are signers.`;
}

/** What every note says it cannot show; the terminal text prints the same line. */
export const LIMITS_SENTENCE =
  'This note shows trades in the covered range only. It does not show who owns the wallets or why they traded.';

/** The note: the news, each pool, and what the data cannot show. Every figure is a placeholder. */
export function buildDraft(parts: DraftParts, ids: Ids): BuiltDraft | undefined {
  const headline = say(ids, '[[token.symbol]]: trades before the news came out');
  const anyFlow = parts.pools.some(
    ({ flow }) => flow.analysis.window.buyCount + flow.analysis.window.sellCount > 0,
  );
  const tagged = present([
    say(
      ids,
      parts.titleTranslated
        ? 'The post, which Angler titles in English as [[news.title]], came out at [[news.published]].'
        : 'The news [[news.title]] came out at [[news.published]].',
      { brief: true },
    ),
    say(ids, 'Angler ingested it at [[news.ingested]].'),
    whySentence(parts.match, ids.has('news.coin'), ids),
    // A short post is about the pool the note leads with; the other pools are in the full note.
    ...parts.pools.flatMap((chosen, index) => {
      const sentences = poolSentences(chosen, { anyFlow }, ids);
      return index === 0 ? sentences : sentences.map((tagged) => ({ ...tagged, brief: false }));
    }),
    say(ids, LIMITS_SENTENCE, { cite: tradesRanges(parts.pools), brief: true }),
    say(ids, signerSentence(parts.pools), { cite: tradesRanges(parts.pools), brief: true }),
  ]);
  if (!headline || tagged.length === 0) return undefined;
  return {
    draft: { headline: headline.sentence.text, sentences: tagged.map((t) => t.sentence) },
    summary: parts.pools.flatMap(({ pool, flow }) => summaryOf(pool, flow, ids) ?? []),
    ...(ids.has('news.tag') && ids.has('news.match') && { why: whyIds(ids) }),
    afterParts: afterPartsOf(tagged, parts.pools, ids),
    brief: tagged.flatMap((t, index) => (t.brief ? [index] : [])),
  };
}
