/** What the arrival emits for one coin that a news item mentions and that maps to a Solana mint. */
export interface NewsEvent {
  newsId: number;
  title: string;
  url: string;
  /** The time window of the pre-news analysis ends here. */
  publishedAt: string;
  /** Absent only in demo mode: a fixture holds no ingest time. */
  ingestedAt?: string | undefined;
  mint: string;
  symbol: string;
}

/** The plug-in point: the one function that receives every event. A rejection is logged, not retried. */
export type NewsEventHandler = (event: NewsEvent) => void | Promise<void>;

export interface NewsLog {
  info(message: string): void;
  warn(message: string): void;
}
