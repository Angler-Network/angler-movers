import type { Evidence, NoteDraft } from '../../data-model.ts';
import { POOL_CHOICE_LABEL, PRICE_WINDOW_LABEL } from '../../evidence/items/pool-items.ts';
import {
  BUY_TRADES_LABEL,
  SELL_TRADES_LABEL,
  TRADES_COUNT_LABEL,
  TRADES_RANGE_LABEL,
} from '../../evidence/items/trade-items.ts';
import { isFlatChange } from '../format.ts';
import { type GroundingIssue, placeholderIds, placeholderPattern } from '../grounding.ts';
import { rangeIssues } from './range-check.ts';
import { poolCreated, youngPoolIssues, youngPoolRepeatIssues } from './young-pool.ts';
import { zeroCountIssues } from './zero-check.ts';

type Where = GroundingIssue['where'];
type Text = { where: Where; text: string };

const UP_WORDS =
  /\b(?:up|rose|rise[sn]?|rising|gain(?:s|ed|ing)?|climb(?:s|ed|ing)?|surg(?:e[sd]?|ing)|jump(?:s|ed|ing)?|higher|increase[sd]?|increasing)\b/i;
const DOWN_WORDS =
  /\b(?:down|fell|fall(?:s|en|ing)?|drop(?:s|ped|ping)?|declin(?:e[sd]?|ing)|lower|slid(?:e|es|ing)?|slump(?:s|ed|ing)?|decrease[sd]?|decreasing|lost|loss(?:es)?)\b/i;

/** `from {e3} to {e4}`: a stretch of at most a few words may sit between the words and the figures. */
const FROM_TO = /\bfrom\b[^.{}]{0,30}\{(e\d+)\}[^.{}]{0,30}\bto\b[^.{}]{0,30}\{(e\d+)\}/gi;

const TRADE_COUNT_LABELS: ReadonlySet<string> = new Set([
  BUY_TRADES_LABEL,
  SELL_TRADES_LABEL,
  TRADES_COUNT_LABEL,
]);

const PRICE_KINDS: ReadonlySet<Evidence['kind']> = new Set(['price', 'ohlcv']);

const textsOf = (draft: NoteDraft): Text[] => [
  { where: 'headline', text: draft.headline },
  ...draft.sentences.map((sentence, index) => ({
    where: `sentence ${index + 1}` as const,
    text: sentence.text,
  })),
];

const labelled = (evidence: readonly Evidence[], kind: Evidence['kind'], label: string) =>
  evidence.find((item) => item.kind === kind && item.label === label);

/** The note names the window of its price change in the headline and in the text; a young pool says its age instead. */
function windowIssues(texts: readonly Text[], evidence: readonly Evidence[]): GroundingIssue[] {
  const window = labelled(evidence, 'window', PRICE_WINDOW_LABEL);
  if (!window || poolCreated(evidence)) return [];
  const cites = (text: string) => placeholderIds(text).includes(window.id);
  const [headline, ...sentences] = texts;
  const issues: GroundingIssue[] = [];
  if (headline && !cites(headline.text)) {
    issues.push({
      where: 'headline',
      problem: `does not name the window of the price change. Write "over the last {${window.id}}" ("${window.label}") in the headline.`,
    });
  }
  if (!sentences.some(({ text }) => cites(text))) {
    issues.push({
      where: 'output',
      problem: `no sentence names the window of the price change. Write "over the last {${window.id}}" in the sentence that states the change, and cite ${window.id}.`,
    });
  }
  return issues;
}

/** The note says which pool its change is from and why that pool: the most liquid one that traded. */
function poolIssues(texts: readonly Text[], evidence: readonly Evidence[]): GroundingIssue[] {
  const pool = labelled(evidence, 'pool', POOL_CHOICE_LABEL);
  if (!pool) return [];
  const [, ...sentences] = texts;
  return sentences.some(({ text }) => placeholderIds(text).includes(pool.id))
    ? []
    : [
        {
          where: 'output',
          problem: `no sentence says which pool the change is from. Write "in {${pool.id}}" in the sentence that states the change, and cite ${pool.id}.`,
        },
      ];
}

