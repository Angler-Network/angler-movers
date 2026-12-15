import type { Evidence } from '../../data-model.ts';
import { citedSources } from './cited.ts';

/** News text comes from third parties: a control character in a title must not reach a terminal. */
export const clean = (text: string) => text.replace(/\p{Cc}/gu, ' ');

/** Sources in the order they are first cited; a figure line ends with `[n]` for each page it rests on. */
export function sourceBook(byId: ReadonlyMap<string, Evidence>) {
  const urls: { url: string; name: string }[] = [];
  return {
    cite(ids: readonly (string | undefined)[]): string {
      const marks = citedSources(
        ids.filter((id) => id !== undefined),
        byId,
      ).map(({ url, name }) => {
        let at = urls.findIndex((known) => known.url === url);
        if (at < 0) at = urls.push({ url, name }) - 1;
        return `[${at + 1}]`;
      });
      return marks.length > 0 ? ` ${marks.join('')}` : '';
    },
    /** One page under a name that says what it is: a wallet, its signer, a transaction, a pool. */
    citeAs(id: string | undefined, name: string): string {
      const source = id === undefined ? undefined : byId.get(id)?.source;
      return source ? this.citeUrl(source.url, name) : '';
    },
    /** A page that has no evidence item: a link a report holds as a URL. The name given last stands. */
    citeUrl(url: string, name: string): string {
      const at = urls.findIndex((known) => known.url === url);
      if (at < 0) return ` [${urls.push({ url, name })}]`;
      const known = urls[at];
      if (known) known.name = name;
      return ` [${at + 1}]`;
    },
    list: () => urls.map(({ url, name }, at) => `  [${at + 1}] ${name}: ${url}`),
  };
}

export function table(head: readonly string[], rows: readonly (readonly string[])[]): string[] {
  const widths = head.map((title, at) =>
    Math.max(title.length, ...rows.map((row) => row[at]?.length ?? 0)),
  );
  const line = (cells: readonly string[]) =>
    `  ${cells.map((cell, at) => cell.padEnd(widths[at] ?? 0)).join('  ')}`.trimEnd();
  return [line(head), ...rows.map(line)];
}
