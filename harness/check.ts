import { recall } from './memory.ts';
import { changedRules } from './rules.ts';
import { deadCode, lint, tests, timed, types } from './tools.ts';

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
  process.exit(1);
}
