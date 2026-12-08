import 'server-only';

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
  amountQualifier,
  EARLY_DEMO_EMPTY,
  EARLY_EMPTY,
  EARLY_INTRO,
  EARLY_LIMITS,
  PROVIDER_NAMES,
  REPEAT_EMPTY,
  REPEAT_INTRO,
  REPEAT_LIMITS,
  REPEAT_TOTAL,
  WHOKNEW_EMPTY,
  citedSources,
  countOlder,
  createEarlyActive,
  createGrader,
  createWalletPreview,
  createWhoKnew,
  createNoteStore,
  demoWallets,
  describeIssues,
  errorName,
  failureLine,
  evidenceById,
  FixtureError,
  gradeProgress,
  fixturesRoot,
  groundedOnly,
  formatAddress,
  formatPeriod,
  formatUsd,
  formatValue,
  InvalidWalletError,
  llmFixturesDir,
  loadConfig,
  loadNoteFixtures,
  newestFirst,
  noteFixtureSchema,
  NOTE_FORMAT,
  noteSchema,
  nothingToFollowLine,
  olderLine,
  plural,
  priceAfterUpdated,
  readManifest,
  showsCoingecko,
  STALL_RULE_CHANGE,
  silentSection,
  soldText,
  newsItems,
  windowText,
  windowsNote,
  splitPlaceholders,
  summarizeGrades,
  thresholdsOf,
  toPlainText,
} = core;
