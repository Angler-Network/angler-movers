const DISPLAY_LOCALE = 'en-US';
/** A fixed zone, so a page reads the same on the server and for every viewer. */
const DISPLAY_TIME_ZONE = 'UTC';

const moment = new Intl.DateTimeFormat(DISPLAY_LOCALE, {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: DISPLAY_TIME_ZONE,
});

export function formatMoment(iso: string): string {
  return `${moment.format(new Date(iso))} ${DISPLAY_TIME_ZONE}`;
}

export function hostOf(url: string): string {
  return new URL(url).hostname.replace(/^www\./, '');
}
