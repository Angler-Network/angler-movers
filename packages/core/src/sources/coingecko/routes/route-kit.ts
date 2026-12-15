import type { z } from 'zod';
import type { Config } from '../../../config/config.ts';
import { endpointOf, type Request, type Transport } from '../transport.ts';
import type { Sourced } from '../types.ts';

/** Path prefix of the public pages on coingecko.com. */
const SITE_PAGE_PREFIX = '/en';

/** What every route builder of the source shares: the config, the transport and the page links. */
export interface RouteKit {
  config: Config;
  transport: Transport;
  /** API path of the configured network. */
  onchain: string;
  load<S extends z.ZodType>(request: Request<S>, pageUrl: string): Promise<Sourced<z.infer<S>>>;
  /** A page on coingecko.com; `path` starts with a slash. */
  sitePage(path: string): string;
  /** A page on GeckoTerminal for the configured network; `path` starts with a slash. */
  terminalPage(path: string): string;
  poolPage(pool: string): string;
}

export function createRouteKit(config: Config, transport: Transport): RouteKit {
  const { network, siteUrl, terminalUrl } = config.coingecko;
  const terminal = `${terminalUrl}/${network}`;
  return {
    config,
    transport,
    onchain: `/onchain/networks/${network}`,
    async load(request, pageUrl) {
      return {
        data: await transport(request),
        endpoint: endpointOf(request),
        pageUrl,
        fixture: request.fixture,
      };
    },
    sitePage: (path) => `${siteUrl}${SITE_PAGE_PREFIX}${path}`,
    terminalPage: (path) => `${terminal}${path}`,
    poolPage: (pool) => `${terminal}/pools/${pool}`,
  };
}
