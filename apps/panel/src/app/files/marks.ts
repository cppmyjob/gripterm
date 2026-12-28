import type { Mark } from '@gripterm/protocol';

/** A letter for the eye, as an editor shows it, and a word for everybody else. The colour goes by the mark. */
export const MARKS: Readonly<Record<Mark, { readonly letter: string; readonly words: string }>> = {
  new: { letter: 'U', words: 'new, git does not know it yet' },
  added: { letter: 'A', words: 'new, ready to be committed' },
  changed: { letter: 'M', words: 'changed since the last commit' },
  moved: { letter: 'R', words: 'has another name than in the last commit' },
  gone: { letter: 'D', words: 'deleted' },
  clash: { letter: '!', words: 'changed on both sides of a merge' },
};
