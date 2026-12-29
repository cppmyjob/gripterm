import { type Address, sameAddress } from '../terminal/address';
import type { Terminal } from '../terminal/terminal';
import type { Leaving } from './leaving';
import type { Visited } from './visited';

export interface Machine {
  /** Made once by chance and never changed. It is in every address, so it is not the name of the computer. */
  readonly id: string;
  /** What a person calls it. */
  readonly name: string;
}

/** The terminals of one machine, in the order of the list. */
export interface Desk {
  readonly machine: Machine;
  /** The number the next terminal gets. It only grows, so an old address never leads to a new terminal. */
  readonly nextNumber: number;
  readonly terminals: readonly Terminal[];
  /** Where the person has started terminals. Left out when nobody has noted it down yet: `visitedOn` knows what to say then. */
  readonly visited?: readonly Visited[];
  /** Not on the list any more, and not over yet. */
  readonly leaving?: readonly Leaving[];
}

export const find = (desk: Desk, address: Address): Terminal | undefined => desk.terminals.find((terminal) => sameAddress(terminal.address, address));

export function change(desk: Desk, address: Address, difference: Partial<Terminal>): Desk {
  return { ...desk, terminals: desk.terminals.map((terminal) => (sameAddress(terminal.address, address) ? { ...terminal, ...difference } : terminal)) };
}
