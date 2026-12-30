import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ENTER, ESC, START, watched } from '../testing/watched-agent';

const seconds = async (count: number): Promise<void> => { await vi.advanceTimersByTimeAsync(count * 1000); };
const REFUSED = { kind: 'refused', words: 'API Error: 529 Overloaded', below: 'go on' } as const;

beforeEach(() => { vi.useFakeTimers({ now: START }); });
afterEach(() => { vi.useRealTimers(); });

describe('the end of a turn whose service has refused', () => {
  it('is told with what the program says about it, once, also when that is drawn later or has left the screen again', async () => {
    const { is, shows, told } = watched();
    is('working', 'idle');
    await seconds(1);
    for (const said of [REFUSED, REFUSED, null, REFUSED]) { shows(said); await seconds(0.5); }
    expect(told).toStrictEqual(['nothing at 0', 'nothing at 0: API Error: 529 Overloaded']);
    await seconds(9);
    expect(told.slice(2)).toStrictEqual(['silent at 0: API Error: 529 Overloaded']);
  });

  it('is told so too when the person has said No a moment ago, and it looked at first as if they had stopped it', async () => {
    const { is, shows, told, turns } = watched();
    is('working', 'waiting');
    turns.typed('n');
    is('idle');
    await seconds(3);
    turns.typed(ENTER);
    is('working', 'idle');
    await seconds(1);
    shows(REFUSED);
    await seconds(1);
    expect(told).toStrictEqual(['stopped at 0', 'answered', 'stopped at 3', 'nothing at 3: API Error: 529 Overloaded']);
    // Then it is certain once more that there was nothing else.
    await seconds(9);
    expect(told.slice(4)).toStrictEqual(['silent at 3: API Error: 529 Overloaded']);
  });

  it('is told again when Gripterm itself has begun the turn: it looks like the last one, and is a new one', async () => {
    const { is, shows, told, turns } = watched();
    is('working', 'idle');
    shows(REFUSED);
    await seconds(9);
    turns.called();
    is('working', 'idle');
    await seconds(1);
    expect(told.at(-1)).toBe('nothing at 9: API Error: 529 Overloaded');
    // Much later it has begun one by itself.
    await seconds(9);
    is('working', 'idle');
    await seconds(1);
    expect(told.at(-1)).toBe('nothing at 19');
  });

  it('is not told again as long as the same still stands there: after a turn the person has stopped, one that has begun by itself, or in a conversation that has ended so before. The same words below something else are another one', async () => {
    const { is, shows, told, turns } = watched();
    is('idle');
    shows(REFUSED);
    await seconds(1);
    is('working', 'idle');
    await seconds(9);
    expect(told).toStrictEqual(['nothing at 1', 'silent at 1']);
    turns.typed(ENTER);
    is('working');
    turns.typed(ESC);
    is('idle');
    await seconds(9);
    expect(told.slice(2)).toStrictEqual(['answered', 'stopped at 10']);
    // The person tries again, and it is refused again.
    turns.typed(ENTER);
    is('working', 'idle');
    shows({ ...REFUSED, below: 'try it again' });
    await seconds(1);
    expect(told.slice(4)).toStrictEqual(['answered', 'nothing at 19: API Error: 529 Overloaded']);
    // And once more by itself.
    await seconds(20);
    is('working', 'idle');
    shows({ ...REFUSED, below: 'API Error: 529 Overloaded' });
    await seconds(1);
    expect(told.at(-1)).toBe('nothing at 40: API Error: 529 Overloaded');
  });
});
