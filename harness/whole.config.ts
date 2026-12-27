import { defineConfig } from 'vitest/config';

/** The program as a person has it: built, in its own window, with the real agents. Slow, so it runs before a show and not at a commit. */
export default defineConfig({
  test: {
    root: '.',
    include: ['tests/**/*.test.ts'],
    passWithNoTests: true,
    // Every file starts agents and a browser. More of them at once starve each other, and then a test that waits gives up.
    maxWorkers: 4,
    testTimeout: 90_000,
    hookTimeout: 90_000,
  },
});
