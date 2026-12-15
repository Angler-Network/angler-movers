import type { Evidence, Note, Source } from '../../model.ts';
import { placeholderIds } from '../checks/grounding.ts';
import { allSentences } from './sections.ts';

export const PROVIDER_NAMES = {
  coingecko: 'CoinGecko',
  angler: 'Angler',
  solana: 'Solana',
  backtest: 'Track record',
} as const;
/** The attribution guide's line for CoinGecko and GeckoTerminal (onchain) data alike. */
export const ATTRIBUTION_TEXT = 'Powered by CoinGecko API';

export type CitedSource = { provider: Source['provider']; url: string; name: string };

/**
 * The pages a sentence cites, one per URL. A provider cited more than once gets a number, so
 * two links never read the same.
 */
export function citedSources(
  ids: readonly string[],
  byId: ReadonlyMap<string, Evidence>,
): CitedSource[] {
  const sources = new Map<string, Source>();
  for (const id of ids) {
    const source = byId.get(id)?.source;
    if (source) sources.set(source.url, source);
  }
  const perProvider = new Map<string, number>();
  for (const { provider } of sources.values()) {
    perProvider.set(provider, (perProvider.get(provider) ?? 0) + 1);
  }
  const seen = new Map<string, number>();
  return Array.from(sources.values(), ({ provider, url }) => {
    const index = (seen.get(provider) ?? 0) + 1;
    seen.set(provider, index);
    const base = PROVIDER_NAMES[provider];
    return {
      provider,
      url,
      name: (perProvider.get(provider) ?? 0) > 1 ? `${base} ${index}` : base,
    };
  });
}

/** CoinGecko data is shown when a figure or a cited source of the note comes from CoinGecko. */
export function showsCoingecko(note: Pick<Note, 'draft' | 'sections' | 'evidence'>): boolean {
  const byId = new Map(note.evidence.map((item) => [item.id, item]));
  const shown = new Set(placeholderIds(note.draft.headline));
  for (const sentence of allSentences(note)) {
    for (const id of [...sentence.evidence, ...placeholderIds(sentence.text)]) shown.add(id);
  }
  return Array.from(shown).some((id) => byId.get(id)?.source.provider === 'coingecko');
}
