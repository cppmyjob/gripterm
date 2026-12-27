import { type Address, sameAddress } from '../terminal/address';
import type { TerminalState } from '../terminal/state';

interface Listed {
  readonly address: Address;
  readonly state: TerminalState;
}

/** The next one in the list who waits for a person, round the end of the list; null when nobody waits. */
export function nextWaiting(terminals: readonly Listed[], from: Address | null): Address | null {
  const here = from === null ? -1 : terminals.findIndex((terminal) => sameAddress(terminal.address, from));
  const inOrder = [...terminals.slice(here + 1), ...terminals.slice(0, here + 1)];
  return inOrder.find((terminal) => terminal.state.kind === 'waiting')?.address ?? null;
}
