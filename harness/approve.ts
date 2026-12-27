import { hashOf, recall, remember } from './memory.ts';
import { changedRules, ruleFiles } from './rules.ts';

/** The owner's yes to the rules as they stand now. Run by the owner: ! node harness/approve.ts */
const changed = changedRules(recall());
remember({ approved: Object.fromEntries(ruleFiles().map((file) => [file, hashOf(file) ?? ''])) });
process.stdout.write(changed.length === 0 ? 'The rules are as they were.\n' : `Approved:\n${changed.join('\n')}\n`);
