import type { Size } from '@gripterm/protocol';
import type { Program } from '../programs/ask';

/** What the program says to the keeper of one terminal. */
export type ToKeeper =
  | { readonly kind: 'start'; readonly program: Program; readonly size: Size }
  | { readonly kind: 'write'; readonly text: string }
  | { readonly kind: 'size'; readonly size: Size }
  | { readonly kind: 'stop' }
  | { readonly kind: 'pause' | 'resume' };

/** What the keeper says back. */
export type FromKeeper =
  | { readonly kind: 'started'; readonly pid: number }
  | { readonly kind: 'failed'; readonly why: string }
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'ended'; readonly code: number };
