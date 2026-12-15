/**
 * Builds the reports that read every stored note once the server starts, so the first visitor
 * after a deploy gets the home, Wallets and Active pages from the kept copy, not a build of many seconds.
 * The pages and this hook share the copy through `globalThis` (src/lib/cache/kept.ts). A failed build is
 * logged; the page then builds the report on its first visit, as before.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const [{ loadConfig }, { earlyActiveReport, repeatBuyersView }, { homeData }] = await Promise.all(
    [
      import('./src/core.ts'),
      import('./src/who-knew/who-knew.ts'),
      import('./src/home/home-data.ts'),
    ],
  );
  const config = loadConfig();
  if (config.demoMode) return;
  // One after the other: each reads every stored note, and two at once double the peak of memory.
  void (async () => {
    await homeData(config);
    await repeatBuyersView(config);
    await earlyActiveReport(config);
  })().catch((error: unknown) =>
    console.warn(`The reports were not built at start: ${String(error)}`),
  );
}
