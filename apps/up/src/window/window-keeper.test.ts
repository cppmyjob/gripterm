import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WindowKeeper } from './window-keeper';

let opened: { readonly end: (code: number | null) => void; closed: boolean }[] = [];
let happened: string[] = [];
let keeper = new WindowKeeper({ open: () => ({ onEnd: () => undefined, close: () => undefined }), closed: () => undefined, failed: () => undefined });
beforeEach(() => {
  vi.useFakeTimers();
  opened = [];
  happened = [];
  keeper = new WindowKeeper({
    open: () => {
      let end = (_code: number | null): void => undefined;
      const window = { end: (code: number | null): void => { end(code); }, closed: false };
      opened.push(window);
      return { onEnd: (listener) => { end = listener; }, close: () => { window.closed = true; } };
    },
    closed: () => { happened.push('closed'); },
    failed: (why) => { happened.push(why); },
  });
  keeper.start();
});
afterEach(() => { vi.useRealTimers(); });

describe('the window ends', () => {
  it('because the person closed it', () => {
    keeper.connected();
    opened[0]?.end(0);
    expect([happened, opened.length]).toStrictEqual([['closed'], 1]);
  });

  it('before its page ever came: it did not open at all, whatever its code says', () => {
    opened[0]?.end(0);
    expect([happened, opened.length]).toStrictEqual([['The window did not open.'], 1]);
  });

  it('because the browser has fallen: another one opens, and the agents go on', () => {
    keeper.connected();
    opened[0]?.end(3221225477);
    expect([happened, opened.length]).toStrictEqual([[], 2]);
    opened[1]?.end(0);
    expect(happened).toStrictEqual(['closed']);
  });

  it('for the fourth time within a minute: something is wrong for good', () => {
    keeper.connected();
    [0, 1, 2, 3].forEach((time) => { opened[time]?.end(1); });
    expect([happened, opened.length]).toStrictEqual([['The window falls again and again.'], 4]);
  });

  it('now and then over a long time: that is not again and again', () => {
    keeper.connected();
    for (let time = 0; time < 10; time += 1) {
      opened[time]?.end(null);
      vi.advanceTimersByTime(30_000);
    }
    expect([happened, opened.length]).toStrictEqual([[], 11]);
  });
});

describe('when the program ends', () => {
  it('the window is closed, and its end means nothing any more', () => {
    keeper.connected();
    keeper.close();
    opened[0]?.end(1);
    expect(opened[0]?.closed).toBe(true);
    expect([happened, opened.length]).toStrictEqual([[], 1]);
  });
});

describe('somebody asks for the window again', () => {
  it('the old one goes away without a word and a new one opens', () => {
    keeper.connected();
    keeper.again();
    opened[0]?.end(0);
    expect(opened[0]?.closed).toBe(true);
    expect([happened, opened.length]).toStrictEqual([[], 2]);
  });
});
