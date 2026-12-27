import { defineConfig } from 'vitest/config';
import { RememberTests } from './harness/remember-tests.ts';

export default defineConfig({
  test: {
    include: ['{apps,packages,agents}/**/src/**/*.test.ts', 'harness/**/*.test.ts'],
    // The page has its own runner: apps/panel/vitest.config.ts.
    exclude: ['**/node_modules/**', '.harness/**', 'apps/panel/**'],
    // Finds a test that hangs, and promises nothing about speed: the checks run side by side and starve each other.
    testTimeout: 60_000,
    hookTimeout: 60_000,
    reporters: ['default', new RememberTests('plain')],
    coverage: { provider: 'v8', include: ['{apps,packages,agents}/**/src/**/*.ts'], exclude: ['**/*.test.ts', 'apps/panel/**'], reporter: ['json'], reportsDirectory: '.harness/coverage' },
  },
});
