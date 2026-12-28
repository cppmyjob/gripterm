import type { NotNow } from '@gripterm/core';
import type { Question, Subject, Told } from '@gripterm/protocol';

/** Whoever knows about some of what a page can ask: an answer or a refusal to each question. */
export type Knows<Kind extends Subject = Subject> = { readonly [One in Kind]: (asked: Omit<Question<One>, 'kind'>) => Promise<NotNow | Omit<Told<One>, 'kind'>> };
