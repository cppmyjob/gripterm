import { describe, expect, it } from 'vitest';
import { NO_PLACES, type Places, withAdded, withDropped, withFound, withSeen, withoutGone } from './places';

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

describe('a folder that has come by itself', () => {
  const came = withFound(withFound(places({ found: ['C:\\old'] }), ['C:\\a', 'C:\\old']), ['C:\\b', 'C:\\a']);

  it('is news until the person has said that they know, the last one to come first. One from an older list is none', () => {
    expect(came).toStrictEqual({ added: [], found: ['C:\\b', 'C:\\a', 'C:\\old'], dropped: [], unseen: ['C:\\b', 'C:\\a'] });
    expect(withFound(came, ['C:\\a'])).toBe(came);
    expect(withSeen(came)).toStrictEqual({ added: [], found: ['C:\\b', 'C:\\a', 'C:\\old'], dropped: [] });
    expect(withFound(withSeen(came), ['C:\\c']).unseen).toStrictEqual(['C:\\c']);
  });

  it('is none any more when the person has taken it away or added it, and when it is gone or had to make room', () => {
    expect([withDropped(came, 'C:\\a'), withAdded(came, 'c:/a'), withoutGone(came, 'C:\\a')].map(({ unseen }) => unseen)).toStrictEqual([['C:\\b'], ['C:\\b'], ['C:\\b']]);
    expect(withFound(came, many(1, 10)).unseen).toStrictEqual(many(1, 10));
    expect([withDropped(withDropped(came, 'C:\\a'), 'C:\\b'), withSeen(NO_PLACES)].map((one) => 'unseen' in one)).toStrictEqual([false, false]);
  });
});

it('a folder that is not there any more is forgotten, unless the person has added it', () => {
  expect(withoutGone(places({ added: ['C:\\a'], found: ['C:\\b', 'C:\\c'] }), 'c:/b')).toStrictEqual(places({ added: ['C:\\a'], found: ['C:\\c'] }));
  const added = places({ added: ['C:\\a'] });
  expect(withoutGone(added, 'C:\\a')).toBe(added);
});
