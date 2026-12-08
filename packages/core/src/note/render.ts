import type { Evidence, Note } from '../model.ts';
import { DIALECTS, type Dialect, type NoteFormat } from './dialects.ts';
import { formatValue } from './format.ts';
import { checkGrounding, describeIssues, placeholderIds, placeholderPattern } from './grounding.ts';

export const PROVIDER_NAMES = {
  coingecko: 'CoinGecko',
  angler: 'Angler',
  solana: 'Solana',
} as const;
export const ATTRIBUTION_TEXT = 'Data from CoinGecko';

export type RenderOptions = { coingeckoUrl: string };

export class UngroundedNoteError extends Error {
  override name = 'UngroundedNoteError';
}

/** One pass over the text: a figure is looked up by its whole id, so {e10} never reads as {e1}. */
function fillPlaceholders(text: string, byId: Map<string, Evidence>, dialect: Dialect): string {
  let out = '';
  let last = 0;
  for (const match of text.matchAll(placeholderPattern())) {
    const evidence = byId.get(match[1] ?? '');
    if (!evidence) throw new UngroundedNoteError(`Unknown evidence id ${match[1]}.`);
    out += dialect.text(text.slice(last, match.index));
    out += dialect.link(formatValue(evidence), evidence.source.url);
    last = match.index + match[0].length;
  }
  return out + dialect.text(text.slice(last));
}

function sourceLinks(
  ids: readonly string[],
  byId: Map<string, Evidence>,
  dialect: Dialect,
): string {
  const sources = new Map<string, Evidence['source']>();
  for (const id of ids) {
    const source = byId.get(id)?.source;
    if (source) sources.set(source.url, source);
  }
  const perProvider = new Map<string, number>();
  for (const { provider } of sources.values()) {
    perProvider.set(provider, (perProvider.get(provider) ?? 0) + 1);
  }
  const seen = new Map<string, number>();
  const links = Array.from(sources.values(), ({ provider, url }) => {
    const index = (seen.get(provider) ?? 0) + 1;
    seen.set(provider, index);
    const name = PROVIDER_NAMES[provider];
    return dialect.link((perProvider.get(provider) ?? 0) > 1 ? `${name} ${index}` : name, url);
  });
  return links.length > 0 ? ` (${links.join(', ')})` : '';
}

/** Coingecko data is shown when a figure or a cited source of the note comes from Coingecko. */
function showsCoingecko(note: Note, byId: Map<string, Evidence>): boolean {
  const shown = new Set(placeholderIds(note.draft.headline));
  for (const sentence of note.draft.sentences) {
    for (const id of [...sentence.evidence, ...placeholderIds(sentence.text)]) shown.add(id);
  }
  return Array.from(shown).some((id) => byId.get(id)?.source.provider === 'coingecko');
}

/** Renders a grounded note; refuses a note that fails the grounding check. */
export function renderNote(note: Note, format: NoteFormat, options: RenderOptions): string {
  const grounding = checkGrounding(note.draft, note.evidence);
  if (!grounding.ok) {
    throw new UngroundedNoteError(`Note is not grounded:\n${describeIssues(grounding.issues)}`);
  }
  const dialect = DIALECTS[format];
  const byId = new Map(note.evidence.map((item) => [item.id, item]));

  const blocks = [
    dialect.bold(fillPlaceholders(note.draft.headline, byId, dialect)),
    note.draft.sentences
      .map(
        (sentence) =>
          fillPlaceholders(sentence.text, byId, dialect) +
          sourceLinks(sentence.evidence, byId, dialect),
      )
      .join('\n'),
  ];
  if (showsCoingecko(note, byId)) {
    blocks.push(dialect.link(ATTRIBUTION_TEXT, options.coingeckoUrl));
  }
  return blocks.join('\n\n');
}
