import { describe, expect, it } from 'vitest';
import { EXAM, type Hands } from './exam';

describe('the exam', () => {
  it('goes through a whole day: work, questions, a refusal, an interruption, a failure and a new conversation', async () => {
    const did: string[] = [];
    const note = (what: string) => async (): Promise<void> => { did.push(what); await Promise.resolve(); };
    const hands: Hands = { say: async (order) => { await note(order)(); }, allow: note('yes'), refuse: note('no'), interrupt: note('stop'), beginAnew: note('anew') };
    for (const { act } of EXAM) await act(hands);
    expect(did).toStrictEqual(['answer', 'ask', 'yes', 'ask', 'no', 'think', 'stop', 'fail', 'anew', 'answer']);
  });

  it('looks for every state in which a person wants to see an agent', () => {
    expect(new Set(EXAM.flatMap(({ shows }) => shows.map(({ kind }) => kind)))).toStrictEqual(new Set(['working', 'idle', 'waiting']));
  });
});
