import type { Config, Pipeline } from '@angler-movers/core';
import { type ChannelName, enabledChannels } from '../adapters/index.ts';
import { UsageError } from '../args.ts';

export async function post(
  config: Config,
  pipeline: Pipeline,
  noteId: string,
  to: ChannelName,
  out: (text: string) => void,
): Promise<void> {
  const note = await pipeline.store.get(noteId);
  if (!note) throw new UsageError(`No stored note with id ${noteId}. List them with: movers notes`);
  const channel = enabledChannels(config).find((c) => c.name === to);
  if (!channel) throw new UsageError(`Channel ${to} is not set up: fill its variables in .env.`);
  const result = await channel.send(note);
  if (!result.ok) throw new Error(`Posting to ${to} failed: ${result.error}`);
  out(`Posted note ${note.id} to ${to}.`);
}
