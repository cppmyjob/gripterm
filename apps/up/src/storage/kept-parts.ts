import type { Chosen, Written } from '@gripterm/core';
import { shape } from '@gripterm/protocol';

const { record, text, count, orNull, orMissing, yesOrNo } = shape;

/** The model and the effort that were chosen for a terminal, as a file has them. */
export interface KeptWorks extends Omit<Chosen, 'before'> {
  readonly before?: string | undefined;
}
export const isWorks = record<KeptWorks>({ model: orNull(record<NonNullable<Chosen['model']>>({ id: text, full: text, title: text })), effort: orNull(text), at: count, before: orMissing(text) });
export function worksAgain({ before, ...works }: KeptWorks): Chosen {
  return { ...works, ...(before === undefined ? {} : { before }) };
}

export const isWritten = record<Written>({ name: text, at: count, conversation: orNull(text), isKnown: yesOrNo });
