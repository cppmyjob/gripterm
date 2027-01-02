import type { Question } from '@gripterm/protocol';
import { expect, it } from 'vitest';
import type { Knows } from '../files/knows';
import { answersFrom } from './answers';

const nobody = async (): Promise<{ readonly refused: string }> => await Promise.resolve({ refused: 'Nobody asks that here.' });
const knows: Knows = { earlier: nobody, models: nobody, folders: nobody, names: nobody, make: nobody, rename: nobody, recycle: nobody, copy: nobody, elsewhere: nobody, work: nobody, done: nobody, theme: nobody, 'add-theme': nobody, 'change-theme': nobody, 'drop-theme': nobody, 'give-away': nobody, task: nobody, remark: nobody, before: nobody, commit: nobody, change: nobody, errand: nobody, sure: nobody, cancel: nobody, server: nobody, tool: nobody, find: nobody, file: nobody, picture: nobody, save: nobody, draft: nobody, drafts: nobody, workflow: nobody };

it('a question is answered by whoever knows it, and the answer says which one it was', async () => {
  const asked: unknown[] = [];
  const answer = answersFrom({ ...knows, file: async (question) => { asked.push(question); return await Promise.resolve({ isThere: true, file: null, picture: null }); } });
  const question: Question = { kind: 'file', path: 'a', known: '1', letters: null };
  expect(await answer(question)).toStrictEqual({ refused: null, told: { kind: 'file', isThere: true, file: null, picture: null } });
  expect(asked).toStrictEqual([question]);
});

it('a refusal is an answer, and so is something nobody has thought of: the page must not wait for ever', async () => {
  const answer = answersFrom({ ...knows, drafts: async () => await Promise.reject(new Error('The disk is on fire.')) });
  expect(await answer({ kind: 'file', path: 'a', known: null, letters: null })).toStrictEqual({ refused: 'Nobody asks that here.', told: null });
  expect(await answer({ kind: 'drafts' })).toStrictEqual({ refused: 'The disk is on fire.', told: null });
});
