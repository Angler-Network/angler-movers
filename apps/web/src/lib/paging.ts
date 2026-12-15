/** The `page` of a list URL: a whole number from 1; anything else is the first page. */
export function pageOf(param: string | string[] | undefined): number {
  const page = Number(Array.isArray(param) ? param[0] : param);
  return Number.isInteger(page) && page >= 1 ? page : 1;
}

/** The newest rows up to `page` pages of `size`, and how many are left for "Show more". */
export function paged<T>(
  items: readonly T[],
  page: number,
  size: number,
): { rows: T[]; remaining: number } {
  const rows = items.slice(0, page * size);
  return { rows, remaining: items.length - rows.length };
}
