import { describe, expect, it } from 'vitest';
import { columnsOf, leastWidth, pulled, tracksOf, usualAt } from './widths';

const COLUMNS = columnsOf({ people: ['PM', 'QA'] });

describe('the columns of a lane', () => {
  it('are the stages, that of the person, and one for everybody who takes part. The own one has what the others leave', () => {
    expect(COLUMNS.map(({ name }) => name)).toStrictEqual(['stages', 'own', 'PM', 'QA']);
    expect(tracksOf(COLUMNS, { PM: 200, QA: 5 })).toBe('minmax(104px, 210px) minmax(236px, 1fr) minmax(104px, 200px) minmax(104px, 104px)');
    expect([leastWidth(COLUMNS), leastWidth(columnsOf({ people: [] }))]).toStrictEqual([22 + 14 + 104 + 236 + 104 + 104, 22 + 14 + 104 + 236]);
  });

  it.each<[string, number, number, readonly number[], object]>([
    ['one is wider and the other narrower by as much', 3, 30, [210, 700, 160, 160], { PM: 190, QA: 130 }],
    ['but neither is narrower than somebody can read', 3, 90, [210, 700, 160, 160], { PM: 216, QA: 104 }],
    ['to the left as well', 3, -200, [210, 700, 160, 160], { PM: 104, QA: 216 }],
    ['the own one is not written down: it takes what is left', 1, 50, [210, 700, 160, 160], { stages: 260 }],
    ['and is not pushed together either', 2, -900, [210, 700, 160, 160], { PM: 624 }],
    ['half a pixel is none', 3, 10.4, [210, 700, 160, 160], { PM: 170, QA: 150 }],
    ['before the first one there is no edge', 0, 30, [210, 700, 160, 160], {}],
  ])('at an edge %s', (_what, place, by, was, widths) => {
    expect(pulled(COLUMNS, place, by, was)).toStrictEqual(widths);
  });

  it('both at an edge can be as wide as usual again', () => {
    expect([usualAt(COLUMNS, 1), usualAt(COLUMNS, 3)]).toStrictEqual([{ stages: null }, { PM: null, QA: null }]);
  });
});
