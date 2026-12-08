const SYMBOL = /^[A-Za-z0-9]{1,16}$/;

/** `<SYMBOL>.json` under the Angler fixtures directory, or undefined for a symbol that is not safe in a path. */
export function newsFixtureFile(symbol: string): string | undefined {
  return SYMBOL.test(symbol) ? `${symbol.toUpperCase()}.json` : undefined;
}
