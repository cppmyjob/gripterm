import { type Desk, find } from '../desk/desk';
import type { Begun } from '../settings/settings';
import type { Terminal } from '../terminal/terminal';

/** The person has started it themselves, and the first word there is being worked on now. */
const isSetToWork = (before: Desk, { address, isSilent, origin }: Terminal): boolean => find(before, address)?.isSilent === true && isSilent !== true && origin?.by !== 'agent';

/** What they have left to the agent is left out. */
function chosenFor({ works }: Terminal): Pick<Begun, 'effort' | 'model'> {
  const [model = null, effort = null] = [works?.model?.id, works?.effort];
  return { ...(model === null ? {} : { model }), ...(effort === null ? {} : { effort }) };
}

/** With which agents the person has just begun new work, and at which stages. */
export function newlyBegun(before: Desk, after: Desk): readonly Begun[] {
  return after.terminals.flatMap((terminal) => {
    const at = terminal.stands?.at ?? null;
    return at !== null && isSetToWork(before, terminal) ? [{ ...at, agent: terminal.agent, ...chosenFor(terminal) }] : [];
  });
}
