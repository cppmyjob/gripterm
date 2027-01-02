import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ENTER, ESC, NOTHING, START, answer, watched } from '../testing/watched-agent';

const seconds = async (count: number): Promise<void> => { await vi.advanceTimersByTimeAsync(count * 1000); };

beforeEach(() => { vi.useFakeTimers({ now: START }); });
afterEach(() => { vi.useRealTimers(); });

describe('the end of a turn', () => {
  it('is told with its question, once the screen has come to rest', async () => {
    const { is, shows, told } = watched();
    is('working', 'idle');
    shows(answer('I have looked.', 'It is small. Shall I move it?'));
    await seconds(0.05);
    shows(answer('I have looked.', 'It is small. Shall I move it?'));
    await seconds(0.09);
    expect(told).toStrictEqual([]);
    await seconds(0.02);
    expect(told).toStrictEqual(['question at 0: It is small. Shall I move it?']);
    shows(answer('Something else?'));
    await seconds(9);
    expect(told).toHaveLength(1);
  });

  it('is told with how the answer begins when it asks nothing, and without words when that has left the screen', async () => {
    const { is, shows, told } = watched();
    is('working', 'background');
    shows(answer('It is done.', 'Two files are changed.'));
    await seconds(1);
    is('working', 'idle');
    shows({ kind: 'answer', paragraphs: ['the last lines'], isWhole: false });
    await seconds(1);
    expect(told).toStrictEqual(['words at 0: It is done. Two files are changed.', 'words at 1']);
  });

  it('is read when the words are drawn at last, or are to be seen again', async () => {
    const { is, shows, told } = watched();
    is('working', 'idle');
    await seconds(1);
    shows(null);
    await seconds(1);
    shows(answer('Shall I?'));
    await seconds(1);
    expect(told).toStrictEqual(['nothing at 0', 'question at 0: Shall I?']);
  });

  it('is not told of a program that is gone, also when somebody is just looking at its screen', async () => {
    const { is, shows, told, turns } = watched();
    is('working', 'idle');
    shows(answer('Shall I?'));
    vi.advanceTimersByTime(100);
    turns.stop();
    await seconds(9);
    expect(told).toStrictEqual([]);
  });

  it('is none when the conversation was only made shorter, however late that is drawn', async () => {
    const { is, shows, told } = watched();
    is('working', 'idle');
    await seconds(1);
    shows({ kind: 'shortened' });
    await seconds(1);
    expect(told).toStrictEqual(['nothing at 0', 'shortened at 0']);
  });

  it('in the first turn is not taken for an old one because of an Esc that has closed something', async () => {
    const { is, shows, told, turns } = watched();
    is('idle', 'working');
    turns.typed(ESC);
    await seconds(3);
    is('idle');
    shows(answer('Shall I move it?'));
    await seconds(1);
    expect(told).toStrictEqual(['question at 3: Shall I move it?']);
  });

  it('is not told with the answer of a conversation that was gone on with', async () => {
    const { is, shows, told, turns } = watched();
    is('idle');
    shows(answer('Shall I move it?'));
    await seconds(1);
    is('working');
    turns.typed(ESC);
    is('idle');
    shows(answer('Shall I move it?'));
    await seconds(1);
    expect(told).toStrictEqual(['stopped at 1']);
  });

  it('of the conversation before is not looked for in the one the person has gone to', async () => {
    const { is, shows, told, turns } = watched();
    is('working', 'idle');
    await seconds(1);
    turns.typed(ENTER);
    turns.hear({ kind: 'conversation', id: 'older' });
    shows(answer('Shall I move it?'));
    await seconds(1);
    expect(told).toStrictEqual(['nothing at 0']);
  });

  it('nor with that of one the person has gone back to, however long it takes to draw it', async () => {
    const { is, shows, told, turns } = watched();
    is('idle');
    shows(answer('It is done.'));
    await seconds(1);
    turns.hear({ kind: 'conversation', id: 'older' });
    await seconds(1);
    shows(answer('Shall I move it?'));
    await seconds(1);
    is('working');
    turns.typed(ESC);
    is('idle');
    shows(answer('Shall I move it?'));
    await seconds(1);
    expect(told).toStrictEqual(['stopped at 3']);
  });

  it('nor with that of one the person has gone back to, however quickly they go on', async () => {
    const { is, shows, told, turns } = watched();
    is('idle');
    shows(answer('Shall I move it?'));
    await seconds(1);
    turns.hear({ kind: 'conversation', id: 'older' });
    await seconds(0.2);
    is('working');
    turns.typed(ESC);
    is('idle');
    shows(answer('Shall I move it?'));
    await seconds(1);
    expect(told).toStrictEqual(['stopped at 1.2']);
  });

  it('nor with that of one the person has gone back to', async () => {
    const { is, shows, told, turns } = watched();
    is('working', 'idle');
    shows(answer('It is done.'));
    await seconds(1);
    turns.hear({ kind: 'conversation', id: 'older' });
    shows(answer('Shall I move it?'));
    await seconds(1);
    is('working');
    turns.typed(ESC);
    is('idle');
    shows(answer('Shall I move it?'));
    await seconds(1);
    expect(told).toStrictEqual(['words at 0: It is done.', 'stopped at 2']);
  });

  it('a screen that never comes to rest is read all the same', async () => {
    const { is, shows, told } = watched();
    is('working', 'idle');
    for (let time = 0; time < 40; time += 1) { shows(answer('Shall I?')); await seconds(0.09); }
    expect(told).toStrictEqual(['question at 0: Shall I?']);
  });

  it('is none when it has only been started, and none when only a question of its program was open', async () => {
    const { is, shows, told } = watched();
    is('starting', 'idle', 'waiting', 'idle');
    shows(answer('Shall I?'));
    await seconds(9);
    expect(told).toStrictEqual([]);
  });

  it('comes also after a question, after a window of its program, and after nobody knew what it did', async () => {
    const { is, shows, told } = watched();
    is('working', 'waiting', 'unclear', 'idle');
    shows(answer('It is done.'));
    await seconds(1);
    expect(told).toStrictEqual(['words at 0: It is done.']);
  });

  it('has no words when it has begun by itself and the answer before still stands there, but the person may get the same answer twice', async () => {
    const { is, shows, told, turns } = watched();
    is('working', 'idle');
    shows(answer('Shall I?'));
    await seconds(1);
    is('working', 'idle');
    await seconds(1);
    shows(answer('Shall I go on?'));
    await seconds(1);
    turns.typed(ENTER);
    is('working', 'idle');
    await seconds(1);
    expect(told).toStrictEqual(['question at 0: Shall I?', 'nothing at 1', 'question at 1: Shall I go on?', 'answered', 'question at 3: Shall I go on?']);
  });

  it('there was none when the conversation was only made shorter', async () => {
    const { is, shows, told } = watched();
    is('working', 'idle');
    shows({ kind: 'shortened' });
    await seconds(1);
    expect(told).toStrictEqual(['shortened at 0']);
  });

  it('is not told any more when the next one has begun, or the program has gone', async () => {
    const { is, shows, told, turns } = watched();
    shows(answer('Shall I?'));
    is('working', 'idle');
    await seconds(0.05);
    is('working');
    await seconds(9);
    is('idle');
    turns.stop();
    await seconds(9);
    expect(told).toStrictEqual([]);
  });
});

