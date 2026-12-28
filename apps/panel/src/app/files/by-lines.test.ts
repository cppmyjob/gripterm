import { describe, expect, it } from 'vitest';
import { byLines } from './by-lines';

/** Every change as the text that was there and the text that is there now. */
const changes = (before: string, now: string): readonly string[] => byLines(before, now).map(({ fromA, toA, fromB, toB }) => `${JSON.stringify(before.slice(fromA, toA))} -> ${JSON.stringify(now.slice(fromB, toB))}`);

describe('what differs between two texts', () => {
  it.each<[string, string, string, readonly string[]]>([
    ['nothing', 'a\nb\n', 'a\nb\n', []],
    ['a new line', 'a\nb\n', 'a\nnew\nb\n', ['"" -> "new\\n"']],
    ['a line that is gone', 'a\nold\nb\n', 'a\nb\n', ['"old\\n" -> ""']],
    ['a word in a line', 'one two three\n', 'one 2 three\n', ['"two" -> "2"']],
    ['the last line, which has no end', 'a\nb', 'a\nb\nc', ['"" -> "\\nc"']],
    ['everything', '', 'a\n', ['"" -> "a\\n"']],
  ])('%s', (_what, before, now, expected) => {
    expect(changes(before, now)).toStrictEqual(expected);
  });

  it('a few changes in a long file are a few changes, and not one large one', () => {
    const lines = Array.from({ length: 5000 }, (_, line) => `const value${line} = ${line};`);
    const now = lines.map((line, at) => (at % 1000 === 500 ? `${line} // changed` : line));
    expect(byLines(lines.join('\n'), now.join('\n'))).toHaveLength(5);
  });

  it('what takes too long is one large change', () => {
    // The same lines in two orders.
    const [one, other] = [1, 7919].map((step) => Array.from({ length: 20_000 }, (_, line) => `${(line * step) % 20_000}\n`).join(''));
    expect(byLines(one ?? '', other ?? '', 1).map(({ fromA, toA, fromB, toB }) => [fromA, toA, fromB, toB])).toStrictEqual([[0, one?.length, 0, other?.length]]);
  });

  it('two long texts that have nothing in common do not keep anybody waiting', () => {
    const [one, other] = ['a', 'b'].map((word) => Array.from({ length: 20_000 }, (_, line) => `${word}${line * 7}`).join('\n'));
    const from = performance.now();
    expect(byLines(one ?? '', other ?? '').length).toBeGreaterThan(0);
    expect(performance.now() - from).toBeLessThan(3000);
  });
});
