import { Centrifuge } from 'centrifuge';
import {
  type ArrivedNews,
  enrichedChannels,
  fromEnrichedMessage,
  type Ticket,
} from '../sources/angler/index.ts';
import type { NewsLog } from './event.ts';
import { hideNodeLocalStorage } from './local-storage.ts';

export interface RealtimeOptions {
  url: string;
  reconnectMinMs: number;
  reconnectMaxMs: number;
  /** Called once per connect and reconnect: a ticket opens one connection only. */
  mintTicket: () => Promise<Ticket>;
  onNews: (news: ArrivedNews) => void;
  log: NewsLog;
}

/**
 * Listens to the enriched channel of Angler news. The client reconnects with its own exponential
 * backoff between the two delays; the poll covers what a gap misses. Returns the function that stops it.
 */
export function listenRealtime(options: RealtimeOptions): () => void {
  const { url, mintTicket, onNews, log } = options;
  let grants: string[] = [];
  let subscribed = false;
  let stopping = false;

  hideNodeLocalStorage();
  const client = new Centrifuge(url, {
    minReconnectDelay: options.reconnectMinMs,
    maxReconnectDelay: options.reconnectMaxMs,
    getData: async () => {
      const ticket = await mintTicket();
      grants = ticket.grants;
      return { ticket: ticket.value };
    },
  });

  client.on('connected', () => {
    log.info('whoknew: realtime connected');
    if (subscribed) return;
    subscribed = true;
    const channels = enrichedChannels(grants);
    if (channels.length === 0)
      log.warn('whoknew: the ticket grants no enriched channel: poll only');
    for (const channel of channels) subscribe(client, channel, onNews, log);
  });
  client.on('disconnected', (ctx) =>
    log.warn(
      stopping ? 'whoknew: realtime stopped' : `whoknew: realtime disconnected (${ctx.reason})`,
    ),
  );
  client.on('error', (ctx) => log.warn(`whoknew: realtime error: ${ctx.error.message}`));
  client.connect();
  return () => {
    stopping = true;
    client.disconnect();
  };
}

function subscribe(
  client: Centrifuge,
  channel: string,
  onNews: (news: ArrivedNews) => void,
  log: NewsLog,
): void {
  const subscription = client.newSubscription(channel);
  subscription.on('subscribed', () => log.info(`whoknew: subscribed to ${channel}`));
  subscription.on('error', (ctx) =>
    log.warn(`whoknew: ${channel} subscription: ${ctx.error.message}`),
  );
  subscription.on('publication', (ctx) => {
    const news = fromEnrichedMessage(ctx.data);
    if (news) onNews(news);
    else log.info(`whoknew: ${channel} message dropped: unexpected shape or no link`);
  });
  subscription.subscribe();
}
