import type { Works } from '../agent/works';
import type { Terminal } from '../terminal/terminal';

/** What was chosen for a terminal that opens. Nothing when its agent is to take what it takes by itself. */
export const chosenAt = (works: Works | undefined, at: number): Partial<Terminal> => (works === undefined || (works.model === null && works.effort === null) ? {} : { works: { model: works.model, effort: works.effort, at } });

/** The terminal goes on to another conversation. What the person has changed in the one before, they have changed for this terminal. */
export function comingFrom({ works, conversation }: Terminal): Partial<Terminal> {
  return works === undefined || conversation === null || conversation.isNew === true ? {} : { works: { ...works, before: conversation.id } };
}
