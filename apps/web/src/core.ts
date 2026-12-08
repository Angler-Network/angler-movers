/**
 * Core is TypeScript source that Node runs as is, and it finds its recorded fixtures through
 * `import.meta`. The bundler would rewrite that, so the web app loads core at run time, outside
 * the bundle. Types are imported with `import type` from the package, which the build erases.
 */
const core: typeof import('@angler-movers/core') = await import(
  /* turbopackIgnore: true */ '@angler-movers/core'
);

export const {
  ATTRIBUTION_TEXT,
  PROVIDER_NAMES,
  UngroundedNoteError,
  checkGrounding,
  describeIssues,
  formatValue,
  llmFixturesDir,
  loadConfig,
  loadNoteFixtures,
  noteFixtureSchema,
  noteSchema,
  placeholderPattern,
} = core;
