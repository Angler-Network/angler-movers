import type { Config, Evidence, Note, WhoKnewNote } from '@angler-movers/core';
import {
  cardFigures,
  causeLabel,
  causeOf,
  evidenceById,
  formatTime,
  formatValue,
  isFlatChange,
  noFlowLine,
  POOL_LIQUIDITY_NAME,
  poolVolumeName,
  toPlainText,
  VERDICT_TEXT,
} from '../../core.ts';
import { noteVerdict } from '../view/verdict.ts';

/** What a link to a note shows: a title, a description, and the lines of the image drawn for it. */
export interface Share {
  title: string;
  description: string;
  /** The label, drawn in the colour of what it says. */
  label: string;
  tone: 'up' | 'down' | 'muted';
  tiles: { label: string; value: string; tone?: 'up' | 'down' }[];
  /** When the news came out, for the image: "12 Dec 2026, 00:47 UTC". */
  published?: string;
}

const hostOf = (url: string) => new URL(url).host;

const figure = (byId: ReadonlyMap<string, Evidence>, id: string) => {
  const item = byId.get(id);
  return item === undefined ? '—' : formatValue(item);
};

const TONE = {
  'unusual-buying': 'up',
  'unusual-selling': 'down',
  'nothing-unusual': 'muted',
  'not-enough-data': 'muted',
} as const;

/** The title of a link by the label of the verdict: the label as a phrase that ends the sentence "SYMBOL: ... the news". */
const TITLE_PHRASE = {
  'unusual-buying': 'unusual buying before the news',
  'unusual-selling': 'unusual selling before the news',
  'nothing-unusual': 'nothing unusual before the news',
  'not-enough-data': 'trades before the news',
} as const;

/** The four figures of the image, in this order, by the label of the verdict tile. */
const IMAGE_TILES = ['Bought', 'Sold', 'Wallets', 'Price after'] as const;
const PRICE_AFTER = 'Price after';

/** The finding of a Who knew note, from the same verdict the page shows. */
export function whoKnewShare(note: WhoKnewNote, config: Config): Share {
  const byId = evidenceById(note.evidence);
  const verdict = noteVerdict(note, config);
  const source = `Source: ${hostOf(note.news.url)}.`;
  if (!verdict) {
    return {
      title: `${note.token.symbol}: trades before the news`,
      description: `${noFlowLine(note) ?? 'No trade data.'} ${source}`,
      label: 'No trade in the data',
      tone: 'muted',
      tiles: [],
      published: formatTime(note.news.publishedAt),
    };
  }
  return {
    title: `${note.token.symbol}: ${TITLE_PHRASE[verdict.label]}`,
    description: `${toPlainText(verdict.text, byId)} ${source}`,
    label: VERDICT_TEXT[verdict.label],
    tone: TONE[verdict.label],
    tiles: IMAGE_TILES.flatMap((name) => {
      const tile = verdict.tiles.find(({ label }) => label === name);
      if (!tile) return [];
      const item = byId.get(tile.id);
      const change = name === PRICE_AFTER && typeof item?.value === 'number' ? item.value : 0;
      const tone = isFlatChange(change)
        ? undefined
        : change > 0
          ? ('up' as const)
          : ('down' as const);
      return [{ label: name, value: figure(byId, tile.id), ...(tone && { tone }) }];
    }),
    published: formatTime(note.news.publishedAt),
  };
}

/** The finding of a move note: the token, the change and its period, the cause label. */
export function moveShare(note: Note, config: Config): Share {
  const byId = evidenceById(note.evidence);
  const { move } = note;
  const change = formatValue({ kind: 'price_change', value: move.changePct, unit: 'pct' });
  const cause = causeLabel(causeOf(move, note.evidence, config.evidence));
  const [lead] = note.draft.sentences;
  const { volume, liquidity } = cardFigures(note.evidence);
  const tiles = [
    { label: poolVolumeName(move.window), item: volume },
    { label: POOL_LIQUIDITY_NAME, item: liquidity },
  ].flatMap(({ label, item }) => (item ? [{ label, value: formatValue(item) }] : []));
  return {
    title: `${move.token.symbol} ${change} in ${move.window}. ${cause}`,
    description: lead ? toPlainText(lead.text, byId) : toPlainText(note.draft.headline, byId),
    label: cause,
    tone: move.changePct >= 0 ? 'up' : 'down',
    tiles,
  };
}
