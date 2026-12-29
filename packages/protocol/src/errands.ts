import { type Check, listOf, record, text, word } from './shape';

/** Something a person wants of the servers of a repository: to hear what is new, to have it here, or to send what is here. It stays after its end until they want the next thing. */
export interface Errand {
  readonly folder: string;
  readonly what: 'check' | 'pull' | 'push';
  /** It is under way; nothing was heard for a while, and somebody may be asked something in another window; it wants a second yes; or it is over. */
  readonly state: 'asks' | 'done' | 'failed' | 'runs' | 'waits';
  /** What git says at this moment, or what has come of it. */
  readonly words: string;
}

export interface ErrandsLetter {
  readonly kind: 'errands';
  readonly errands: readonly Errand[];
}

const errand = record<Errand>({ folder: text, what: word('check', 'pull', 'push'), state: word('asks', 'done', 'failed', 'runs', 'waits'), words: text });
export const errandsLetter: Check<ErrandsLetter> = record<ErrandsLetter>({ kind: word('errands'), errands: listOf(errand) });
