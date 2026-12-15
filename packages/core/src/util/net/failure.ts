import { MS_PER_SEC } from '../time.ts';
import { HttpError, NotJsonError, type Service, UnreachableError } from './http.ts';

const LATER = 'Run again later.';

const SERVICES: Record<
  Service,
  { name: string; key: string; reach: string; slow: string; notFound?: string }
> = {
  coingecko: {
    name: 'CoinGecko',
    key: 'COINGECKO_API_KEY and COINGECKO_API_TIER',
    reach: 'the network connection',
    slow: LATER,
  },
  angler: { name: 'Angler', key: 'ANGLER_API_KEY', reach: 'ANGLER_API_BASE_URL', slow: LATER },
  solana: {
    name: 'Solana RPC',
    key: 'SOLANA_RPC_URL',
    reach: 'SOLANA_RPC_URL',
    slow: 'Set a keyed SOLANA_RPC_URL: the public node is slow for a wallet with many token accounts.',
  },
  llm: {
    name: 'The language model',
    key: 'LLM_API_KEY, LLM_MODEL and LLM_BASE_URL (most servers need the path /v1)',
    reach: 'LLM_BASE_URL',
    slow: LATER,
    notFound: 'Check LLM_BASE_URL (most servers need the path /v1) and LLM_MODEL.',
  },
};

const UNAUTHORIZED = 401;
const FORBIDDEN = 403;
const BAD_REQUEST = 400;
const NOT_FOUND = 404;
export const TOO_MANY_REQUESTS = 429;
export const SERVER_ERROR = 500;

/** A 401 or 403: a retry with the same key cannot succeed. */
export function isKeyRejected(error: unknown): error is HttpError {
  return (
    error instanceof HttpError && (error.status === UNAUTHORIZED || error.status === FORBIDDEN)
  );
}

function statusLine(error: HttpError, fix: boolean): string {
  const { service, status, detail } = error;
  const { name, key, notFound } = SERVICES[service];
  const check = (setting: string) => (fix ? ` ${setting}` : '');
  if (isKeyRejected(error)) {
    return `${name} rejected the key (HTTP ${status}).${check(`Check ${key}.`)}`;
  }
  // CoinGecko answers 400 for a Pro key on the demo host, and the reverse.
  if (service === 'coingecko' && status === BAD_REQUEST) {
    return `CoinGecko refused the request (HTTP ${status}).${check('Check that COINGECKO_API_TIER matches the key.')}`;
  }
  if (status === NOT_FOUND && notFound) {
    return `${name} answered HTTP ${status}: the model or the route does not exist.${check(notFound)}`;
  }
  const why = fix && detail ? `: ${detail}` : '';
  if (status === TOO_MANY_REQUESTS) {
    return `${name} limited the calls (HTTP ${status})${why}. Run again later.`;
  }
  if (status >= SERVER_ERROR) {
    return `${name} is not answering (HTTP ${status})${why}.${why ? '' : ` ${LATER}`}`;
  }
  return `${name} answered HTTP ${status}${why}.`;
}

/** " (ECONNRESET: socket hang up, after 61.2 s)": what the network said and how long the call ran. */
function causeText({ detail, elapsedMs }: UnreachableError): string {
  const after =
    elapsedMs === undefined ? undefined : `after ${(elapsedMs / MS_PER_SEC).toFixed(1)} s`;
  const parts = [detail, after].filter(Boolean);
  return parts.length > 0 ? ` (${parts.join(', ')})` : '';
}

/**
 * The one line a user reads when a service call fails: the service, what went wrong and which
 * setting to check. Never a route, a query or a key. `fix: false` leaves the setting out, for a
 * public page that must not name the server's configuration. Undefined for an error that is not a
 * service call.
 */
export function failureLine(
  error: unknown,
  { fix = true }: { fix?: boolean } = {},
): string | undefined {
  if (error instanceof HttpError) return statusLine(error, fix);
  if (error instanceof NotJsonError) {
    return `${SERVICES[error.service].name} answered with a page that is not data (maintenance?).${fix ? ` ${LATER}` : ''}`;
  }
  if (error instanceof UnreachableError) {
    const { name, reach, slow } = SERVICES[error.service];
    const cause = causeText(error);
    if (error.timedOut) return `${name} did not answer in time${cause}.${fix ? ` ${slow}` : ''}`;
    return `${name} could not be reached${cause}.${fix ? ` Check ${reach}.` : ''}`;
  }
  return undefined;
}
