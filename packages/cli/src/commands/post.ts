import { type Config, createWhoKnew, type Pipeline } from '@angler-movers/core';
import { type ChannelName, enabledChannels } from '../adapters/index.ts';
import { UsageError } from '../args.ts';
import type { Out } from '../log.ts';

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
  const result = await channel.send(note);
  if (!result.ok) throw new Error(`Posting to ${to} failed: ${result.error}`);
  out(`Posted note ${note.id} to ${to}.`);
}
