const MAX_DETAIL_CHARS = 160;
const MAX_UNWRAPS = 3;
const URL_PATTERN = /https?:\/\//i;
const SENTENCE_END = /[.!?](?:\s|$)|\n/;
// A gateway tags the upstream answer: "[route] [401]: ...".
const GATEWAY_TAGS = /^(?:\[[^\]]*\]\s*)+:?\s*/;

function bodyMessage(body: unknown): string | undefined {
  if (typeof body !== 'object' || body === null) return undefined;
  const { message, error } = body as { message?: unknown; error?: unknown };
  if (typeof message === 'string' && message.trim()) return message;
  return bodyMessage(error);
}

/**
 * The sentence text of a message. A gateway wraps the upstream error as text, so the message can be
 * a tagged JSON string; its own `message` is read instead. Undefined when the JSON has none or is
 * not valid, so that no JSON fragment is ever quoted.
 */
function readable(message: string, unwraps = 0): string | undefined {
  const text = message.trim().replace(GATEWAY_TAGS, '');
  if (!text.startsWith('{')) return text;
  if (unwraps >= MAX_UNWRAPS) return undefined;
  // A gateway can append its own note after the upstream JSON, e.g. "(reset after 1m 50s)".
  const json = text.slice(0, text.lastIndexOf('}') + 1);
  try {
    const inner = bodyMessage(JSON.parse(json));
    return inner ? readable(inner, unwraps + 1) : undefined;
  } catch {
    return undefined;
  }
}

function shortened(sentence: string): string {
  if (sentence.length <= MAX_DETAIL_CHARS) return sentence;
  const cut = sentence.slice(0, MAX_DETAIL_CHARS);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > 0 ? cut.slice(0, lastSpace) : cut).trim()}...`;
}

/**
 * The first sentence of the message in a provider's error body, for the line a user reads. Read
 * from the parsed body, not from the SDK message, which also carries paths and request ids.
 * Undefined when the answer had no readable message or when it names the key or a URL.
 */
export function providerDetail(
  error: unknown,
  secrets: readonly (string | undefined)[],
): string | undefined {
  const raw = bodyMessage((error as { error?: unknown } | null)?.error);
  const message = raw === undefined ? undefined : readable(raw);
  if (!message) return undefined;
  const end = message.search(SENTENCE_END);
  const sentence = (end < 0 ? message : message.slice(0, end)).trim();
  if (!sentence || URL_PATTERN.test(sentence)) return undefined;
  if (secrets.some((secret) => secret && sentence.includes(secret))) return undefined;
  return shortened(sentence);
}
