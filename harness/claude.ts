import { readFileSync } from 'node:fs';
import path from 'node:path';
import { mayRun } from './commands.ts';
import { PAGE } from './map.ts';
import { hashOf, inRepository, recall, remember } from './memory.ts';
import { changedRules } from './rules.ts';
import { type Answer, isProduct, isRule, isTest, mayWrite } from './tdd.ts';
import { type Run, complaintsOf, includePage, pageTests, plainTests } from './tools.ts';

/**
 * What Claude Code calls before and after every step of the agent.
 *
 * `.claude/settings.json` starts it as `node harness/claude.ts || exit 2`, so a
 * guard that crashes refuses the step instead of waving it through.
 */
interface Call {
  readonly hook_event_name: string;
  readonly tool_name?: string;
  readonly tool_input?: { readonly file_path?: string; readonly notebook_path?: string; readonly command?: string };
  readonly stop_hook_active?: boolean;
}

function say(output: Readonly<Record<string, unknown>>): void {
  process.stdout.write(JSON.stringify(output));
}

function tell(event: string, additionalContext: string): void {
  say({ hookSpecificOutput: { hookEventName: event, additionalContext } });
}

function fileOf(call: Call): string | null {
  const file = call.tool_input?.file_path ?? call.tool_input?.notebook_path;
  return file === undefined ? null : inRepository(file);
}

function judge(call: Call): Answer {
  const memory = recall();
  const changed = changedRules(memory);
  if (changed.length > 0) return { kind: 'stop', why: `Rules were changed without the owner: ${changed.join(', ')}. Nothing goes on until the owner looks: either "! node harness/approve.ts" or "! git restore ${changed.join(' ')}".` };
  const command = call.tool_input?.command;
  if (command !== undefined) return mayRun(command, memory, hashOf);
  const file = fileOf(call);
  return file === null ? { kind: 'go' } : mayWrite(file, memory, hashOf);
}

function before(call: Call): void {
  const answer = judge(call);
  if (answer.kind === 'go') return;
  say({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: answer.kind === 'ask' ? 'ask' : 'deny', permissionDecisionReason: answer.why } });
}

function redNow(): readonly string[] {
  return Object.entries(recall().runs).flatMap(([file, run]) => run.red.map((name) => `${file}: ${name}`));
}

/** The tests a saved file has a say in. The page cannot tell which those are, so it runs its whole folder. */
function testsOf(file: string): Run {
  if (file.startsWith(`${PAGE}/`)) return pageTests(...includePage([isTest(file) ? file : `${path.posix.dirname(file)}/*.test.ts`]));
  return isTest(file) ? plainTests('run', file, '--passWithNoTests') : plainTests('related', '--run', file, '--passWithNoTests');
}

/** Every saved test or product file runs its tests at once, so the memory of red and green is never stale. */
async function after(call: Call): Promise<void> {
  const file = fileOf(call);
  if (file === null) return;
  if (isRule(file)) {
    // The step happened, so the owner has said yes to it: this text is the approved one.
    remember({ approved: { ...recall().approved, [file]: hashOf(file) ?? 'deleted' } });
    return;
  }
  if (!isTest(file) && !isProduct(file)) return;
  await complaintsOf(testsOf(file));
  const red = redNow();
  tell('PostToolUse', red.length === 0 ? 'Tests of this change: green.' : `Red now:\n${red.join('\n')}`);
}

/** The turn may end on red, but not silently. */
function stop(call: Call): void {
  const red = redNow();
  if (call.stop_hook_active === true || red.length === 0) return;
  say({ decision: 'block', reason: `Red tests are left:\n${red.join('\n')}\nFinish them, or tell the owner plainly that the work is unfinished and why.` });
}

function start(): void {
  const { refactoring } = recall();
  const red = redNow();
  tell('SessionStart', [
    'Rules of this repository: CLAUDE.md. They are enforced; do not look for a way around, ask the owner.',
    red.length === 0 ? 'No red tests.' : `Red tests:\n${red.join('\n')}`,
    refactoring === null ? '' : `Refactoring is open: ${refactoring}`,
  ].filter((line) => line !== '').join('\n'));
}

const call = JSON.parse(readFileSync(0, 'utf8')) as Call;
const steps: Readonly<Record<string, (call: Call) => Promise<void> | void>> = { PreToolUse: before, PostToolUse: after, Stop: stop, SessionStart: start };
await steps[call.hook_event_name]?.(call);
