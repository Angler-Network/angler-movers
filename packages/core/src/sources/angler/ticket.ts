import { z } from 'zod';
import { fetchJson } from '../../util/net/http.ts';
import { bearer, type LiveOptions, routeUrl } from './live.ts';

const TICKET_ENDPOINT = '/v1/ws/ticket';

/** The channel of enriched items: the only one that carries the coin tags. */
const ENRICHED_CHANNEL = 'news.enriched';

/** `news.enriched` is `news.enriched.p.<id>` for a user with a plan. */
const ENRICHED_PLAN_PREFIX = `${ENRICHED_CHANNEL}.p.`;

const ticketSchema = z.object({
  ticket: z.string().min(1),
  expires_in: z.number().int(),
  channels: z.array(z.string()),
});

export type Ticket = {
  value: string;
  expiresInSec: number;
  /** Grants, as the ticket lists them. Not always subscribable names. */
  grants: string[];
};

export type ConnectOptions = Pick<LiveOptions, 'baseUrl' | 'apiKey' | 'timeoutMs'>;

/** One ticket opens one connection: call this once per connect and reconnect. */
export async function mintTicket({ baseUrl, apiKey, timeoutMs }: ConnectOptions): Promise<Ticket> {
  const url = routeUrl(baseUrl, TICKET_ENDPOINT).toString();
  const body = await fetchJson(url, ticketSchema, TICKET_ENDPOINT, 'angler', timeoutMs, {
    method: 'POST',
    headers: { ...bearer(apiKey), 'content-type': 'application/json' },
    body: '{}',
  });
  return { value: body.ticket, expiresInSec: body.expires_in, grants: body.channels };
}

/** The concrete enriched channels that a ticket grants. */
export function enrichedChannels(grants: readonly string[]): string[] {
  return grants.filter(
    (name) => name === ENRICHED_CHANNEL || name.startsWith(ENRICHED_PLAN_PREFIX),
  );
}
