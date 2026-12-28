import type { Question, Told } from '@gripterm/protocol';
import type { Knows } from '../files/knows';

/** What comes back to the page: one of the two is null. */
export type Answered = { readonly refused: null; readonly told: Told } | { readonly refused: string; readonly told: null };

/** Whoever asks gets an answer, whatever happens: a page would wait for one for ever. */
export const answersFrom = (knows: Knows) => async (question: Question): Promise<Answered> => {
  try {
    const answer = await knows[question.kind](question as never);
    return 'refused' in answer ? { refused: answer.refused, told: null } : { refused: null, told: { kind: question.kind, ...answer } as Told };
  } catch (error) {
    return { refused: error instanceof Error ? error.message : String(error), told: null };
  }
};
