import { describe, expect, it } from 'vitest';
import type { Address } from '../terminal/address';
import { type Grouped, backIn, beforeAt, groupOf, isUnder, mainsOf, movedTo, stepFrom, withUnder } from './groups';

/** A list in one line: `1 1a 1b 2 3 3a`. Those with one number stand in one group, and `1` alone with nobody below it has none. */
const NAMES = ['1', '1a', '1b', '2', '3', '3a', '4', '1c'];
const at = (name: string): Address => ({ machine: 'home', number: NAMES.indexOf(name) + 1 });
function listed(names: string): readonly Grouped[] {
  const all = names.split(' ').filter((name) => name !== '');
  return all.map((name) => ({ address: at(name), ...(all.some((other) => other !== name && other.startsWith(name.charAt(0))) || name.length > 1 ? { group: Number(name[0]) } : {}) }));
}
const read = (all: readonly Grouped[] | null): string | null => all?.map(({ address }) => NAMES[address.number - 1]).join(' ') ?? null;
const one = (all: readonly Grouped[], name: string): Grouped => {
  const found = all.find(({ address }) => address.number === at(name).number);
  if (found === undefined) throw new Error(`${name} is not there`);
  return found;
};
const LIST = '1 1a 1b 2 3 3a 4';

describe('a group', () => {
  it('is everybody in it, from the top, and who stands alone is one by itself', () => {
    const all = listed(LIST);
    expect(['1b', '2', '3'].map((name) => read(groupOf(all, one(all, name))))).toStrictEqual(['1 1a 1b', '2', '3 3a']);
  });

  it('belongs to the first in it, whoever that is by now', () => {
    const under = (names: string): readonly string[] => { const all = listed(names); return names.split(' ').filter((name) => isUnder(all, one(all, name))); };
    expect([under(LIST), under('1a 1b 2 3a')]).toStrictEqual([['1a', '1b', '3a'], ['1b']]);
    expect(read(mainsOf(listed(LIST)))).toBe('1 2 3 4');
  });

  it('gets a new one at its end, whoever in it has opened that, and begins with the first', () => {
    const added = (names: string, opener: string): unknown => { const all = listed(names); const after = withUnder(all, one(all, opener), { address: at('1c') }); return [read(after), read(groupOf(after, one(after, '1c')))]; };
    expect([added('1 1a 1b 2', '1a'), added('1 2', '1'), added('2 1', '1')]).toStrictEqual([['1 1a 1b 1c 2', '1 1a 1b 1c'], ['1 1c 2', '1 1c'], ['2 1 1c', '1 1c']]);
  });
});

describe('another place', () => {
  const moved = (name: string, before: string | null, names = LIST): string | null => { const all = listed(names); return read(movedTo(all, one(all, name), before === null ? null : at(before))); };

  it.each<[string, string, string | null, string]>([
    ['the first takes its group along', '1', '4', '2 3 3a 1 1a 1b 4'],
    ['to the end', '1', null, '2 3 3a 4 1 1a 1b'],
    ['up', '3', '1', '3 3a 1 1a 1b 2 4'],
    ['one alone', '4', '2', '1 1a 1b 4 2 3 3a'],
    ['never into the middle of another group, but above it', '2', '3a', '1 1a 1b 2 3 3a 4'],
    ['before itself or somebody of its own group nothing changes', '1', '1b', LIST],
    ['another one goes up in its group', '1b', '1a', '1 1b 1a 2 3 3a 4'],
    ['down to the end of it', '1a', '2', '1 1b 1a 2 3 3a 4'],
    ['and stays where it is before itself', '1a', '1a', LIST],
  ])('%s', (_what, name, before, after) => {
    expect(moved(name, before)).toBe(after);
  });

  it('at the end of the list the end of the last group is the end of the list', () => {
    expect([moved('3a', null, '1 3 3a 4'), moved('1a', null, '2 1 1a 1b')]).toStrictEqual([null, '2 1 1b 1a']);
  });

  it('there is none above the first, in another group, or beside somebody who has gone', () => {
    expect([moved('1b', '1'), moved('1b', '3a'), moved('1b', null), moved('1', '1c'), moved('1b', '1c')]).toStrictEqual([null, null, null, null, null]);
  });
});

