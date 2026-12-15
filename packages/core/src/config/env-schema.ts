import { z } from 'zod';
import { LOOPBACK_HOSTS } from './loopback.ts';

/** A true/false variable: `true`, `false`, `1` or `0`, in any case. */
export const flag = z
  .string()
  .transform((v) => v.toLowerCase())
  .pipe(z.enum(['true', 'false', '1', '0']))
  .transform((v) => v === 'true' || v === '1');

/** A comma-separated variable as a list: entries trimmed, blank ones dropped. */
export const csvList = (fallback: string) =>
  z
    .string()
    .default(fallback)
    .transform((value) =>
      value
        .split(',')
        .map((entry) => entry.trim())
        .filter(Boolean),
    );

const PLAIN_PROTOCOL = { https: /^https?$/, wss: /^wss?$/ } as const;

/**
 * A secret travels in this URL: the secure scheme only, and the plain one only to the local machine (tests).
 * The scheme check runs after the URL check, so a value that is not a URL is left to the first one.
 */
export const secureUrl = (scheme: keyof typeof PLAIN_PROTOCOL) =>
  z.url({ protocol: PLAIN_PROTOCOL[scheme] }).refine((value) => {
    if (!URL.canParse(value)) return true;
    const url = new URL(value);
    return url.protocol === `${scheme}:` || LOOPBACK_HOSTS.has(url.hostname);
  }, `must use ${scheme}`);
