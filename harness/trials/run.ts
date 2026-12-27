import { agentTrial } from './agent.ts';
import { commitTrial } from './commits.ts';

/** node harness/trials/run.ts agent | commits 0 | commits 1 */
const [what, half] = process.argv.slice(2);
const complaints = what === 'agent' ? await agentTrial() : commitTrial(Number(half));
process.stdout.write(complaints.join('\n'));
process.exitCode = complaints.length === 0 ? 0 : 1;
