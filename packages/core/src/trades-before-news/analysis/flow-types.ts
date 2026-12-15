import type { EvidenceDraft } from '../../evidence/collect/draft.ts';
import type { AnalysisOptions, FlowAnalysis } from './analyze.ts';

export interface ExplorerPaths {
  url: string;
  accountPath: string;
  txPath: string;
}

export interface FlowEvidenceContext {
  /** Public page of the pool, where a reader can check its trades. */
  poolPageUrl: string;
  explorer: ExplorerPaths;
  analysis: AnalysisOptions;
  /** The period before the window must have had at least this many USD traded for the window to be compared with it. */
  againstMinUsd: number;
  /** When the trades were read, ISO: the fetch time of every figure. */
  fetchedAt: string;
}

/** One item and the role it plays, so a reader of the items never matches on a label. */
export interface KeyedDraft {
  key: string;
  draft: EvidenceDraft;
}

/** The flow of one pool: the analysis and its items. */
export interface SeriesFlow {
  analysis: FlowAnalysis;
  /** What the labels of the window's figures say about their coverage. */
  windowScope: string;
  items: KeyedDraft[];
}

export const keyed = (key: string, drafts: EvidenceDraft[]): KeyedDraft[] =>
  drafts.map((draft) => ({ key, draft }));
