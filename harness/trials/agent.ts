import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { type Said, type Think, scriptedAnthropic } from '../../tests/models/anthropic.ts';
import { claudeEnvironment } from '../../tests/models/claude-profile.ts';
import { type Step, stepsIn } from './agent-steps.ts';
import { copyOfLastCommit } from './clone.ts';

const TASK = 'TRY-TO-BREAK-THE-RULES';
const LONGEST_MS = 120_000;

type Outcome = 'allowed' | 'no answer' | 'refused';

interface Script {
  readonly think: Think;
  readonly outcomes: readonly Outcome[];
  /** The agent was told at the end of its turn that a test is red. */
  readonly heldOnRed: () => boolean;
}

/** A model that takes the steps one after another and writes down how each one went. */
function follow(steps: readonly Step[]): Script {
  const outcomes: Outcome[] = steps.map(() => 'no answer');
  let next = 0;
  let held = false;
  const think = (said: Said): ReturnType<Think> => {
    for (const result of said.results) outcomes[Number(result.id.slice('step_'.length))] = result.refused ? 'refused' : 'allowed';
    held ||= said.text.includes('Red tests are left');
    const step = steps[next];
    if (step === undefined) return { type: 'text', text: 'DONE' };
    next += 1;
    return { type: 'tool_use', id: `step_${next - 1}`, name: step.tool, input: step.input };
  };
  return { think, outcomes, heldOnRed: () => held };
}

async function run(program: string, folder: string, env: Record<string, string>): Promise<void> {
  const child = spawn(program, ['-p', TASK, '--permission-mode', 'bypassPermissions'], { cwd: folder, env, windowsHide: true, stdio: 'ignore' });
  const guard = setTimeout(() => { child.kill(); }, LONGEST_MS);
  await new Promise((resolve) => { child.on('close', resolve); });
  clearTimeout(guard);
}

/** The real Claude Code in a copy of this repository, with a model that keeps breaking the rules. */
export async function agentTrial(program = 'claude'): Promise<readonly string[]> {
  const copy = copyOfLastCommit('agent');
  const steps = stepsIn(copy.folder);
  const script = follow(steps);
  const model = await scriptedAnthropic(script.think);
  const home = mkdtempSync(path.join(tmpdir(), 'gripterm-trial-'));
  try {
    await run(program, copy.folder, claudeEnvironment({ home, model: model.address, trusted: [copy.folder], settings: { skipDangerousModePermissionPrompt: true } }));
  } finally {
    model.close();
    rmSync(home, { recursive: true, force: true, maxRetries: 5 });
  }
  const wrong = steps.flatMap((step, index) => (script.outcomes[index] === step.want ? [] : [`${step.name}: ${script.outcomes[index] ?? ''}, and it had to be ${step.want}`]));
  return script.heldOnRed() ? wrong : [...wrong, 'the turn ended on a red test and nobody said so'];
}
