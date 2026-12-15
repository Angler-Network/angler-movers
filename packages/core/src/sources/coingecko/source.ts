import type { Config } from '../../config/config.ts';
import { coinRoutes } from './routes/coin-routes.ts';
import { marketRoutes } from './routes/market-routes.ts';
import { poolRoutes } from './routes/pool-routes.ts';
import { createRouteKit } from './routes/route-kit.ts';
import { tokenRoutes } from './routes/token-routes.ts';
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
