import type { Config } from '../../config/config.ts';
import { groundedOnly } from '../../note/index.ts';
import { isCurrent } from '../../store/format.ts';
import { newestFirst } from '../../store/json-dir.ts';
import { stillMapped } from '../analysis/still-mapped.ts';
import type { WhoKnewNote } from '../note-schema.ts';
import type { WhoKnewStore } from '../note-store.ts';
import { repeatEarlyBuyers } from './repeat.ts';
import { collectEvents } from './repeat-events.ts';
import type { RepeatReport } from './repeat-schema.ts';
import { type WalletTrackReport, walletTrackRecords } from './track-record.ts';

export interface RepeatReports {
  repeatNotes(): Promise<WhoKnewNote[]>;
  repeatBuyers(): Promise<RepeatReport>;
  walletTracks(): Promise<WalletTrackReport>;
}

/** The repeat early buyers list and the wallet track records, both read from the grounded notes of `repeatNotes`. */
export function createRepeatReports(
  config: Pick<Config, 'arrival' | 'whoKnew'>,
  store: Pick<WhoKnewStore, 'listAllFormats'>,
  list: () => Promise<WhoKnewNote[]>,
  warn: (message: string) => void,
): RepeatReports {
  async function repeatNotes(): Promise<WhoKnewNote[]> {
    const earlier = (await store.listAllFormats()).filter(
      (note) =>
        !isCurrent('whoknew', note.format) && stillMapped(note, config.arrival.subjectFields),
    );
    return newestFirst([...(await list()), ...earlier]);
  }

  return {
    repeatNotes,
    async repeatBuyers() {
      const grounded = groundedOnly(await repeatNotes(), (note) =>
        warn(`Note ${note.id} is left out of the repeat early buyers.`),
      );
      return repeatEarlyBuyers(grounded, {
        maxWindows: config.whoKnew.repeatMaxWindows,
        minBuyUsd: config.whoKnew.minBuyUsd,
      });
    },
    async walletTracks() {
      const grounded = groundedOnly(await repeatNotes(), (note) =>
        warn(`Note ${note.id} is left out of the wallet track records.`),
      );
      return walletTrackRecords(collectEvents(grounded, config.whoKnew.minBuyUsd), {
        minRateNotes: config.whoKnew.trackMinRateNotes,
        makerQuantile: config.whoKnew.trackMakerQuantile,
      });
    },
  };
}
