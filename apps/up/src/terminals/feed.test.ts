import type { ScreenPart } from '@gripterm/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Feed, MOST_BEHIND } from './feed';
import type { Picture } from './screen';

const SIZE = { cols: 80, rows: 24 };

/** A screen that gives its picture when the test says so. */
class PretendScreen {
  private readonly _asked: ((picture: Picture) => void)[] = [];

  public get asked(): number {
    return this._asked.length;
  }

  public picture(then: (picture: Picture) => void): void {
    this._asked.push(then);
  }

  public give(text: string): void {
    this._asked.shift()?.({ text, size: SIZE, links: [] });
  }
}

let screen = new PretendScreen();
let sent: ScreenPart[] = [];
let feed = new Feed(screen, () => undefined);
beforeEach(() => {
  vi.useFakeTimers();
  screen = new PretendScreen();
  sent = [];
  feed = new Feed(screen, (part) => { sent.push(part); });
});
afterEach(() => { vi.useRealTimers(); });

const later = (): void => { vi.advanceTimersByTime(50); };
const words = (): readonly string[] => sent.map((part) => (part.kind === 'size' ? `size ${part.size.cols}` : `${part.kind} ${part.text}`));

describe('somebody begins to watch', () => {
  it('gets a picture, and then what came after it was asked for', () => {
    feed.more('early');
    screen.give('picture');
    later();
    expect(words()).toStrictEqual(['whole picture', 'more early']);
  });

  it('goes on with the stream', () => {
    screen.give('picture');
    feed.more('a');
    later();
    feed.more('b');
    later();
    expect(words()).toStrictEqual(['whole picture', 'more a', 'more b']);
  });
});

describe('many small pieces', () => {
  it('the first is sent at once and the rest together', () => {
    screen.give('picture');
    later();
    ['a', 'b', 'c', 'd'].forEach((piece) => { feed.more(piece); });
    expect(words().slice(1)).toStrictEqual(['more a']);
    later();
    expect(words().slice(1)).toStrictEqual(['more a', 'more bcd']);
  });
});

describe('a new size', () => {
  it('comes exactly where it belongs in the stream', () => {
    screen.give('picture');
    later();
    feed.more('a');
    feed.more('b');
    feed.size({ cols: 100, rows: 30 });
    feed.more('c');
    later();
    expect(words().slice(1)).toStrictEqual(['more a', 'more b', 'size 100', 'more c']);
  });

  it('that comes before the picture was taken is told after it', () => {
    feed.size({ cols: 100, rows: 30 });
    screen.give('picture');
    expect(words()).toStrictEqual(['whole picture', 'size 100']);
  });
});

describe('somebody falls behind', () => {
  const flood = 'x'.repeat(MOST_BEHIND + 1);

  it('gets nothing more until it has caught up, and then a new picture', () => {
    screen.give('picture');
    feed.more(flood);
    feed.more('lost in the flood');
    feed.size({ cols: 100, rows: 30 });
    later();
    expect(sent).toHaveLength(2);
    feed.seen(10);
    expect(screen.asked).toBe(0);
    feed.seen(MOST_BEHIND);
    expect(screen.asked).toBe(1);
    screen.give('how it looks now');
    feed.more('and on');
    later();
    expect(words().slice(2)).toStrictEqual(['whole how it looks now', 'more and on']);
  });

  it('a big picture alone does not put anybody behind', () => {
    screen.give(flood);
    feed.more('a');
    later();
    expect(sent).toHaveLength(2);
    expect(screen.asked).toBe(0);
  });

  it('a receipt for more than was sent changes nothing', () => {
    screen.give('picture');
    feed.seen(1_000_000);
    feed.more(flood);
    feed.more('lost');
    later();
    expect(sent).toHaveLength(2);
  });
});

describe('after the watching has ended', () => {
  it('nothing is sent any more, not even a picture that was asked for', () => {
    feed.stop();
    screen.give('picture');
    feed.more('a');
    later();
    expect(sent).toStrictEqual([]);
  });

  it('nor what was waiting for its moment', () => {
    screen.give('picture');
    feed.more('a');
    feed.more('b');
    feed.stop();
    later();
    expect(words()).toStrictEqual(['whole picture', 'more a']);
  });
});
