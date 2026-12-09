const MAX_DETAIL_CHARS = 160;
const URL_PATTERN = /https?:\/\//i;
const SENTENCE_END = /[.!?](?:\s|$)|\n/;

function bodyMessage(body: unknown): string | undefined {
  if (typeof body !== 'object' || body === null) return undefined;
  const { message, error } = body as { message?: unknown; error?: unknown };
  if (typeof message === 'string' && message.trim()) return message;
  return bodyMessage(error);
}

/**
 * The first sentence of the message in a provider's error body, for the line a user reads. Read
 * from the parsed body, not from the SDK message, which also carries paths and request ids.
 * Undefined when the answer had no message or when it names the key or a URL.
 */
export function providerDetail(
  error: unknown,
  secrets: readonly (string | undefined)[],
): string | undefined {
  const message = bodyMessage((error as { error?: unknown } | null)?.error)?.trim();
  if (!message) return undefined;
  const end = message.search(SENTENCE_END);
  const sentence = (end < 0 ? message : message.slice(0, end)).trim();
  if (!sentence || URL_PATTERN.test(sentence)) return undefined;
  if (secrets.some((secret) => secret && sentence.includes(secret))) return undefined;
  return sentence.length > MAX_DETAIL_CHARS
    ? `${sentence.slice(0, MAX_DETAIL_CHARS).trim()}...`
    : sentence;
}
