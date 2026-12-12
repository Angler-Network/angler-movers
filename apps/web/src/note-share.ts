import type { Config, Evidence, Note, WhoKnewNote } from '@angler-movers/core';
import {
  CAUSE_TEXT,
  causeOf,
  evidenceById,
  formatValue,
  noFlowLine,
  toPlainText,
  VERDICT_TEXT,
} from './core.ts';
import { noteVerdict } from './verdict.ts';

/** What a link to a note shows: a title, a description, and the lines of the image drawn for it. */
export interface Share {
  title: string;
  description: string;
  /** The label, drawn in the colour of what it says. */
  label: string;
  tone: 'up' | 'down' | 'muted';
  tiles: { label: string; value: string }[];
}

const hostOf = (url: string) => new URL(url).host;

const figure = (byId: ReadonlyMap<string, Evidence>, id: string) => {
  const item = byId.get(id);
  return item === undefined ? '-' : formatValue(item);
};

const TONE = {
  'unusual-buying': 'up',
  'unusual-selling': 'down',
  'nothing-unusual': 'muted',
  'not-enough-data': 'muted',
} as const;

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
    };
  }
  return {
    title: `${note.token.symbol}: ${VERDICT_TEXT[verdict.label].toLowerCase()} the news`,
    description: `${toPlainText(verdict.text, byId)} ${source}`,
    label: VERDICT_TEXT[verdict.label],
    tone: TONE[verdict.label],
    tiles: verdict.tiles.map(({ label, id }) => ({ label, value: figure(byId, id) })),
  };
}

/** The finding of a move note: the token, the change and its period, the cause label. */
export function moveShare(note: Note, config: Config): Share {
  const byId = evidenceById(note.evidence);
  const { move } = note;
  const change = formatValue({ kind: 'price_change', value: move.changePct, unit: 'pct' });
  const cause = CAUSE_TEXT[causeOf(move, note.evidence, config.evidence)];
  const [lead] = note.draft.sentences;
  const own = (kind: Evidence['kind']) => note.evidence.find((item) => item.kind === kind);
  const tiles = [
    { label: 'Volume', item: own('volume') },
    { label: 'Liquidity', item: own('liquidity') },
  ].flatMap(({ label, item }) => (item ? [{ label, value: formatValue(item) }] : []));
  return {
    title: `${move.token.symbol} ${change} in ${move.window}. Cause: ${cause}`,
    description: lead ? toPlainText(lead.text, byId) : toPlainText(note.draft.headline, byId),
    label: `Cause: ${cause}`,
    tone: move.changePct >= 0 ? 'up' : 'down',
    tiles,
  };
}
