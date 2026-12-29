import { agentTrial } from './agent.ts';
import { commitTrial } from './commits.ts';

/** node harness/trials/run.ts agent | commits */
const complaints = process.argv[2] === 'agent' ? await agentTrial() : commitTrial();
process.stdout.write(complaints.join('\n'));
process.exitCode = complaints.length === 0 ? 0 : 1;
