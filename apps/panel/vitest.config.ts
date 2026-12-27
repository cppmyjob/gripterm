import { defineConfig } from 'vitest/config';
import { RememberTests } from '../../harness/remember-tests.ts';

/** `ng test` builds the page and then runs its tests with this. */
export default defineConfig({
  test: {
    testTimeout: 30_000,
    reporters: ['default', new RememberTests('page')],
    coverage: { provider: 'v8', include: ['src/**/*.ts'], exclude: ['**/*.test.ts'], reporter: ['json'], reportsDirectory: '../../.harness/coverage-page' },
  },
});
