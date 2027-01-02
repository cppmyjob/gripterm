import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ENTER, ESC, NOTHING, START, answer, watched } from '../testing/watched-agent';

const seconds = async (count: number): Promise<void> => { await vi.advanceTimersByTimeAsync(count * 1000); };

beforeEach(() => { vi.useFakeTimers({ now: START }); });
afterEach(() => { vi.useRealTimers(); });

describe('a turn without words', () => {
  it('is certain when none were drawn within five seconds, on a screen that shows how it has ended', async () => {
    const { is, told } = watched();
    is('working', 'idle');
    await seconds(4.9);
    expect(told).toStrictEqual(['nothing at 0']);
    await seconds(9);
    expect(told).toStrictEqual(['nothing at 0', 'silent at 0']);
  });

  it('is not certain below something else of its program. That is told too, once, and no more when the person has stopped it where they could see it', async () => {
    const { is, shows, told, turns } = watched();
    is('working', 'idle');
    await seconds(2);
    shows(null);
    await seconds(2.9);
    expect(told).toStrictEqual(['nothing at 0']);
    await seconds(9);
    expect(told).toStrictEqual(['nothing at 0', 'nothing at 0, covered']);
    is('working');
    turns.typed(ESC);
    shows({ kind: 'scrolled' });
    is('idle');
    await seconds(9);
    shows(null);
    await seconds(9);
    expect(told.slice(2)).toStrictEqual(['stopped at 13.9']);
  });

  it('stays certain when the person scrolls up and down again', async () => {
    const { is, shows, told } = watched();
    is('working', 'idle');
    await seconds(9);
    for (const said of [null, NOTHING, null]) { shows(said); await seconds(1); }
    expect(told).toStrictEqual(['nothing at 0', 'silent at 0']);
  });

  it('is certain only when that is to be seen again, and words that come still later are read', async () => {
    const { is, shows, told } = watched();
    is('working', 'idle');
    shows(null);
    await seconds(9);
    expect(told).toStrictEqual(['nothing at 0', 'nothing at 0, covered']);
    shows(NOTHING);
    await seconds(1);
    shows(answer('It is done.'));
    await seconds(1);
    expect(told.slice(2)).toStrictEqual(['silent at 0', 'words at 0: It is done.']);
  });

  it('is certain too when it has begun by itself and the answer before still stands there', async () => {
    const { is, shows, told, turns } = watched();
    is('idle');
    turns.typed(ENTER);
    is('working', 'idle');
    shows(answer('It is done.'));
    await seconds(6);
    is('working', 'idle');
    shows(answer('It is done.'));
    await seconds(9);
    expect(told.slice(1)).toStrictEqual(['words at 0: It is done.', 'nothing at 6', 'silent at 6']);
  });

  it('is none when the person has stopped it, or when the next one has begun', async () => {
    const { is, told, turns } = watched();
    is('working');
    turns.typed(ESC);
    is('idle');
    await seconds(9);
    is('working', 'idle');
    await seconds(3);
    is('working');
    await seconds(9);
    is('idle');
    await seconds(9);
    expect(told).toStrictEqual(['stopped at 0', 'nothing at 9', 'nothing at 21', 'silent at 21']);
  });
});
