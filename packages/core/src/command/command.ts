import type { Address } from '../terminal/address';

/**
 * Who wants it. Every command has an author from the first day: later a rule and
 * an agent give commands too, and it has to stay clear who did what.
 */
export type Author =
  | { readonly kind: 'person'; readonly at: 'away' | 'here' }
  | { readonly kind: 'rule'; readonly name: string }
  | { readonly kind: 'agent'; readonly terminal: Address };

export type Deed =
  | { readonly kind: 'open'; readonly name: string; readonly agent: string; readonly folder: string }
  | { readonly kind: 'close'; readonly terminal: Address }
  | { readonly kind: 'rename'; readonly terminal: Address; readonly name: string }
  /** To another place in the list: before this one, or to the end. */
  | { readonly kind: 'move'; readonly terminal: Address; readonly before: Address | null }
  /** Starts the program of a stopped terminal again: in its conversation, or in a fresh one. */
  | { readonly kind: 'restart'; readonly terminal: Address; readonly fresh: boolean }
  | { readonly kind: 'type'; readonly terminal: Address; readonly text: string };

export interface Command {
  readonly by: Author;
  readonly deed: Deed;
}
