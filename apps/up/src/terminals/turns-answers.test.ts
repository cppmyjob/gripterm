import type { News } from '@gripterm/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ENTER, NOTHING, START, answer, choice, watched } from '../testing/watched-agent';

const seconds = async (count: number): Promise<void> => { await vi.advanceTimersByTimeAsync(count * 1000); };

beforeEach(() => { vi.useFakeTimers({ now: START }); });
afterEach(() => { vi.useRealTimers(); });

describe('what the person answers', () => {
  it('is an answer when the agent begins to work on it, and not when it begins by itself much later', async () => {
    const { is, told, turns } = watched();
    is('idle');
    turns.typed('y');
    is('working', 'idle');
    turns.typed(ENTER);
    await seconds(1.2);
    is('working');
    const answers = (): number => told.filter((one) => one === 'answered').length;
    expect(answers()).toBe(1);
    is('idle');
    turns.typed(ENTER);
    await seconds(5);
    is('working');
    expect(answers()).toBe(1);
  });

  it('a key that has closed a window of its program is none, also when the agent begins by itself just then', async () => {
    const { is, told, turns } = watched();
    is('idle', 'waiting');
    turns.typed(ENTER);
    is('idle', 'working');
    await seconds(1);
    expect(told).toStrictEqual([]);
  });

  it('while it works only words are one, and what is for its program is none', async () => {
    const { is, shows, told, turns } = watched();
    is('working');
    for (const line of ['', null, '/btw what is it', 'and the letter']) {
      shows(NOTHING, line);
      turns.typed(ENTER);
      await seconds(1);
    }
    expect(told).toStrictEqual(['answered']);
  });

  it('may wait for the end of the turn, and begins the next one then', async () => {
    const { is, shows, told, turns } = watched([ENTER, '\t']);
    is('working');
    await seconds(9);
    shows(NOTHING, 'and the letter');
    turns.typed('\t');
    await seconds(9);
    is('idle');
    await seconds(0.07);
    is('working');
    expect(told).toStrictEqual(['answered', 'answered']);
    await seconds(9);
    is('idle', 'working');
    expect(told).toHaveLength(2);
  });

  it('may be written before the agent is there, and begins its first turn, however long it takes to start', async () => {
    const early = async (...states: readonly ('idle' | 'waiting' | 'working')[]): Promise<number> => {
      const { is, told, turns } = watched();
      turns.typed(ENTER);
      await seconds(9);
      for (const state of states) { is(state); await seconds(3); }
      return told.filter((one) => one === 'answered').length;
    };
    // When it takes long somebody may guess that its program asks something first.
    expect([await early('working'), await early('idle', 'working'), await early('waiting', 'idle', 'working'), await early('idle', 'working', 'idle', 'working')]).toStrictEqual([1, 1, 1, 1]);
    // The agent begins by itself much later.
    expect(await early('idle', 'idle', 'working')).toBe(0);
  });

  it('a key that sends nothing in this agent is none', async () => {
    const { is, told, turns } = watched();
    is('idle');
    turns.typed('\t');
    is('working');
    await seconds(1);
    expect(told).toStrictEqual([]);
  });

  it('to a question in the middle of a turn is no answer to the one before', async () => {
    const { is, told, turns } = watched();
    is('working', 'waiting');
    turns.typed(ENTER);
    is('working');
    await seconds(1);
    expect(told).toStrictEqual([]);
  });

  it('written into a question in the middle of a turn is a word to the agent. Whoever only chooses says nothing to it', async () => {
    const after = async (...keys: readonly string[]): Promise<readonly string[]> => {
      const { is, told, turns } = watched();
      is('working', 'waiting');
      for (const key of keys) turns.typed(key);
      is('working');
      await seconds(1);
      return told;
    };
    const chosen = await Promise.all([[ENTER], ['2', ENTER], ['n', ENTER], ['\u001B[A', '\u001B[B', '\u001BOB', '\u001B[A', ENTER], ['not yet']].map(async (keys) => await after(...keys)));
    expect(chosen.flat()).toStrictEqual([]);
    const written = await Promise.all([['n', 'o', 't', ENTER], ['Use the other folder', ENTER], ['\u001B[200~\u0434\u0440\u0443\u0433\u0430\u044F\u001B[201~', ENTER]].map(async (keys) => await after(...keys)));
    expect(written).toStrictEqual([['answered'], ['answered'], ['answered']]);
  });

  it('at a question of the agent itself every key takes part in the work, and at one of its program none does: there they only allow something', async () => {
    const tookPart = async (isOwn: boolean): Promise<number> => {
      const { is, shows, told, turns } = watched();
      is('working', 'waiting');
      shows({ kind: 'choice', words: 'Which one?', ...(isOwn ? { isOwn } : {}) });
      await seconds(1);
      for (const key of ['\u001B[B', ENTER]) turns.typed(key);
      is('working');
      await seconds(1);
      return told.filter((news) => news === 'took-part').length;
    };
    expect([await tookPart(true), await tookPart(false)]).toStrictEqual([2, 0]);
  });

  it('to a question with choices at the end of a turn is one with every key that takes it off the screen', async () => {
    const ended = async (): Promise<ReturnType<typeof watched>> => {
      const all = watched();
      all.is('working', 'idle');
      all.shows(choice('Implement this plan?'));
      await seconds(1);
      return all;
    };
    const [byNumber, byNo, hidden] = [await ended(), await ended(), await ended()];
    byNumber.is('working');
    byNo.shows(answer('Proposed plan'));
    hidden.shows(null);
    hidden.shows(choice('Implement this plan?'));
    await seconds(1);
    byNo.shows(answer('Proposed plan'));
    await seconds(1);
    expect([byNumber, byNo, hidden].map(({ told }) => told.map((one) => one.replace(/ at \d+/u, '')))).toStrictEqual([['question: Implement this plan?', 'answered'], ['question: Implement this plan?', 'question-gone'], ['question: Implement this plan?']]);
  });
});

