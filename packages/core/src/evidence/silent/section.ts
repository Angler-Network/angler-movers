import type { Evidence, NoteSection } from '../../data-model.ts';
import { LIQUIDITY_LABEL, POOL_CREATED_LABEL } from '../items/coingecko-items.ts';
import { holderView } from '../items/holder-types.ts';
import { LABELS } from './labels.ts';
import { feedUnread, hasSilentSection } from './silent-hint.ts';

type Sentence = NoteSection['sentences'][number];

/** Whether the trades cover the window is a fact, not a figure: it is written out and cites its item. */
function coverage(covers: Evidence | undefined): Sentence[] {
  if (!covers) return [];
  const covered = covers.value === 'yes';
  return [
    {
      text: covered
        ? 'These trades cover the whole window of the move.'
        : 'These trades do not cover the whole window of the move: the read reached only the range stated above, so large trades outside it are not counted.',
      evidence: [covers.id],
    },
  ];
}

export const SECTION_TITLE = 'No matching Angler news';

/** The title notes stored before the rename carry: "silent" read as "no news anywhere" next to a CoinGecko insight. */
const OLD_SECTION_TITLE = 'Silent move';

/** A stored note with the section title of the current wording; the sentences are kept as written. */
export function withCurrentSectionTitle<T extends { sections?: NoteSection[] | undefined }>(
  note: T,
): T {
  if (!note.sections?.some((section) => section.title === OLD_SECTION_TITLE)) return note;
  return {
    ...note,
    sections: note.sections.map((section) =>
      section.title === OLD_SECTION_TITLE ? { ...section, title: SECTION_TITLE } : section,
    ),
  };
}

/** A sentence from a template with `{key}` slots; it cites the items of the slots it uses. */
function sentence(text: string, slots: Record<string, Evidence | undefined>): Sentence[] {
  const used = Object.entries(slots).filter(([key]) => text.includes(`{${key}}`));
  if (used.some(([, item]) => !item)) return [];
  const items = used.flatMap(([, item]) => (item ? [item] : []));
  return [
    {
      text: used.reduce((out, [key, item]) => out.replaceAll(`{${key}}`, `{${item?.id}}`), text),
      evidence: items.map((item) => item.id),
    },
  ];
}

/**
 * The section the agent writes itself for a move with no matching Angler news, from the evidence only. It exists when the
 * evidence holds the Angler check and no news item; each cause appears only when the data shows it. The wording is
 * fixed here, so the claim stays "no news in the Angler feed in the window", never "no news exists".
 */
export function silentSection(
  evidence: readonly Evidence[],
  { demo = false }: { demo?: boolean } = {},
): NoteSection | undefined {
  if (!hasSilentSection(evidence)) return undefined;
  const find = (kind: Evidence['kind'], label: string) =>
    evidence.find((item) => item.kind === kind && item.label === label);
  const large = (label: string) => find('large_trades', label);

  // The count comes from an API call a reader opens only with a key; the linked page is the public feed.
  const origin = demo
    ? 'The count comes from a recorded Angler API response.'
    : 'The count comes from an Angler API request that needs an Angler key.';
  const opening = sentence(
    `No news in the Angler feed in {window}: the Angler API returned {count} items that have this token as their subject in this window. ${origin} The linked page is the public Angler news feed, where the token can be searched. The onchain data below may relate to the move; it does not prove a cause.`,
    { window: find('news_check', LABELS.newsWindow), count: find('news_check', LABELS.newsCount) },
  );
  if (opening.length === 0) return undefined;

  // A top pool younger than the window states its creation in the note's own sentence: once is enough.
  const holders = holderView(evidence);
  const typed = holders?.wallets && holders.walletShare ? holders : undefined;
  const created = find('new_pool', LABELS.poolCreated);
  const stated = created && created.value === find('pool', POOL_CREATED_LABEL)?.value;
  const causes = [
    ...(stated
      ? []
      : sentence(
          'A new pool of this token, which holds {reserve} in reserve now, was created at {created}.',
          { created, reserve: find('new_pool', LABELS.poolReserve) },
        )),
    ...sentence(
      'Trades above {threshold} in the window of the move: {count} between {first} and {last}, of which {buys} buys worth {buyUsd} and {sells} sells worth {sellUsd}.',
      {
        threshold: large(LABELS.largeThreshold),
        count: large(LABELS.largeCount),
        first: large(LABELS.largeFirst),
        last: large(LABELS.largeLast),
        buys: large(LABELS.largeBuyCount),
        buyUsd: large(LABELS.largeBuyUsd),
        sells: large(LABELS.largeSellCount),
        sellUsd: large(LABELS.largeSellUsd),
      },
    ),
    ...coverage(large(LABELS.largeCovers)),
    ...sentence(
      `The largest holders CoinGecko lists, {holders} in all, hold {share} of the supply together. ${
        typed
          ? 'Without the pools, program accounts and burn addresses among the top holders, the {wallets} wallets left hold {walletShare}. Exchange wallets and multisig vaults count as wallets: the account data does not tell them apart.'
          : 'The list can include pool and exchange accounts.'
      }`,
      {
        holders: find('holder_concentration', LABELS.holdersCount),
        share: find('holder_concentration', LABELS.holdersShare),
        wallets: typed?.wallets,
        walletShare: typed?.walletShare,
      },
    ),
    ...sentence(
      'The top pool holds {liquidity} in reserve now. CoinGecko gives no liquidity history, so no change in liquidity is stated.',
      { liquidity: find('liquidity', LIQUIDITY_LABEL) },
    ),
  ];
  return { title: SECTION_TITLE, sentences: [...opening, ...causes] };
}

export const UNREAD_TITLE = 'News not checked';

/**
 * What the note says when the Angler feed could not be read: the news is not checked, which is not
 * the same as "no news". The wording is fixed so a model cannot turn the gap into a finding.
 */
export function unreadSection(evidence: readonly Evidence[]): NoteSection | undefined {
  const item = evidence.find((e) => e.kind === 'news_check' && e.label === LABELS.feedRead);
  if (!item || !feedUnread(evidence)) return undefined;
  const reason = evidence.find(
    (e) => e.kind === 'news_check' && e.label === LABELS.feedUnreadReason,
  );
  const tail = 'The news for this token is not checked. This note makes no claim about the news.';
  return {
    title: UNREAD_TITLE,
    sentences: [
      reason
        ? {
            text: `The Angler feed could not be read: {${reason.id}} ${tail}`,
            evidence: [item.id, reason.id],
          }
        : {
            text: 'The Angler feed could not be read, so the news for this token is not checked. This note makes no claim about the news.',
            evidence: [item.id],
          },
    ],
  };
}

export const LEFT_OUT_TITLE = 'News that only mentions the token';

/**
 * The count of the items Angler tags with the token that are left out of the news of the move,
 * because they mention it in passing or are about another asset. The wording is fixed: the count is
 * the whole claim.
 */
export function leftOutSection(evidence: readonly Evidence[]): NoteSection | undefined {
  const item = evidence.find((e) => e.kind === 'news_check' && e.label === LABELS.newsLeftOut);
  if (!item) return undefined;
  return {
    title: LEFT_OUT_TITLE,
    sentences: [
      {
        text: `{${item.id}} more Angler items tagged with this token in the window of the move mention it in passing or are about another asset. They are not counted as news about it.`,
        evidence: [item.id],
      },
    ],
  };
}
