import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ENTER, START, watched } from '../testing/watched-agent';

const seconds = async (count: number): Promise<void> => { await vi.advanceTimersByTimeAsync(count * 1000); };
const REFUSED = { kind: 'nothing', refusal: 'API Error: 529 Overloaded' } as const;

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
  });
});