describe('what it asks while it waits', () => {
  it('goes with the screen, each once, and is gone when it does not wait any more', async () => {
    const { asked, is, shows, told } = watched();
    is('working', 'waiting');
    await seconds(1);
    for (const words of ['npm run build', 'npm run build', `git push ${'x'.repeat(90)}`]) { shows(choice(words)); await seconds(1); }
    is('working');
    shows(choice('late'));
    await seconds(1);
    // The second one has come without any work between them, and nothing else would say so.
    expect([asked, told]).toStrictEqual([['npm run build', `git push ${'x'.repeat(60)}\u2026`, null], ['asks-anew']]);
  });

  it('is the same one when it has only been out of sight for a while, and the first one after some work is no second one', async () => {
    const { is, shows, told } = watched();
    is('working', 'waiting');
    for (const seen of [choice('npm run build'), answer('Something else.'), choice('npm run build')]) { shows(seen); await seconds(1); }
    expect(told).not.toContain('asks-anew');
    is('working', 'waiting');
    shows(choice('git push'));
    await seconds(1);
    expect(told).not.toContain('asks-anew');
    shows(choice('git push --force'));
    await seconds(1);
    expect(told.filter((one) => one === 'asks-anew').length).toBe(1);
  });

  it('is another one also with the same words, once the person has answered the first. Whoever only looks around in it has not', async () => {
    const anew = async (...keys: readonly string[]): Promise<number> => {
      const { asked, is, shows, told, turns } = watched();
      is('working', 'waiting');
      for (const pressed of [[], keys, []]) {
        for (const one of pressed) turns.typed(one);
        shows(choice('Do you want to make this edit to cart.ts?'));
        await seconds(1);
      }
      expect(asked).toStrictEqual(['Do you want to make this edit to cart.ts?']);
      return told.filter((one) => one === 'asks-anew').length;
    };
    const answered = await Promise.all([[ENTER], ['1'], ['y'], ['\u001B'], ['\u001B[B', ENTER]].map(async (keys) => await anew(...keys)));
    const only = await Promise.all([[], ['\u001B[B', '\u001B[A'], ['\u000F']].map(async (keys) => await anew(...keys)));
    expect([answered, only]).toStrictEqual([[1, 1, 1, 1, 1], [0, 0, 0]]);
  });

  it('is read also while a picture moves above it', async () => {
    const { asked, is, shows } = watched();
    is('waiting');
    for (let time = 0; time < 10; time += 1) { shows(choice('Trust this folder?')); await seconds(0.05); }
    expect(asked).toStrictEqual(['Trust this folder?']);
  });

  it('nothing is told when the screen shows no question', async () => {
    const { asked, is, shows } = watched();
    is('waiting');
    shows(answer('It is done.'));
    await seconds(1);
    expect(asked).toStrictEqual([]);
  });
});

describe('another conversation', () => {
  it('is one the person has gone to when they have pressed Enter just before, also in a list of the program', async () => {
    const { is, turns } = watched();
    const other: News = { kind: 'conversation', id: 'other' };
    expect(turns.hear(other)).toStrictEqual(other);
    is('waiting');
    turns.typed(ENTER);
    await seconds(4);
    expect(turns.hear(other)).toStrictEqual({ ...other, byThePerson: true });
    await seconds(1);
    expect(turns.hear(other)).toStrictEqual(other);
  });

  it('all other news passes by', () => {
    const news: News = { kind: 'name', name: 'a', saidAt: null };
    expect(watched().turns.hear(news)).toBe(news);
  });
});

describe('a turn that ends soon after a question was answered', () => {
  const allowed = async (): Promise<ReturnType<typeof watched>> => {
    const all = watched();
    all.is('working', 'waiting');
    all.turns.typed('y');
    all.is('working');
    await seconds(4);
    all.is('idle');
    all.shows(NOTHING);
    await seconds(1);
    return all;
  };

  it('and without a word has ended with a No, unless its words are only drawn late', async () => {
    const { shows, told } = await allowed();
    expect(told).toStrictEqual(['stopped at 4']);
    shows(NOTHING);
    await seconds(1);
    shows(answer('It is made. Shall I push it?'));
    await seconds(1);
    expect(told).toStrictEqual(['stopped at 4', 'question at 4: It is made. Shall I push it?']);
  });

  it('nobody waits for them for long: what is drawn much later is an old answer', async () => {
    const { shows, told } = await allowed();
    await seconds(9);
    shows(answer('Shall I?'));
    await seconds(1);
    expect(told).toStrictEqual(['stopped at 4']);
  });
});
