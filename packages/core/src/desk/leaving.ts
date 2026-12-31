import { type Address, sameAddress } from '../terminal/address';
import type { Terminal } from '../terminal/terminal';
import { type Desk, change } from './desk';

/** Closed a moment ago. Its program still runs, so the person can have it back as it was. */
export interface Leaving {
  readonly terminal: Terminal;
  /** Who stood below it in the list, the nearest one first. Some of them may leave too. */
  readonly below: readonly Address[];
  readonly since: number;
  /** The number of the first of those who were closed with one press. They come back with one press too. Left out when there was only this one. */
  readonly together?: number;
  /** Its program was in the middle of something and was stopped, so it does not come back. It is only told of for a moment. */
  readonly isOver?: boolean;
  /** Not the person has closed it but the program: its work was done, or an agent wanted that. Left out when it was the person. */
  readonly byItself?: boolean;
}

/** Long enough to see that it was the wrong one. */
export const LEAVES_AFTER_MS = 10_000;

interface Around {
  readonly terminals: readonly Terminal[];
  readonly leaving?: readonly Leaving[];
}

/** All of them, also those who may come back. */
export const everybody = ({ terminals, leaving = [] }: Around): readonly Terminal[] => [...terminals, ...leaving.map(({ terminal }) => terminal)];
export const findLeaving = ({ leaving = [] }: Around, address: Address): Leaving | undefined => leaving.find(({ terminal }) => sameAddress(terminal.address, address));
/** Also one that is leaving hears of it: it may come back. */
export function withChange(desk: Desk, address: Address, difference: Partial<Terminal>): Desk {
  const left = findLeaving(desk, address);
  if (left === undefined) return change(desk, address, difference);
  return { ...desk, leaving: (desk.leaving ?? []).map((one) => (one === left ? { ...left, terminal: { ...left.terminal, ...difference } } : one)) };
}
export const withoutLeaving = ({ leaving = [] }: Around, one: Leaving): readonly Leaving[] => leaving.filter((other) => other !== one);
export const withLeaving = ({ terminals, leaving = [] }: Around, terminal: Terminal, press: Pick<Leaving, 'byItself' | 'isOver' | 'since' | 'together'>): readonly Leaving[] => [...leaving, { terminal, below: terminals.slice(terminals.indexOf(terminal) + 1).map(({ address }) => address), ...press }];