/** Words that give a view of the flow: they need the range of the trades next to them. */
const FLOW_WORDS =
  /\b(?:(?:buy|sell)[- ]heavy|(?:buying|selling|buy|sell) pressure|heavy (?:buying|selling)|net (?:buying|selling)|one-sided|(?:lean|leans|leaned|leaning) (?:to|toward|towards) (?:buying|selling|buys|sells)|(?:buying|selling) (?:outnumbered|dominated|led)|(?:buys|sells) led|flow)\b/i;

/** A sentence that gives the buy or sell trades, or a view of the flow, also gives the range of the sample. */
function tradesIssues(texts: readonly Text[], evidence: readonly Evidence[]): GroundingIssue[] {
  const range = labelled(evidence, 'window', TRADES_RANGE_LABEL);
  if (!range) return [];
  const byId = new Map(evidence.map((item) => [item.id, item]));
  return texts.flatMap(({ where, text }) => {
    const ids = placeholderIds(text);
    const counts = ids.some((id) => TRADE_COUNT_LABELS.has(byId.get(id)?.label ?? ''));
    const flow = FLOW_WORDS.test(text);
    return (counts || flow) && !ids.includes(range.id)
      ? [
          {
            where,
            problem: `${counts ? 'gives trade counts' : 'speaks of the flow'} without the time range the trades cover. Add "over {${range.id}}" ("${range.label}") to the same sentence and cite ${range.id}; draw no conclusion about the flow beyond that range.`,
          },
        ]
      : [];
  });
}

