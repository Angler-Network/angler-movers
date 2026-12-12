import { type Config, createWhoKnew, type Pipeline, plural } from '@angler-movers/core';
import { withCard } from '../adapters/card.ts';
import type { ShortPost } from '../adapters/channel.ts';
import { type ChannelName, enabledChannels } from '../adapters/index.ts';
import { UsageError } from '../args.ts';
import type { Out } from '../log.ts';

/** A Who knew note marks the sentences of its finding for a short post. */
const WHO_KNEW_KEPT =
  'the news line, the flow before publication, the buyers, the price after, the coverage and the limits';

export function shortContents(
  { link, attribution, sentences }: ShortPost,
  whoKnew = false,
): string {
  const parts = [
    'the headline',
    sentences > 0 &&
      `${sentences} ${plural(sentences, 'sentence')} of the note${whoKnew ? ` (${WHO_KNEW_KEPT})` : ''}`,
    link && 'a link to the full note',
    attribution && 'the CoinGecko attribution',
  ].filter(Boolean);
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : `${parts[0]}`;
}

export async function post(
  config: Config,
  pipeline: Pipeline,
  noteId: string,
  to: ChannelName,
  out: Out,
): Promise<void> {
  const stored = await pipeline.store.get(noteId);
  const whoKnew = stored ? undefined : await createWhoKnew(config).get(noteId);
  const note = stored ?? (whoKnew && { ...whoKnew, page: 'who-knew' });
  if (!note)
    throw new UsageError(
      `No stored note with id ${noteId}. List them with: movers notes, or movers whoknew <token>`,
    );
  const channel = enabledChannels(config).find((c) => c.name === to);
  if (!channel) throw new UsageError(`Channel ${to} is not set up: fill its variables in .env.`);
  const result = await channel.send(withCard(config, note));
  if (!result.ok) throw new Error(`Posting to ${to} failed: ${result.error}`);
  out(
    result.short
      ? `Posted note ${note.id} to ${to} as a short post: the full note is over the ${to} limit. The post holds ${shortContents(result.short, whoKnew !== undefined)}.${result.short.link ? '' : ' Set NOTE_BASE_URL to add a link to the full note.'}`
      : `Posted note ${note.id} to ${to}.`,
  );
}
