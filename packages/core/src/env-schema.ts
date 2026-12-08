import { z } from 'zod';
import { LOOPBACK_HOSTS } from './loopback.ts';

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

/** A secret travels in this URL: the secure scheme only, and the plain one only to the local machine (tests). */
export const secureUrl = (scheme: keyof typeof PLAIN_PROTOCOL) =>
  z.url({ protocol: PLAIN_PROTOCOL[scheme] }).refine((value) => {
    const url = new URL(value);
    return url.protocol === `${scheme}:` || LOOPBACK_HOSTS.has(url.hostname);
  }, `must use ${scheme}`);
