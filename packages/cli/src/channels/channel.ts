import {
  type Config,
  errorName,
  type Note,
  type NoteFormat,
  type PostCard,
  renderBrief,
  renderNote,
  withoutTrailingSlash,
} from '@angler-movers/core';

/**
 * What a channel posts: a move note or a Who knew note. `page` is the web path that holds the full
 * note; a move note has the default.
 */
export type Postable = Pick<Note, 'id' | 'draft' | 'sections' | 'evidence'> & {
  page?: string | undefined;
  /** Path under the note base URL of the full note, when `<page>/<id>` is not it. */
  path?: string | undefined;
  /** The sentences a short post keeps; a Who knew note names its coverage and its limits. */
  brief?: readonly number[] | undefined;
  /** Written from recorded fixtures: the post carries a demo marker. */
  demo?: boolean | undefined;
  /** The finding laid out for a chat: when present, a channel posts it in place of the full note. */
  card?: PostCard | undefined;
};

export type ChannelName = 'telegram' | 'discord';

/** A failed post is a value, not an exception: the watch loop reads it and goes on. */
/** What a shortened post holds besides the headline: the note was over the channel limit. `sentences` is how many sentences of the note it keeps. */
export type ShortPost = { link: boolean; attribution: boolean; sentences: number };

export type SendResult = { ok: true; short?: ShortPost } | { ok: false; error: string };

export type Channel = {
  readonly name: ChannelName;
  send: (note: Postable) => Promise<SendResult>;
};

class MessageTooLongError extends Error {
  override name = 'MessageTooLongError';
}

/** Refuses a message over the limit: cutting it would cut a figure or its link. */
function assertFits(text: string, limit: number, channel: ChannelName): void {
  if (text.length > limit) {
    throw new MessageTooLongError(
      `Note is ${text.length} characters, over the ${channel} limit of ${limit}.`,
    );
  }
}

/** The sentences of the note that a short post keeps. */
export function keptSentences(note: Postable): number {
  return (note.brief ?? []).filter((index) => note.draft.sentences[index]).length;
}

/** What the shortened text holds, read from the text and not from the settings that built it. */
function shortPost(text: string, coingeckoUrl: string, note: Postable): ShortPost {
  const noteUrl = note.path ?? `${note.page ?? 'notes'}/${note.id}`;
  return {
    link: text.includes(noteUrl),
    attribution: text.includes(coingeckoUrl),
    sentences: keptSentences(note),
  };
}

/** Where the full note stands on the web, when the note base URL is set. */
export function noteUrlOf(config: Config, note: Postable): string | undefined {
  return config.noteBaseUrl
    ? `${withoutTrailingSlash(config.noteBaseUrl)}/${note.path ?? `${note.page ?? 'notes'}/${note.id}`}`
    : undefined;
}

/** One way to write a note, from the fullest to the shortest. `short` marks a render that leaves sentences out. */
export type Render = { text: () => string; short: boolean };

/**
 * The renders of a note, fullest first. The full note has a link on every figure. The second keeps
 * one link per source page of a sentence. A note that names the sentences of its finding (`brief`)
 * then tries those with a link per figure, and then with one link per source: the baseline, the
 * horizon and the pool with no data go before a link does. The last is the headline with those
 * sentences, or alone, and a link to the full note.
 */
export function renders(
  config: Config,
  note: Postable,
  format: NoteFormat,
  options: { headline?: boolean } = {},
): Render[] {
  const base = {
    coingeckoUrl: config.attribution.coingeckoUrl,
    ...(note.demo && { demo: true }),
    ...options,
  };
  const brief = (compact: boolean) => () =>
    renderBrief(note, format, {
      ...base,
      ...(note.brief && { keep: note.brief }),
      noteUrl: noteUrlOf(config, note),
      compact,
    });
  return [
    { text: () => renderNote(note, format, base), short: false },
    { text: () => renderNote(note, format, { ...base, compact: true }), short: false },
    ...(keptSentences(note) > 0 ? [{ text: brief(false), short: true }] : []),
    { text: brief(true), short: true },
  ];
}

/**
 * The longest render that fits `limit`, as `measure` counts it. A note that fits in none of the
 * renders is refused.
 */
export function fitting(
  config: Config,
  note: Postable,
  format: NoteFormat,
  channel: ChannelName,
  limit: number,
  measure: (render: string) => string = (render) => render,
): { text: string; short?: ShortPost } {
  const { coingeckoUrl } = config.attribution;
  let last = '';
  for (const render of renders(config, note, format)) {
    last = render.text();
    if (measure(last).length <= limit) {
      return render.short
        ? { text: last, short: shortPost(last, coingeckoUrl, note) }
        : { text: last };
    }
  }
  assertFits(measure(last), limit, channel);
  return { text: last, short: shortPost(last, coingeckoUrl, note) };
}

const REDACTED = '[redacted]';

/** Removes every secret from a text before it reaches a log or a result. */
export function redact(text: string, secrets: readonly string[]): string {
  return secrets.reduce((out, secret) => (secret ? out.replaceAll(secret, REDACTED) : out), text);
}

/** The body of an answer as JSON; undefined when it is not JSON. */
export function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

export type PostOptions = {
  timeoutMs: number;
  secrets: readonly string[];
  /** Reads the reason out of an error body; undefined when the body has none. */
  reason: (body: unknown) => string | undefined;
  /** Whether a 2xx body confirms the post. Default: any 2xx does. */
  confirmed?: (body: unknown) => boolean;
  /** Set for a post that was shortened, so the result says what it holds. */
  short?: ShortPost;
};

/** What a failed request says: the name of the cause (a connection error) or of the error itself. */
export function requestFailed(error: unknown, secrets: readonly string[]): string {
  const code = error instanceof Error && error.cause instanceof Error ? error.cause.name : '';
  return redact(`request failed (${code || errorName(error)})`, secrets);
}

/** Posts JSON. The URL holds a secret, so no message built here may carry it. */
export async function postJson(
  url: string,
  body: unknown,
  { timeoutMs, secrets, reason, confirmed = () => true, short }: PostOptions,
): Promise<SendResult> {
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    // Reading the body to the end frees the socket for the next post of a long run.
    const parsed = parseJson(await response.text());
    if (response.ok && confirmed(parsed)) return short ? { ok: true, short } : { ok: true };
    const detail = reason(parsed);
    const suffix = detail ? `: ${detail}` : '';
    return { ok: false, error: redact(`HTTP ${response.status}${suffix}`, secrets) };
  } catch (error) {
    return { ok: false, error: requestFailed(error, secrets) };
  }
}

/** Turns any failure while rendering into a result, so a bad note never reaches the wire. */
export function failure(error: unknown, secrets: readonly string[]): SendResult {
  const message = error instanceof Error ? error.message : 'unknown error';
  return { ok: false, error: redact(message, secrets) };
}
