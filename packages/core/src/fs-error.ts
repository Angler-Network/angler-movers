/** True for the error of a path that does not exist, so a caller can tell "no file yet" from a real failure. */
export function isMissingFile(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT';
}
