import {
  BUY_TRADES_LABEL,
  PRICE_WINDOW_LABEL,
  SELL_TRADES_LABEL,
  TRADES_COUNT_LABEL,
  TRADES_RANGE_LABEL,
} from '../evidence/coingecko-items.ts';
import type { Evidence, NoteDraft } from '../model.ts';
import { type GroundingIssue, placeholderIds } from './grounding.ts';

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

/** The note names the window of its price change in the headline and in the text. */
function windowIssues(texts: readonly Text[], evidence: readonly Evidence[]): GroundingIssue[] {
  const window = labelled(evidence, 'window', PRICE_WINDOW_LABEL);
  if (!window) return [];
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

/** A sentence that gives the buy or sell trades also gives the time range of the sample. */
function tradesIssues(texts: readonly Text[], evidence: readonly Evidence[]): GroundingIssue[] {
  const range = labelled(evidence, 'window', TRADES_RANGE_LABEL);
  if (!range) return [];
  const byId = new Map(evidence.map((item) => [item.id, item]));
  return texts.flatMap(({ where, text }) => {
    const ids = placeholderIds(text);
    const counts = ids.some((id) => TRADE_COUNT_LABELS.has(byId.get(id)?.label ?? ''));
    return counts && !ids.includes(range.id)
      ? [
          {
            where,
            problem: `gives trade counts without the time range they cover. Add "over {${range.id}}" ("${range.label}") to the same sentence and cite ${range.id}; draw no conclusion about the flow beyond that range.`,
          },
        ]
      : [];
  });
}

/** The words rose, fell, up and down must agree with the sign of the price change they sit next to. */
function directionIssues(texts: readonly Text[], evidence: readonly Evidence[]): GroundingIssue[] {
  const byId = new Map(evidence.map((item) => [item.id, item]));
  return texts.flatMap(({ where, text }) => {
    const signs = new Set(
      placeholderIds(text).flatMap((id) => {
        const item = byId.get(id);
        return item?.kind === 'price_change' && typeof item.value === 'number'
          ? [Math.sign(item.value)]
          : [];
      }),
    );
    const [sign] = signs;
    if (signs.size !== 1 || !sign) return [];
    const up = UP_WORDS.test(text);
    const down = DOWN_WORDS.test(text);
    if (up === down) return [];
    if (sign > 0 === up) return [];
    return [
      {
        where,
        problem: `says the price went ${up ? 'up' : 'down'}, but the change it shows is ${sign > 0 ? 'positive' : 'negative'}. State the direction the change has.`,
      },
    ];
  });
}

/** Only the open and the close of the window of the percent can stand in a "from X to Y" pair; none is stored. */
function pairIssues(texts: readonly Text[], evidence: readonly Evidence[]): GroundingIssue[] {
  const byId = new Map(evidence.map((item) => [item.id, item]));
  return texts.flatMap(({ where, text }) =>
    Array.from(text.matchAll(FROM_TO)).flatMap((match) => {
      const kinds = [match[1], match[2]].map((id) => byId.get(id ?? '')?.kind);
      const prices = kinds.every((kind) => kind !== undefined && PRICE_KINDS.has(kind));
      return prices
        ? [
            {
              where,
              problem:
                'writes a "from X to Y" pair of prices, but no stored price is the open or the close of the window of the change. Give the change and the window, and name a high or a low as a high or a low.',
            },
          ]
        : [];
    }),
  );
}

/**
 * Rejects a draft whose words disagree with its figures in a way the grounding check cannot see: a
 * change with no window, trade counts with no time range, "fell" next to a positive change, and a
 * "from X to Y" pair of prices that the percent does not connect.
 */
export function checkConsistency(
  draft: NoteDraft,
  evidence: readonly Evidence[],
): GroundingIssue[] {
  const texts = textsOf(draft);
  return [
    ...windowIssues(texts, evidence),
    ...tradesIssues(texts, evidence),
    ...directionIssues(texts, evidence),
    ...pairIssues(texts, evidence),
  ];
}
