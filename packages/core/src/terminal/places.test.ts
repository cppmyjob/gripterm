import { describe, expect, it } from 'vitest';
import { NO_PLACES, type Places, withAdded, withDropped, withFound, withoutGone } from './places';

const places = (over: Partial<Places>): Places => ({ ...NO_PLACES, ...over });
const many = (from: number, to: number): readonly string[] => Array.from({ length: to - from + 1 }, (_, step) => `C:\\work\\${from + step}`);

describe('a folder the person adds', () => {
  it('comes to the end, once, however it is written', () => {
    expect(withAdded(withAdded(places({ added: ['C:\\a'] }), 'C:\\b'), 'c:/B')).toStrictEqual(places({ added: ['C:\\a', 'C:\\b'] }));
  });

  it('is theirs from now on, also when it was found, or taken away before', () => {
    expect(withAdded(places({ found: ['C:\\a', 'C:\\b'], dropped: ['C:\\a'] }), 'C:\\a')).toStrictEqual(places({ added: ['C:\\a'], found: ['C:\\b'] }));
  });
});

describe('a folder the person takes away', () => {
  it('goes with everything in it, and does not come back by itself', () => {
    const after = withDropped(places({ added: ['C:\\shop\\src', 'C:\\api'], found: ['C:\\shop'] }), 'C:\\shop');
    expect(after).toStrictEqual(places({ added: ['C:\\api'], dropped: ['C:\\shop'] }));
    expect(withFound(after, ['C:\\shop'])).toBe(after);
    // Nor does a project that lies in it, unless the person wants to see that one.
    expect(withFound(after, ['C:\\shop\\vendor'])).toBe(after);
    expect(withFound(withAdded(after, 'C:\\shop\\vendor'), ['C:\\shop\\vendor']).added).toContain('C:\\shop\\vendor');
  });

  it('is written down once', () => {
    expect(withDropped(places({ dropped: ['C:\\a', 'C:\\b'] }), 'c:/a').dropped).toStrictEqual(['C:\\b', 'c:/a']);
  });
});

describe('folders the agent has named files in', () => {
  it('the last one named stands first', () => {
    expect(withFound(places({ found: ['C:\\a'] }), ['C:\\c', 'C:\\b']).found).toStrictEqual(['C:\\c', 'C:\\b', 'C:\\a']);
  });

  it('nothing changes while all of them are known: the list is written to the disk each time', () => {
    const before = places({ added: ['C:\\x'], found: ['C:\\a', 'C:\\b'] });
    expect(withFound(before, ['C:\\b', 'C:\\x', 'C:\\a'])).toBe(before);
  });

  it('ten are kept, and the one nobody has heard of for the longest time makes room', () => {
    const full = withFound(NO_PLACES, many(1, 10));
    const heard = ['C:\\work\\new', ...many(1, 9)];
    expect(withFound(full, heard).found).toStrictEqual(heard);
    expect(withFound(full, [...heard, 'C:\\work\\10']).found).toStrictEqual(heard);
  });
});

it('a folder that is not there any more is forgotten, unless the person has added it', () => {
  expect(withoutGone(places({ added: ['C:\\a'], found: ['C:\\b', 'C:\\c'] }), 'c:/b')).toStrictEqual(places({ added: ['C:\\a'], found: ['C:\\c'] }));
  const added = places({ added: ['C:\\a'] });
  expect(withoutGone(added, 'C:\\a')).toBe(added);
});
