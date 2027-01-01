import { recall } from './memory.ts';
import { changedRules } from './rules.ts';
import { deadCode, lint, tests, timed, types } from './tools.ts';

/** So much of one complaint is shown there. */
const MOST_AT_GITHUB = 4000;

/** What every commit has to pass, over the whole repository: pnpm check */
const strange = process.env.CI === undefined ? changedRules(recall()) : [];
const all = await Promise.all([
  timed('rules are the ones the owner approved', async () => await Promise.resolve(strange)),
  timed('types', types),
  timed('lint', lint),
  timed('nothing unused', deadCode),
  timed('tests', tests),
]);
const complaints = all.flat();
if (complaints.length > 0) {
  process.stderr.write(`\n${complaints.join('\n')}\n`);
  // At GitHub everybody can read this without an account, and the log only with one.
  if (process.env.GITHUB_ACTIONS !== undefined) for (const complaint of complaints) process.stderr.write(`::error::${complaint.slice(-MOST_AT_GITHUB).replaceAll('%', '%25').replaceAll(/\r?\n/gu, '%0A')}\n`);
  process.exit(1);
}
