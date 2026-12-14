import type { Config } from '@angler-movers/core';
import { deliverAlerts } from './alerts.ts';
import { withCard } from './card.ts';
import type { Channel, Postable } from './channel.ts';
import { discordChannel } from './discord.ts';
import { telegramChannel } from './telegram.ts';

export type { Channel, ChannelName, Postable } from './channel.ts';

/** The channels whose settings are present. `movers watch` and `movers post` read this list. */
export function enabledChannels(config: Config): Channel[] {
  return [telegramChannel(config), discordChannel(config)].filter(
    (channel): channel is Channel => channel !== undefined,
  );
}

/** The one place a finished note leaves the process: every enabled channel gets it. */
export async function deliver(
  config: Config,
  note: Postable,
  warn: (text: string) => void,
): Promise<void> {
  for (const channel of enabledChannels(config)) {
    const result = await channel.send(withCard(config, note));
    if (!result.ok) warn(`${channel.name} failed: ${result.error}`);
  }
  await deliverAlerts(config, note, warn);
}