describe('a step with the keys', () => {
  const stepped = (name: string, way: 'down' | 'up', names = LIST): string | null => {
    const all = listed(names);
    const step = stepFrom(all, at(name), way);
    return step === null ? null : read(movedTo(all, one(all, name), step.before));
  };

  it.each<[string, string, 'down' | 'up', string | null]>([
    ['the first goes over the whole next group', '2', 'down', '1 1a 1b 3 3a 2 4'],
    ['and over the whole one before', '2', 'up', '2 1 1a 1b 3 3a 4'],
    ['with its own', '1', 'down', '2 1 1a 1b 3 3a 4'],
    ['to the end', '3', 'down', '1 1a 1b 2 4 3 3a'],
    ['another one goes down in its group', '1a', 'down', '1 1b 1a 2 3 3a 4'],
    ['up in its group', '1b', 'up', '1 1b 1a 2 3 3a 4'],
    ['not above the first of it', '1a', 'up', null],
    ['not out of it', '1b', 'down', null],
    ['not over the top', '1', 'up', null],
    ['not over the end', '4', 'down', null],
  ])('%s', (_what, name, way, after) => {
    expect(stepped(name, way)).toBe(after);
  });

  it('goes to the end of the list with the last group, and nowhere from outside of the list', () => {
    expect([stepped('1a', 'down', '2 1 1a 1b'), stepFrom(listed('1 2'), at('4'), 'up')]).toStrictEqual(['2 1 1b 1a', null]);
  });
});

describe('when only some of the list are shown', () => {
  const all = listed(LIST);
  const some = (names: string): readonly Grouped[] => all.filter(({ address }) => names.split(' ').includes(NAMES[address.number - 1] ?? ''));
  const after = (name: string, before: Address | null): string | null => read(movedTo(all, one(all, name), before));

  it.each<[string, string, 'down' | 'up', string, string | null]>([
    ['a step down goes over the next one that is seen', '1', 'down', '1 1a 1b 3 3a 4', '2 3 3a 1 1a 1b 4'], ['to right behind the last one that is seen', '1', 'down', '1 1a 1b 3 3a', '2 3 3a 1 1a 1b 4'], ['up over the one before', '4', 'up', '1 1a 1b 4', '4 1 1a 1b 2 3 3a'],
    ['the last one has no step down, whoever stands below it', '3', 'down', '1 1a 1b 3 3a', null], ['in a group it is the same as always', '1a', 'down', '1 1a 1b 4', '1 1b 1a 2 3 3a 4'],
  ])('%s', (_what, name, way, shown, there) => {
    const step = stepFrom(all, at(name), way, some(shown));
    expect(step === null ? null : after(name, step.before)).toBe(there);
  });

  it.each<[string, string, number, string, string | null]>([
    ['a gap is above the row that follows there', '4', 1, '2 3 3a 4', '1 1a 1b 2 4 3 3a'], ['below the last row it is right behind that one', '1', 5, '1 1a 1b 3 3a', '2 3 3a 1 1a 1b 4'], ['or at the end of the list', '1', 4, '1 1a 1b 4', '2 3 3a 4 1 1a 1b'],
    ['below a group it is the end of that, whoever is seen next', '1a', 3, '1 1a 1b 4', '1 1b 1a 2 3 3a 4'], ['and in the middle of it above the next one there', '1b', 1, '1 1a 1b 4', '1 1b 1a 2 3 3a 4'], ['nobody is seen', '4', 0, '', '1 1a 1b 2 3 3a 4'],
  ])('%s', (_what, name, gap, shown, there) => {
    expect(after(name, beforeAt(all, one(all, name), gap, some(shown)))).toBe(there);
  });
});

describe('who comes back', () => {
  const back = (name: string, below: string, names: string): string | null => read(backIn(listed(names), one(listed(LIST), name), below.split(' ').filter((other) => other !== '').map(at)));

  it.each<[string, string, string, string, string]>([
    ['the first is the first again', '1', '1a 1b 2 3 3a 4', '1a 1b 2 3 3a 4', '1 1a 1b 2 3 3a 4'],
    ['another one where it stood', '1a', '1b 2 3 3a 4', '1 1b 2', '1 1a 1b 2'],
    ['the last of a group to its end, wherever the group is by now', '1b', '2 3 3a 4', '2 3 3a 1 1a', '2 3 3a 1 1a 1b'],
    ['one alone above its neighbour, and never into a group', '2', '3 3a 4', '4 3a 1 1a', '4 2 3a 1 1a'],
    ['to the end when nobody is left who stood below it', '4', '', '1 1a 2', '1 1a 2 4'],
  ])('%s', (_what, name, below, names, after) => {
    expect(back(name, below, names)).toBe(after);
  });

  it('the first is above all of its group, also when those have come back in another order', () => {
    expect(back('1', '1a 1b 2', '2 1b 1a')).toBe('2 1 1b 1a');
  });

  it('above the whole group when its neighbour is not the first there any more', () => {
    expect(back('4', '1b 1a', '2 1a 1b')).toBe('2 4 1a 1b');
  });
});
