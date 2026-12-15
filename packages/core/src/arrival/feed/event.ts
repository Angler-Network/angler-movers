import type { SubjectMatch } from '../subject/subject-match.ts';

/** What the arrival emits for one coin that a news item mentions and that maps to a Solana mint. */
export interface NewsEvent {
  newsId: number;
  title: string;
  /** `title` is Angler's English translation of the post's own title. */
  titleTranslated?: boolean | undefined;
  /** The post's own title, kept when `title` is Angler's English translation of it. */
  originalTitle?: string | undefined;
  /** The English name of the post's language, when Angler gives it and the title is a translation. */
  language?: string | undefined;
  /** The language code of the post (`zh`), when Angler gives it. */
  lang?: string | undefined;
  /** Angler's English summary of the post, when it gives one. */
  summary?: string | undefined;
  url: string;
  /** The time window of the pre-news analysis ends here. */
  publishedAt: string;
  /** Absent only in demo mode: a fixture holds no ingest time. */
  ingestedAt?: string | undefined;
  mint: string;
  symbol: string;
  /** The coin Angler names for the tag. Absent in fixtures recorded before entities were kept. */
  coinName?: string | undefined;
  /** Why the news is about the coin. Absent when the subject rule is off. */
  match?: SubjectMatch | undefined;
}

/** The plug-in point: the one function that receives every event. A rejection is logged, not retried. */
export type NewsEventHandler = (event: NewsEvent) => void | Promise<void>;

export interface NewsLog {
  info(message: string): void;
  warn(message: string): void;
  /** One line per decision or per internal event: a pass can make a thousand. Printed only when asked for. */
  debug(message: string): void;
}
