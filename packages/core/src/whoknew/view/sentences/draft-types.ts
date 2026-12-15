import type { SubjectMatch } from '../../../arrival/subject/subject-match.ts';
import type { NoteDraft } from '../../../data-model.ts';
import type { Receiver } from '../../../sources/solana/index.ts';
import type { SeriesFlow } from '../../../trades-before-news/index.ts';
import type { After } from '../../analysis/after.ts';
import type { PoolTrades } from '../../analysis/stored-trades.ts';
import type { PoolSummary, WhoKnewNote } from '../../note-schema.ts';
import type { ChartSeries } from '../flow-chart.ts';

export type Key = (name: string) => string;

/** Who received the token in each listed buyer's largest purchase; undefined where the transaction did not settle it. */
export type Receivers = readonly (Receiver | undefined)[];

/** One pool of the note: its key prefix, the series that describes it, and who received the token for each listed buyer. */
export interface Chosen {
  pool: string;
  flow: SeriesFlow;
  receivers: Receivers;
  after: Pick<After, 'candles' | 'complete' | 'read'>;
  chart: ChartSeries;
  trades: Omit<PoolTrades, 'pool'>;
}

export interface DraftParts {
  pools: readonly Chosen[];
  /** What made the news about the coin; absent when the subject rule was off. */
  match?: SubjectMatch | undefined;
  /** The headline is Angler's English title of a post in another language. */
  titleTranslated?: boolean | undefined;
}

export type AfterPart = NonNullable<NonNullable<WhoKnewNote['priceAfter']>['pools']>[number];

export interface BuiltDraft {
  draft: NoteDraft;
  summary: PoolSummary[];
  why?: WhoKnewNote['why'];
  /** Where the price after of each pool stands in the note, so a later read replaces only that. */
  afterParts: AfterPart[];
  /** Indexes of the sentences a short post keeps. */
  brief: number[];
}
