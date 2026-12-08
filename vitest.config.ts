import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      'server-only': fileURLToPath(new URL('./apps/web/test/server-only.ts', import.meta.url)),
    },
  },
  test: {
    include: ['packages/*/src/**/*.test.ts', 'apps/*/src/**/*.test.ts'],
    // Reported in CI for information. There is no threshold: a number to reach invites tests that chase it.
    coverage: {
      provider: 'v8',
      include: ['packages/*/src/**', 'apps/*/src/**'],
      exclude: ['**/*.test.ts', '**/testing.ts', '**/testdata.ts', '**/fake-*.ts'],
      reporter: ['text-summary', 'json-summary', 'html'],
    },
  },
});