describe('a turn the person has stopped', () => {
  it.each([['Esc', ESC], ['Ctrl with C', '\u0003']])('by %s ends without a word, however late that is known', async (_key, key) => {
    const { is, shows, told, turns } = watched();
    is('working');
    turns.typed(key);
    await seconds(20);
    is('background');
    shows(NOTHING);
    await seconds(1);
    expect(told).toStrictEqual(['stopped at 20']);
  });

  it('before its first word leaves the old answer on the screen, and that is no new one', async () => {
    const { is, shows, told, turns } = watched();
    is('working', 'idle');
    shows(answer('Shall I?'));
    await seconds(1);
    is('working');
    turns.typed(ESC);
    is('idle');
    await seconds(1);
    expect(told).toStrictEqual(['question at 0: Shall I?', 'stopped at 1']);
  });

  it('leaves the old answer on the screen also when more of it is to be seen than before, or less', async () => {
    const { is, shows, told, turns } = watched();
    is('working', 'idle');
    shows({ kind: 'answer', paragraphs: ['the last lines.', 'Shall I?'], isWhole: false });
    await seconds(1);
    for (const seen of [['All of it, and the last lines.', 'Shall I?'], ['Shall I?']]) {
      is('working');
      turns.typed(ESC);
      is('idle');
      shows({ kind: 'answer', paragraphs: seen, isWhole: true });
      await seconds(1);
    }
    expect(told).toStrictEqual(['question at 0: Shall I?', 'stopped at 1', 'stopped at 2']);
  });

  it('has not left an old answer when a new one only ends like that', async () => {
    const { is, shows, told, turns } = watched();
    is('working', 'idle');
    shows(answer('Two files are changed. Done.'));
    await seconds(1);
    is('working');
    turns.typed(ESC);
    await seconds(1);
    is('idle');
    shows(answer('Done.'));
    await seconds(1);
    expect(told).toStrictEqual(['words at 0: Two files are changed. Done.', 'words at 2: Done.']);
  });

  it('is known to be stopped only when the end can be seen again', async () => {
    const { is, shows, told, turns } = watched();
    is('working');
    turns.typed(ESC);
    is('idle');
    shows(null);
    await seconds(60);
    for (const seen of [NOTHING, NOTHING]) { shows(seen); await seconds(1); }
    expect(told).toStrictEqual(['nothing at 0', 'nothing at 0, covered', 'stopped at 0']);
  });

  it('is none when Esc has only closed a window of its program, and its service refuses much later', async () => {
    const { is, shows, told, turns } = watched();
    is('working', 'waiting');
    turns.typed(ESC);
    is('working');
    await seconds(11);
    is('idle');
    shows(NOTHING);
    await seconds(1);
    expect(told).toStrictEqual(['nothing at 11']);
  });

  it('is not stopped by an Esc that has closed something else', async () => {
    const { is, shows, told, turns } = watched();
    is('working', 'idle');
    shows(answer('It is done.'));
    await seconds(1);
    is('working');
    turns.typed(ESC);
    await seconds(1);
    is('idle');
    shows(answer('Shall I?'));
    await seconds(1);
    is('working', 'idle');
    shows(answer('Or not?'));
    await seconds(1);
    expect(told.slice(1)).toStrictEqual(['question at 2: Shall I?', 'question at 3: Or not?']);
  });

  it('by a No to its question ends without a word too', async () => {
    const { is, shows, told, turns } = watched();
    is('working', 'waiting');
    turns.typed('n');
    is('working', 'idle');
    shows(NOTHING);
    await seconds(1);
    is('working', 'waiting');
    turns.typed('y');
    is('working');
    await seconds(11);
    is('idle');
    await seconds(1);
    expect(told).toStrictEqual(['stopped at 0', 'nothing at 12']);
  });
});
