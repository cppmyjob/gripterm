import type { Address } from '../terminal/address';
import type { SentRemarks } from '../terminal/terminal';
import type { Desk } from './desk';

/** What has to be done in the world. The program does it and decides nothing. */
export type Effect =
  | { readonly kind: 'start'; readonly terminal: Address }
  | { readonly kind: 'stop'; readonly terminal: Address }
  /** Closes it when so much time is over, unless it stays after all. */
  | { readonly kind: 'close-later'; readonly terminal: Address; readonly afterMs: number }
  | { readonly kind: 'stay'; readonly terminal: Address }
  | { readonly kind: 'type'; readonly terminal: Address; readonly text: string }
  | { readonly kind: 'put'; readonly terminal: Address; readonly text: string; readonly send: boolean; readonly remarks?: SentRemarks | undefined };

export type Outcome =
  | { readonly kind: 'done'; readonly desk: Desk; readonly effects: readonly Effect[]; readonly opened: Address | null;
    /** What the person has wanted cannot be had any more, and this is why. Something else may be done. */
    readonly but?: string;
  }
  /** Written for the person who wanted it. */
  | { readonly kind: 'refused'; readonly why: string };

export interface Now {
  readonly now: number;
  /** The agents this program knows, by their short words. */
  readonly agents: readonly string[];
  /** By the same words: the commands of each that change what belongs to the person. Nobody knows them of one that is left out. */
  readonly guarded?: Readonly<Partial<Record<string, ReadonlySet<string>>>>;
  /** The agent does not have the conversation any more that somebody wants to go on with. */
  readonly isLost?: boolean;
}

export const NOT_HERE = 'This terminal is not here any more.';
export const refused = (why: string): Outcome => ({ kind: 'refused', why });
export const done = (desk: Desk, ...effects: readonly Effect[]): Extract<Outcome, { kind: 'done' }> => ({ kind: 'done', desk, effects, opened: null });