/** Words next to a change figure that state a direction: back to the last pause, forward to the next. */
const BEFORE = 4;
const AFTER = 3;
const PAUSE = /[.,;:!?()[\]–—]/;
const NEGATION = /\b(?:not|no|never|without|neither|nor)\b|n['’]t\b/i;

function neighbourhood(text: string, start: number, end: number): string {
  const before = text.slice(0, start).split(PAUSE).pop() ?? '';
  const after = text.slice(end).split(PAUSE)[0] ?? '';
  const words = (part: string) => part.match(/[\p{L}'’-]+/gu) ?? [];
  return [...words(before).slice(-BEFORE), ...words(after).slice(0, AFTER)].join(' ');
}

/** `up` or `down` when the words state one direction and no negation is near, else undefined. */
function statedDirection(words: string): 'up' | 'down' | undefined {
  if (NEGATION.test(words)) return undefined;
  const up = UP_WORDS.test(words);
  const down = DOWN_WORDS.test(words);
  if (up === down) return undefined;
  return up ? 'up' : 'down';
}

const wording = (sign: number) => (sign > 0 ? 'up' : 'down');
const signOf = (change: number) => (isFlatChange(change) ? 0 : Math.sign(change));

/**
 * The direction words next to a change figure agree with its sign, and a headline that shows no
 * change figure agrees with the change the note cites. A change that rounds to zero is flat: no
 * direction word agrees with it. Words elsewhere in the sentence are not read:
 * "despite higher volume, the pool changed {e4}" says nothing about the change.
 */
function directionIssues(texts: readonly Text[], evidence: readonly Evidence[]): GroundingIssue[] {
  const changes = new Map(
    evidence.flatMap((item) =>
      item.kind === 'price_change' && typeof item.value === 'number' ? [[item.id, item.value]] : [],
    ),
  );
  const noteSigns = new Set(Array.from(changes.values(), signOf));
  const wrong = (where: Where, said: 'up' | 'down', sign: number): GroundingIssue => ({
    where,
    problem:
      sign === 0
        ? `says the price went ${said}, but the change it shows rounds to zero. Say the price was flat, with no up or down word.`
        : `says the price went ${said}, but the change it shows is ${sign > 0 ? 'positive' : 'negative'}. State the direction the change has.`,
  });
  return texts.flatMap(({ where, text }) => {
    const shown = Array.from(text.matchAll(placeholderPattern())).flatMap((match) => {
      const value = changes.get(match[1] ?? '');
      return value === undefined
        ? []
        : [{ sign: signOf(value), at: match.index ?? 0, len: match[0].length }];
    });
    if (shown.length === 0) {
      const [only] = noteSigns;
      const said = noteSigns.size === 1 && where === 'headline' ? statedDirection(text) : undefined;
      return said && only && wording(only) !== said ? [wrong(where, said, only)] : [];
    }
    return shown.flatMap(({ sign, at, len }) => {
      const said = statedDirection(neighbourhood(text, at, at + len));
      return said && (sign === 0 || wording(sign) !== said) ? [wrong(where, said, sign)] : [];
    });
  });
}

/**
 * A "from X to Y" pair of prices is only the low and the high of the window: no stored price is the
 * open or the close, so a pair that includes the current price would state a move the percent does not.
 */
function pairIssues(texts: readonly Text[], evidence: readonly Evidence[]): GroundingIssue[] {
  const byId = new Map(evidence.map((item) => [item.id, item]));
  return texts.flatMap(({ where, text }) =>
    Array.from(text.matchAll(FROM_TO)).flatMap((match) => {
      const kinds = [match[1], match[2]].map((id) => byId.get(id ?? '')?.kind);
      const prices = kinds.every((kind) => kind !== undefined && PRICE_KINDS.has(kind));
      const range = kinds.every((kind) => kind === 'ohlcv');
      return prices && !range
        ? [
            {
              where,
              problem:
                'writes a "from X to Y" pair of prices, but no stored price is the open or the close of the window of the change. Give the change and the window; a pair is only the low and the high of the window.',
            },
          ]
        : [];
    }),
  );
}

const MOVING_VERBS =
  'rose|fell|dropped|climbed|jumped|surged|slid|declined|gained|lost|increased|decreased';
/** "The change fell": a change is not a thing that rises or falls, the token or its price does. */
const CHANGE_AS_SUBJECT = new RegExp(
  `\\b(?:change|move|movement)(?:\\s+(?:of|in)\\s+(?:the\\s+)?(?:top\\s+)?(?:pool|\\{e\\d+\\}))*\\s+(?:${MOVING_VERBS})\\b`,
  'i',
);

/** A direction verb belongs to the token or its price, never to "the change" or "the move". */
function subjectIssues(texts: readonly Text[]): GroundingIssue[] {
  return texts.flatMap(({ where, text }) => {
    const found = CHANGE_AS_SUBJECT.exec(text);
    return found
      ? [
          {
            where,
            problem: `says "${found[0]}": the change does not rise or fall, the token or its price does. Write "<symbol> ${found[0].split(/\s+/).pop()} {eN}" or "the price ${found[0].split(/\s+/).pop()} {eN}".`,
          },
        ]
      : [];
  });
}

/**
 * Rejects a draft whose words disagree with its figures in a way the grounding check cannot see: a
 * change with no window, trade counts with no time range, "fell" next to a positive change, a
 * "from X to Y" pair of prices that the percent does not connect, and a low-high range that is
 * narrower than the change stated beside it.
 */
export function checkConsistency(
  draft: NoteDraft,
  evidence: readonly Evidence[],
): GroundingIssue[] {
  const texts = textsOf(draft);
  return [
    ...windowIssues(texts, evidence),
    ...youngPoolIssues(texts, evidence),
    ...youngPoolRepeatIssues(texts, evidence),
    ...poolIssues(texts, evidence),
    ...tradesIssues(texts, evidence),
    ...directionIssues(texts, evidence),
    ...subjectIssues(texts),
    ...pairIssues(texts, evidence),
    ...rangeIssues(texts, evidence),
    ...zeroCountIssues(texts, evidence),
  ];
}
