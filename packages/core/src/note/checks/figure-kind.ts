import type { Evidence, NoteDraft } from '../../data-model.ts';
import type { GroundingIssue } from '../grounding.ts';

type Kind = Evidence['kind'];

/**
 * The nouns that name each kind of figure. The record is exhaustive on purpose: a new evidence kind
 * must say here which words name it. A kind with no words is never checked (the model does not
 * write about it). The price kinds (`price`, `price_change`, `ohlcv`) share their words: "the price
 * rose {change}", "it trades near its low at {price}" and "the decline took it to {price}" are right.
 */
const NAMES: Record<Kind, readonly string[]> = {
  price: ['price'],
  price_change: [
    'price',
    'change',
    'gain',
    'loss',
    'decline',
    'drop',
    'increase',
    'percent',
    'percentage',
  ],
  ohlcv: ['price', 'high', 'low', 'range', 'swing'],
  volume: ['volume', 'turnover'],
  liquidity: ['liquidity', 'reserve'],
  market_cap: ['cap', 'capitalization', 'capitalisation', 'valuation'],
  trades: ['buy', 'sell', 'buyer', 'seller'],
  holders: ['holder', 'wallet', 'owner', 'supply'],
  supply: ['supply'],
  authority: ['authority'],
  news: ['headline', 'article'],
  news_check: [],
  insight: [],
  new_pool: [],
  large_trades: [],
  holder_concentration: [],
  window: [],
  pool: [],
  news_split: [],
  top_holders: [],
  track_record: [],
  token: [],
};

/** Words before a figure that can describe it: from the last pause, at most this many. */
const WORDS_BEFORE = 8;
/** Words after a figure that can describe it ("{e5} in liquidity"): up to the next pause. */
const WORDS_AFTER = 3;
/** A shorter word keeps its last letter: "was", "gas". */
const MIN_PLURAL_LENGTH = 4;

const PRICE_KINDS: ReadonlySet<Kind> = new Set<Kind>(['price', 'price_change', 'ohlcv']);

/** The kinds whose words may stand next to each other: the price kinds, and each other kind alone. */
const compatible = (a: Kind, b: Kind) => a === b || (PRICE_KINDS.has(a) && PRICE_KINDS.has(b));

const KINDS_BY_NAME = new Map<string, Set<Kind>>();
for (const [kind, names] of Object.entries(NAMES) as [Kind, readonly string[]][]) {
  for (const name of names)
    KINDS_BY_NAME.set(name, (KINDS_BY_NAME.get(name) ?? new Set()).add(kind));
}

/** Plural to singular, enough for the nouns above: buys, holders, authorities. */
function singular(word: string): string {
  const lower = word.toLowerCase();
  if (lower.endsWith('ies')) return `${lower.slice(0, -3)}y`;
  return lower.length >= MIN_PLURAL_LENGTH && !lower.endsWith('ss')
    ? lower.replace(/s$/, '')
    : lower;
}

type Token =
  | { type: 'figure'; id: string }
  | { type: 'word'; kinds: ReadonlySet<Kind> | undefined; text: string }
  | { type: 'pause' };

const TOKEN_PATTERN = /\{(e\d+)\}|(\p{L}+)|([.,;:!?()[\]–—])/gu;

function tokenize(text: string): Token[] {
  return Array.from(text.matchAll(TOKEN_PATTERN), (match): Token => {
    if (match[1]) return { type: 'figure', id: match[1] };
    if (match[2]) {
      return { type: 'word', text: match[2], kinds: KINDS_BY_NAME.get(singular(match[2])) };
    }
    return { type: 'pause' };
  });
}

type Word = Extract<Token, { type: 'word' }>;

/** The words on one side of a figure, up to a pause, another figure or the limit. */
function wordsNear(tokens: readonly Token[], from: number, step: 1 | -1, limit: number): number[] {
  const found: number[] = [];
  for (let i = from + step; i >= 0 && i < tokens.length && found.length < limit; i += step) {
    if (tokens[i]?.type !== 'word') break;
    found.push(i);
  }
  return found;
}

const wordAt = (tokens: readonly Token[], index: number): Word => tokens[index] as Word;

function checkText(
  where: GroundingIssue['where'],
  text: string,
  byId: ReadonlyMap<string, Evidence>,
): GroundingIssue[] {
  const tokens = tokenize(text);
  const issues: GroundingIssue[] = [];
  /** The words up to a figure's own name after it ("{e5} in liquidity") belong to it: the next figure skips them. */
  const claimed = new Set<number>();
  tokens.forEach((token, index) => {
    if (token.type !== 'figure') return;
    const item = byId.get(token.id);
    if (!item || NAMES[item.kind].length === 0) return;
    const own = (word: Word) =>
      word.kinds !== undefined && [...word.kinds].some((kind) => compatible(kind, item.kind));
    const after = wordsNear(tokens, index, 1, WORDS_AFTER);
    const named = after.findIndex((at) => own(wordAt(tokens, at)));
    if (named >= 0) for (const at of after.slice(0, named + 1)) claimed.add(at);
    const before = wordsNear(tokens, index, -1, WORDS_BEFORE)
      .filter((at) => !claimed.has(at))
      .map((at) => wordAt(tokens, at));
    const foreign = before.find((word) => word.kinds && !own(word));
    if (foreign && !before.some(own)) {
      issues.push({
        where,
        problem: `{${item.id}} is "${item.label}" (${item.kind}), but the words before it speak of "${foreign.text}". Describe each figure by its own label.`,
      });
    }
  });
  return issues;
}

/**
 * Rejects a figure that the words before it describe as another kind of figure: a price called a
 * volume, a percent called a market cap. The grounding check proves that a figure has a source;
 * this proves that the sentence uses the figure for what it is. It looks at the words just before
 * a figure, so it is a small check and not a reading of the sentence: it stays silent when a word
 * of the figure's own kind is there too. Words that a model may use as verbs ("trades", "rose")
 * are not names.
 */
export function checkFigureKinds(
  draft: NoteDraft,
  evidence: readonly Evidence[],
): GroundingIssue[] {
  const byId = new Map(evidence.map((item) => [item.id, item]));
  return [
    ...checkText('headline', draft.headline, byId),
    ...draft.sentences.flatMap((sentence, index) =>
      checkText(`sentence ${index + 1}`, sentence.text, byId),
    ),
  ];
}
