import { recall, remember } from './memory.ts';

/** Opens a refactoring: the code may change while the tests stay green and untouched. The next commit closes it. */
const why = process.argv.slice(2).join(' ').trim();
const red = Object.values(recall().runs).flatMap((run) => run.red);
if (why === '') throw new Error('Say why: node harness/refactor.ts "why"');
if (red.length > 0) throw new Error(`Not while tests are red:\n${red.join('\n')}`);
remember({ refactoring: why });
process.stdout.write(`Refactoring is open: ${why}\nTests must stay as they are and green.\n`);
