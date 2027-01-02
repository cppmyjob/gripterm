import { type Desk, type NotNow, type Works, taskWith } from '@gripterm/core';
import { isWorks } from './deeds';
import { orNull, text } from './shape';

/** Everything that was written down for a piece of work that nobody has begun yet. */
export interface TaskView {
  readonly name: string;
  readonly agent: string;
  readonly folder: string;
  readonly works: Works | null;
  /** Null when its agent is to hear what the stage has for it. */
  readonly words: string | null;
}
export const taskFields = { name: text, agent: text, folder: text, works: orNull(isWorks), words: orNull(text) };

/** For the form in which the person writes it anew. */
export function taskOn(desk: Desk, number: number): NotNow | TaskView {
  const task = taskWith(desk, { machine: desk.machine.id, number });
  if (task === undefined) return { refused: 'This card is not there any more: somebody has begun with it, or has taken it off the board.' };
  const { name, agent, folder, works, later } = task;
  return { name, agent, folder, works: works === undefined ? null : { model: works.model, effort: works.effort }, words: later?.words ?? null };
}
