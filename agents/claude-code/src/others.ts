import type { Launch, LaunchPlan } from '@gripterm/core';
import { everywhere, hasSet } from './chosen';

/** With these words under this name it takes nothing from other conversations, or only when the person has said Yes to each. Of all its settings the strictest counts, and not the nearest. */
const FROM_OTHERS = 'crossSessionInbound';
const KEEPS_TO_ITSELF: ReadonlySet<unknown> = new Set(['hold', 'refuse']);

/**
 * It holds a message back by itself when one of the two asks the person before it does anything
 * and the other one does not. After five minutes it would throw that away, and nobody is to be
 * hurried. Whoever has chosen a time keeps it. What everybody has who works on a project does
 * not count for it there.
 */
const QUESTIONS_WAIT = { setting: 'dialogExpiry', name: 'CLAUDE_CODE_USER_DIALOG_TIMEOUT_MS', forEver: '0' };

/** How it is to take what the agents in other terminals have to say to it. */
export async function hearsOthers(plan: Pick<LaunchPlan, 'env' | 'folder'>): Promise<Pick<Launch, 'env' | 'keepsToItself'>> {
  const [fromOthers, waits] = [Object.values(await everywhere(FROM_OTHERS, plan)), await everywhere(QUESTIONS_WAIT.setting, plan)];
  const hasATime = hasSet(QUESTIONS_WAIT.name, plan.env) || waits.theirsHere !== null || waits.theirs !== null;
  return { env: hasATime ? {} : { [QUESTIONS_WAIT.name]: QUESTIONS_WAIT.forEver }, ...(fromOthers.some((one) => KEEPS_TO_ITSELF.has(one)) ? { keepsToItself: true } : {}) };
}
