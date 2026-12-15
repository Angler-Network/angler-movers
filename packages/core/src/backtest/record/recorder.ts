import type { Config } from '../../config/config.ts';
import type { Budget } from './budget.ts';
import type { Client } from './client.ts';
import type { RawStore } from './raw.ts';

/** What every step of the recorder works with. */
export interface Recorder {
  config: Config;
  client: Client;
  budget: Budget;
  raw: RawStore;
  log: (line: string) => void;
}
