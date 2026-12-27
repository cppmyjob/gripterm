import { defineConfig } from 'vitest/config';
import { RememberTests } from '../../harness/remember-tests.ts';

/** `ng test` builds the page and then runs its tests with this. */
export default defineConfig({
  test: {
    testTimeout: 30_000,
    reporters: ['default', new RememberTests('page')],
    // Which files count is said in angular.json: the runner sees bundles, and only the builder knows what they were made from.
    coverage: { provider: 'v8', reporter: ['json'], reportsDirectory: '../../.harness/coverage-page' },
  },
});
