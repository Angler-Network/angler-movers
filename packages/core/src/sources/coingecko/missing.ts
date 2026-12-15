import { FixtureMissingError } from '../../util/files/fixtures.ts';
import { HttpError } from '../../util/net/http.ts';

const NOT_FOUND = 404;

/** A page CoinGecko does not have (404 live, no recorded file in demo mode): skip it quietly. Any other error is real. */
export function isMissing(error: unknown): boolean {
  return (
    error instanceof FixtureMissingError ||
    (error instanceof HttpError && error.status === NOT_FOUND)
  );
}
