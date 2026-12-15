/**
 * Class names of a table that stacks on a phone: each row becomes a block and each cell a
 * label and value pair, the label read from the cell's `data-label`. From the `sm` width it is a
 * table again. The header row stays for screen readers.
 */
export const stacked = {
  table: 'block w-full text-left text-body sm:table',
  head: 'sr-only text-label text-app-muted sm:not-sr-only',
  body: 'block divide-y divide-app-hairline sm:table-row-group',
  row: 'block py-2 sm:table-row sm:py-0',
  cell: 'block py-0.5 before:block before:text-label before:text-app-muted before:content-[attr(data-label)] sm:table-cell sm:py-1.5 sm:pr-3 sm:before:hidden',
} as const;
