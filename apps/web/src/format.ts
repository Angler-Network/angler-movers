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

/**
 * The series (and, for a partial window, the range of the data) that a figure of a Who knew note
 * repeats in its label. A group of the evidence table states it once, in its heading.
 */
const SERIES_QUALIFIER = / \((?:all|large)-trades series[^)]*\)/;

export const withoutSeries = (label: string): string => label.replace(SERIES_QUALIFIER, '');
