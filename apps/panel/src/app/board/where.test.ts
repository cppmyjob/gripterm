import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { standsAt } from '../testing/board';
import { neighbour, targetAt } from './where';

/** A lane with two stages, and below it those in no workflow. */
const PAGE = `
  <section data-lane="shop">
    <div data-stage="plan"><ul data-cell="" id="plan"><li data-card="1"></li><li data-card="2"></li><li data-card="3"></li></ul></div>
    <div data-stage="code"><ul data-cell="" id="code"></ul></div>
  </section>
  <section data-lane="" id="loose"><ul data-cell=""></ul></section>
  <section data-lane="broken" id="broken"></section>
  <p id="beside"></p>`;
let place: HTMLElement;
const one = (selector: string): HTMLElement => { const found = place.querySelector<HTMLElement>(selector); if (found === null) throw new Error(selector); return found; };
/** What the browser would find there. */
let under: Element | null = null;
beforeEach(() => {
  place = document.createElement('div');
  place.innerHTML = PAGE;
  document.body.append(place);
  Object.assign(document, { elementFromPoint: () => under });
  standsAt(one('[data-stage=plan]'), [0, 0, 500, 120]);
  standsAt(one('[data-stage=code]'), [0, 120, 500, 40]);
  standsAt(one('#plan'), [100, 0, 400, 120]);
  // Two beside each other, and one below.
  standsAt(one('[data-card="1"]'), [110, 10, 180, 40]);
  standsAt(one('[data-card="2"]'), [300, 10, 180, 40]);
  standsAt(one('[data-card="3"]'), [110, 60, 180, 40]);
});
afterEach(() => { place.remove(); });

const at = (x: number, y: number, selector = '#plan', carried = 9): unknown => { under = one(selector); const target = targetAt(document, { x, y }, carried); return target === null ? null : [target.at?.stage ?? null, target.before, target.gap === null ? null : [target.gap.left, target.gap.top, target.gap.width, target.gap.height]]; };

describe('where a carried card would go', () => {
  it('before the first card whose middle lies further on, in the line of the mouse or below it. A line stands there upright', () => {
    expect([at(120, 20), at(250, 20), at(470, 20), at(120, 65), at(400, 90)]).toStrictEqual([['plan', 1, [104, 10, 3, 40]], ['plan', 2, [294, 10, 3, 40]], ['plan', 3, [104, 60, 3, 40]], ['plan', 3, [104, 60, 3, 40]], ['plan', null, [292, 60, 3, 40]]]);
  });

  it('no card stands in its own way', () => {
    expect([at(120, 20, '#plan', 1), at(470, 20, '#plan', 3)]).toStrictEqual([['plan', 2, [294, 10, 3, 40]], ['plan', null, [482, 10, 3, 40]]]);
  });

  it('where two do not fit beside each other the line lies between them', () => {
    standsAt(one('#plan'), [100, 0, 200, 120]);
    expect([at(120, 20), at(280, 40), at(120, 100)]).toStrictEqual([['plan', 1, [110, 5, 180, 3]], ['plan', 3, [110, 55, 180, 3]], ['plan', null, [110, 102, 180, 3]]]);
  });

  it('and into the column that lies there, beside the others or below them. Nobody aims so well: a bit beside it the next one counts, and over the stage nobody else is given the turn', () => {
    const code = one('[data-stage=code]');
    code.insertAdjacentHTML('beforeend', '<ul data-cell="PM" id="pm"></ul><ul data-cell="QA" id="qa"></ul>');
    const who = (x: number, y: number): unknown => { under = one('#code'); return targetAt(document, { x, y }, 9)?.who; };
    for (const [id, box] of [['#code', [100, 120, 200, 40]], ['#pm', [310, 120, 90, 40]], ['#qa', [400, 120, 100, 40]]] as const) standsAt(one(id), box);
    expect([who(150, 130), who(310, 130), who(499, 130), who(303, 130), who(307, 130), who(700, 130), who(350, 900)]).toStrictEqual([null, 'PM', 'QA', null, 'PM', 'QA', 'PM']);
    expect(targetAt(document, { x: 99, y: 130 }, 9)).toStrictEqual({ at: { workflow: 'shop', stage: 'code' }, gap: null });
    for (const [id, box] of [['#code', [100, 120, 200, 10]], ['#pm', [100, 130, 200, 10]], ['#qa', [100, 140, 200, 10]]] as const) standsAt(one(id), box);
    expect([who(150, 125), who(150, 135), who(150, 145), who(20, 135)]).toStrictEqual([null, 'PM', 'QA', undefined]);
    // In no workflow nobody has a column.
    under = one('#loose');
    expect(targetAt(document, { x: 10, y: 300 }, 9)).toStrictEqual({ at: null, before: null, gap: null });
  });

  it('to an empty stage, to the last one from below, and into no workflow', () => {
    expect([at(10, 130), at(10, 900, '[data-lane=shop]'), at(10, 300, '#loose')]).toStrictEqual([['code', null, null], ['code', null, null], [null, null, null]]);
  });

  it('nowhere beside the lanes, and into none that nobody can read', () => {
    expect([at(5, 5, '#beside'), at(5, 5, '#broken')]).toStrictEqual([null, null]);
    under = null;
    expect(targetAt(document, { x: 0, y: 0 }, 1)).toBeNull();
  });
});

it('no arrow leads anywhere when there is no card on that way, and one that is none leads nowhere', () => {
  const cards = [...place.querySelectorAll<HTMLElement>('[data-card]')];
  const from = one('[data-card="1"]');
  expect(['ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'Home'].map((key) => neighbour(cards, from, key)?.dataset.card)).toStrictEqual([undefined, undefined, '3', '2', undefined]);
  expect([neighbour(cards, undefined, 'ArrowUp')?.dataset.card, neighbour([], undefined, 'ArrowUp')]).toStrictEqual(['1', undefined]);
});
