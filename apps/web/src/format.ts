const LOCALE = 'en-US';

const moment = new Intl.DateTimeFormat(LOCALE, {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'UTC',
});

/** A fixed zone, so a page reads the same on the server and for every viewer. */
export function formatMoment(iso: string): string {
  return `${moment.format(new Date(iso))} UTC`;
}

export function hostOf(url: string): string {
  return new URL(url).hostname.replace(/^www\./, '');
}
