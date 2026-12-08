import { HttpError, type Service, UnreachableError } from './http.ts';

const SERVICES: Record<Service, { name: string; key: string; reach: string }> = {
  coingecko: {
    name: 'CoinGecko',
    key: 'COINGECKO_API_KEY and COINGECKO_API_TIER',
    reach: 'the network connection',
  },
  angler: { name: 'Angler', key: 'ANGLER_API_KEY', reach: 'ANGLER_API_BASE_URL' },
  solana: { name: 'Solana RPC', key: 'SOLANA_RPC_URL', reach: 'SOLANA_RPC_URL' },
  llm: {
    name: 'The language model',
    key: 'LLM_API_KEY and LLM_MODEL',
    reach: 'LLM_BASE_URL',
  },
};

const UNAUTHORIZED = 401;
const FORBIDDEN = 403;
const BAD_REQUEST = 400;
const TOO_MANY_REQUESTS = 429;
const SERVER_ERROR = 500;

function statusLine({ service, status }: HttpError): string {
  const { name, key } = SERVICES[service];
  if (status === UNAUTHORIZED || status === FORBIDDEN) {
    return `${name} rejected the key (HTTP ${status}). Check ${key}.`;
  }
  // CoinGecko answers 400 for a Pro key on the demo host, and the reverse.
  if (service === 'coingecko' && status === BAD_REQUEST) {
    return `CoinGecko refused the request (HTTP ${status}). Check that COINGECKO_API_TIER matches the key.`;
  }
  if (status === TOO_MANY_REQUESTS)
    return `${name} limited the calls (HTTP ${status}). Run again later.`;
  if (status >= SERVER_ERROR) return `${name} is not answering (HTTP ${status}). Run again later.`;
  return `${name} answered HTTP ${status}.`;
}

/**
 * The one line a user reads when a service call fails: the service, what went wrong and which
 * setting to check. Never a route, a query or a key. Undefined for an error that is not a service call.
 */
export function failureLine(error: unknown): string | undefined {
  if (error instanceof HttpError) return statusLine(error);
  if (error instanceof UnreachableError) {
    const { name, reach } = SERVICES[error.service];
    return `${name} could not be reached. Check ${reach}.`;
  }
  return undefined;
}
