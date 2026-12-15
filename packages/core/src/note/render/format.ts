import type { Evidence } from '../../model.ts';
import { HOURS_PER_DAY, MIN_PER_HOUR } from '../../util/time.ts';

const LOCALE = 'en-US';
/** An amount in USD is compact from a thousand: "$72.70K". */
const COMPACT_FROM = 1000;
/** A count is written whole, with separators, below a million ("14,599") and compact from it ("1.52M"). */
const COUNT_COMPACT_FROM = 1_000_000;
/** Every percent and every compact figure keeps this many decimals, trailing zeros too, so a column lines up. */
const FIXED_DECIMALS = 2;
/** A ratio keeps one decimal, trailing zero too: "3.0x". */
const RATIO_DECIMALS = 1;
/** A price keeps this many significant digits, trailing zeros too, so two prices show a small change. */
const PRICE_DIGITS = 4;
const DECIMALS_FROM_TEN = 2;
const DECIMALS_UNDER_TEN = 3;
/** An address shows its first and last characters; the link behind it holds the whole. */
const ADDRESS_EDGE = 4;
export const ELLIPSIS = '…';
/** The minus sign (U+2212), not the hyphen: a negative figure reads as one in every font. */
export const MINUS = '\u2212';

const fixedDigits = (digits: number) => ({
  minimumFractionDigits: digits,
  maximumFractionDigits: digits,
});
const compact = new Intl.NumberFormat(LOCALE, {
  notation: 'compact',
  ...fixedDigits(FIXED_DECIMALS),
});
const plain = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: FIXED_DECIMALS });
const ratio = new Intl.NumberFormat(LOCALE, fixedDigits(RATIO_DECIMALS));
const CHANGE_DECIMALS = FIXED_DECIMALS;
const twoDecimals = new Intl.NumberFormat(LOCALE, fixedDigits(FIXED_DECIMALS));
/** A flat change keeps its significant digits: "+0.001%" is a figure, "0%" would hide it. */
const flatChange = new Intl.NumberFormat(LOCALE, {
  maximumSignificantDigits: 2,
  signDisplay: 'exceptZero',
});
const usdLarge = new Intl.NumberFormat(LOCALE, {
  style: 'currency',
  currency: 'USD',
  notation: 'compact',
  ...fixedDigits(FIXED_DECIMALS),
});
const usdNormal = new Intl.NumberFormat(LOCALE, { style: 'currency', currency: 'USD' });
const usdSmall = new Intl.NumberFormat(LOCALE, {
  style: 'currency',
  currency: 'USD',
  maximumSignificantDigits: PRICE_DIGITS,
});
const priceSmall = new Intl.NumberFormat(LOCALE, {
  style: 'currency',
  currency: 'USD',
  minimumSignificantDigits: PRICE_DIGITS,
  maximumSignificantDigits: PRICE_DIGITS,
});
const priceDecimals = (decimals: number) =>
  new Intl.NumberFormat(LOCALE, {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
const priceUnderTen = priceDecimals(DECIMALS_UNDER_TEN);
const priceFromTen = priceDecimals(DECIMALS_FROM_TEN);
const UNDER_TEN = 10;

/** A formatted figure with the true minus sign in place of the hyphen the number formatter writes. */
const withMinus = (text: string): string => text.replace(/^-/, MINUS);

/**
 * A change in percent, rounded before it is signed, with separators and two decimals: `+6.50%`,
 * `\u22126.57%`, `+1,468,787.66%`, and `0.00%` with no sign when it rounds to zero.
 */
export function signedPct(pct: number): string {
  const decimals = fallDecimals(pct);
  if (decimals > CHANGE_DECIMALS) {
    return `${MINUS}${new Intl.NumberFormat(LOCALE, fixedDigits(decimals)).format(Math.abs(Number(pct.toFixed(decimals))))}%`;
  }
  const rounded = Number(pct.toFixed(CHANGE_DECIMALS));
  const size = twoDecimals.format(Math.abs(rounded));
  if (rounded === 0) return `${size}%`;
  return `${rounded > 0 ? '+' : MINUS}${size}%`;
}

const TOTAL_FALL = -100;
const MAX_FALL_DECIMALS = 8;

/**
 * The decimals a fall needs so it does not read as a total loss: −99.996% rounds to −100.00%, which
 * says the price went to zero when it did not, so it keeps the decimals that tell it apart.
 */
export function fallDecimals(pct: number): number {
  let decimals = CHANGE_DECIMALS;
  while (
    pct > TOTAL_FALL &&
    Number(pct.toFixed(decimals)) <= TOTAL_FALL &&
    decimals < MAX_FALL_DECIMALS
  ) {
    decimals += 1;
  }
  return decimals;
}

/** An amount in USD with its direction: `+$1.20K`, `\u2212$380.40`, and `$0.00` with no sign. */
export const signedUsd = (usd: number): string =>
  `${usd < 0 ? MINUS : usd > 0 ? '+' : ''}${formatUsd(Math.abs(usd))}`;

/** A change that rounds to zero at the precision a note shows: no direction, so no up or down. */
export const isFlatChange = (pct: number): boolean => Math.abs(pct) < 0.5 * 10 ** -CHANGE_DECIMALS;

/** Which way a signed figure points, for its colour. A flat one is neither up nor down. */
export type Direction = 'up' | 'down' | 'flat';

/** The direction of a change in percent as it is shown: one that rounds to 0.00% is flat. */
export const changeDirection = (pct: number): Direction =>
  isFlatChange(pct) ? 'flat' : pct > 0 ? 'up' : 'down';

/** The direction of an amount in USD: zero is flat. */
export const usdDirection = (usd: number): Direction =>
  usd === 0 ? 'flat' : usd > 0 ? 'up' : 'down';

/** A count: whole with separators below a million, `14,599`; compact from it, `1.52M`. */
export const formatCount = (count: number): string =>
  withMinus((Math.abs(count) >= COUNT_COMPACT_FROM ? compact : plain).format(count));

export function formatUsd(value: number): string {
  const size = Math.abs(value);
  if (size >= COMPACT_FROM) return withMinus(usdLarge.format(value));
  if (size >= 1 || size === 0) return withMinus(usdNormal.format(value));
  return withMinus(usdSmall.format(value));
}

/**
 * A price is never shortened to a compact figure and always has at least four significant digits, so
 * the two ends of a range, or a price before and after a change, differ whenever the change shows at
 * that precision: "$1.193 to $1.190", not "$1.19 to $1.19".
 */
export function formatPrice(value: number): string {
  const size = Math.abs(value);
  if (size === 0) return priceFromTen.format(value);
  if (size < 1) return priceSmall.format(value);
  return (size < UNDER_TEN ? priceUnderTen : priceFromTen).format(value);
}

/** Month names written out, not taken from the runtime: its locale data differs from one host to another. */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = (n: number) => String(n).padStart(2, '0');
const clock = (at: Date) => `${pad(at.getUTCHours())}:${pad(at.getUTCMinutes())}`;
const day = (at: Date) => `${at.getUTCDate()} ${MONTHS[at.getUTCMonth()]} ${at.getUTCFullYear()}`;
const PERIOD_SEPARATOR = ' to ';

/** `8 Dec 2026, 11:29 UTC`: the date first, then the time. An ISO text that does not parse is shown as stored. */
export function formatTime(iso: string): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return iso;
  return `${day(at)}, ${clock(at)} UTC`;
}

/** `11:29 UTC`: the clock of a time, where the date is said once nearby. An ISO text that does not parse is shown as stored. */
export function formatClock(iso: string): string {
  const at = new Date(iso);
  return Number.isNaN(at.getTime()) ? iso : `${clock(at)} UTC`;
}

/** `8 Dec 2026, 11:14 to 11:29 UTC`; across two days both days are named. */
export function formatPeriod(value: string): string {
  const [from, to] = value.split(PERIOD_SEPARATOR).map((part) => new Date(part));
  if (!from || !to || Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) return value;
  if (day(from) === day(to)) {
    return `${day(to)}, ${clock(from)}${PERIOD_SEPARATOR}${clock(to)} UTC`;
  }
  return `${formatTime(from.toISOString())}${PERIOD_SEPARATOR}${formatTime(to.toISOString())}`;
}

/** An address shortened to its first and last characters. */
export function formatAddress(address: string): string {
  if (address.length <= 2 * ADDRESS_EDGE + ELLIPSIS.length) return address;
  return `${address.slice(0, ADDRESS_EDGE)}${ELLIPSIS}${address.slice(-ADDRESS_EDGE)}`;
}

/** The noun for a count: a count of one is singular. The plural is the singular and an `s` unless given. */
export const plural = (count: number, singular: string, pluralForm = `${singular}s`) =>
  count === 1 ? singular : pluralForm;

/** Up to this many hours a length of time keeps its minutes: "2 hours 22 minutes". */
const MINUTES_KEPT_UNDER_HOURS = 6;
/** From this many hours a length of time is shown in days: "60 days". */
const DAYS_FROM_HOURS = 72;

/**
 * A length of time in the plain unit that fits it, rounded to whole units: minutes, hours with the
 * minutes left over under six hours, whole hours under three days, days beyond. The same figure reads
 * the same on every read of a note, so a time since an instant never shows a fraction of a minute.
 */
export function formatDuration(minutes: number): string {
  const total = Math.round(Math.max(0, minutes));
  if (total < MIN_PER_HOUR) return `${total} ${plural(total, 'minute')}`;
  const hours = Math.floor(total / MIN_PER_HOUR);
  const left = total % MIN_PER_HOUR;
  if (hours < MINUTES_KEPT_UNDER_HOURS) {
    const base = `${hours} ${plural(hours, 'hour')}`;
    return left === 0 ? base : `${base} ${left} ${plural(left, 'minute')}`;
  }
  const rounded = Math.round(total / MIN_PER_HOUR);
  if (rounded < DAYS_FROM_HOURS) return `${rounded} ${plural(rounded, 'hour')}`;
  const days = Math.round(rounded / HOURS_PER_DAY);
  return `${formatCount(days)} ${plural(days, 'day')}`;
}

/** Display text of an evidence value. A string value is shown as stored. */
export function formatValue(evidence: Pick<Evidence, 'kind' | 'value' | 'unit'>): string {
  const { kind, value, unit } = evidence;
  if (typeof value === 'string') {
    if (unit === 'address') return formatAddress(value);
    if (unit === 'time') return formatTime(value);
    return unit === 'period' ? formatPeriod(value) : value;
  }
  switch (unit) {
    case 'usd':
      return kind === 'price' || kind === 'ohlcv' ? formatPrice(value) : formatUsd(value);
    case 'pct':
      // A share of supply has no direction, so it carries no sign.
      if (kind !== 'price_change') return `${withMinus(twoDecimals.format(value))}%`;
      return isFlatChange(value) && value !== 0
        ? `${withMinus(flatChange.format(value))}%`
        : signedPct(value);
    case 'count':
    case 'tokens':
      return formatCount(value);
    case 'minutes':
      return formatDuration(value);
    case 'times':
      return `${ratio.format(value)}x`;
    case 'text':
      return String(value);
    case 'address':
    case 'time':
    case 'period':
      return String(value);
  }
}
