import type { Config } from '../../config/config.ts';
import { coinRoutes } from './coin-routes.ts';
import { marketRoutes } from './market-routes.ts';
import { poolRoutes } from './pool-routes.ts';
import { createRouteKit } from './route-kit.ts';
import { tokenRoutes } from './token-routes.ts';
import type { Transport } from './transport.ts';
import type { CoingeckoSource } from './types.ts';

export function createCoingeckoSource(config: Config, transport: Transport): CoingeckoSource {
  const kit = createRouteKit(config, transport);
  return {
    ...marketRoutes(kit),
    ...tokenRoutes(kit),
    ...poolRoutes(kit),
    ...coinRoutes(kit),
  };
}
