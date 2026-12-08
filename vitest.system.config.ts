import { defineConfig } from 'vitest/config';

/** The built artifact, from outside. Kept out of `npm test`: it needs `npm run build -w apps/web` first. */
export default defineConfig({
  test: {
    include: ['system/**/*.test.ts'],
    setupFiles: ['./vitest.setup.ts'],
    testTimeout: 120_000,
    hookTimeout: 120_000,
  },
});
