import { describe, expect, it } from 'vitest';
import { BLOG, SHOP, cardWith, closedCard } from '../testing/board';
import { terminal } from '../testing/pretend-connection';
import { cardsOf, isAt, lanesIn, nameOf, standsOf, withMove } from './cards';

const letter = { kind: 'board', lanes: [SHOP], cards: [cardWith(3, 'shop/code'), closedCard(9, 'shop/plan'), cardWith(1), cardWith(2, 'shop/plan')], canUndo: false } as const;
const numbers = (all: readonly { readonly number: number }[]): readonly number[] => all.map(({ number }) => number);

describe('who has a card', () => {
  it('is everybody in the list who stands alone or first in a group, and who was closed, in the order of the board. Nobody is missing whom the board has not heard of yet', () => {
    const terminals = [terminal(1, undefined, { group: 1 }), terminal(2, undefined, { group: 1 }), terminal(3), terminal(4)];
    expect([numbers(standsOf(terminals, letter)), numbers(standsOf(terminals, null))]).toStrictEqual([[3, 9, 1, 4], [1, 3, 4]]);
  });

  it('a terminal that is in the list has the card of a terminal, although the board says that it is closed: the news of the two come one after the other', () => {
    const [first] = cardsOf(standsOf([terminal(9)], letter), [terminal(9)], letter);
    expect(first).toMatchObject({ number: 9, closed: null, terminal: { name: 'task 9' }, place: 1 });
  });

  it('knows its number in the list, and those below it', () => {
    const terminals = [terminal(3), terminal(1, undefined, { group: 1 }), terminal(2, undefined, { group: 1 })];
    const cards = cardsOf([...standsOf(terminals, letter), { number: 77, at: null, isGone: false, awaits: [] }], terminals, letter);
    expect(cards.map(({ number, place, under, closed }) => [number, place, under.map(({ name }) => name), closed?.name])).toStrictEqual([[3, 1, [], undefined], [9, null, [], 'closed 9'], [1, 2, ['task 2'], undefined]]);
    expect(cards.map(nameOf)).toStrictEqual(['task 3', 'closed 9', 'task 1']);
    expect(cards.map((card) => isAt(card, 'shop', 'plan'))).toStrictEqual([false, true, false]);
  });
});

describe('a card that is put somewhere is there before the program has heard of it', () => {
  const stands = [1, 2, 3].map((number) => ({ number, at: null, isGone: number === 1, awaits: [] }));
  const at = { workflow: 'shop', stage: 'code' };

  it.each([
    [{ number: 1, at }, [1, 2, 3]], [{ number: 1, at, before: 1 }, [1, 2, 3]], [{ number: 1, at, before: 3 }, [2, 1, 3]], [{ number: 3, at, before: 1 }, [3, 1, 2]], [{ number: 1, at, before: null }, [2, 3, 1]], [{ number: 1, at, before: 8 }, [2, 3, 1]],
  ])('%o', (move, order) => {
    const after = withMove(stands, move);
    expect([numbers(after), after.find(({ number }) => number === move.number)]).toStrictEqual([order, { number: move.number, at, isGone: false, awaits: [] }]);
  });

  it('in the column of somebody else: from the one who had it first to this one, and nobody is waited for in that of the person', () => {
    const waits = (...who: readonly string[]): object => ({ number: 1, at, isGone: false, awaits: who.map((one, place) => ({ who: one, forMs: place })) });
    const two = [waits('PM', 'QA')] as Parameters<typeof withMove>[0];
    expect(['PM', 'qa', 'Ann', null, undefined].map((who) => withMove(two, { number: 1, at, who })[0]?.awaits)).toStrictEqual([
      [{ who: 'PM', forMs: 0 }, { who: 'QA', forMs: 1 }], [{ who: 'QA', forMs: 1 }], [{ who: 'Ann', forMs: 0 }, { who: 'QA', forMs: 1 }], [], [{ who: 'PM', forMs: 0 }, { who: 'QA', forMs: 1 }],
    ]);
  });

  it('and one that has gone is not there', () => {
    expect(withMove(stands, { number: 7, at })).toBe(stands);
  });
});

it('the lanes stand as the person has put them, and one that is new comes behind them', () => {
  const NEW = { ...SHOP, id: 'new' };
  expect(lanesIn([NEW, SHOP, BLOG], ['blog', 'gone', 'shop']).map(({ id }) => id)).toStrictEqual(['blog', 'shop', 'new']);
});
