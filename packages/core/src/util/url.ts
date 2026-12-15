/** A base URL without the slashes at its end, so a path can be added after it. */
export const withoutTrailingSlash = (url: string): string => url.replace(/\/+$/, '');
