import type { Config } from '@angler-movers/core';
import type { Channel } from './channel.ts';
import { discordChannel } from './discord.ts';
import { telegramChannel } from './telegram.ts';

export type { Channel, ChannelName, SendResult } from './channel.ts';

/** The channels whose settings are present. `movers watch` and `movers post` read this list. */
export function enabledChannels(config: Config): Channel[] {
  return [telegramChannel(config), discordChannel(config)].filter(
    (channel): channel is Channel => channel !== undefined,
  );
}
