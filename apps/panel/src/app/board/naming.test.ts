import type { AwaitedView, CardView } from '@gripterm/protocol';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cardWith, carries, layBoard, laneWith, letsGo, movesTo, standsAt } from '../testing/board';
import { ALT, find, key, lay, openPage, page, program, root } from '../testing/open-page';
import { terminal } from '../testing/pretend-connection';
import { OTHER } from './columns';

const TEAM = laneWith('Team', ['Plan', 'Code', 'PR'], { people: ['PM', 'QA'] });
const BLOG = laneWith('Blog', ['Draft', 'Publish']);
const at = (number: number): { readonly machine: string; readonly number: number } => ({ machine: 'home', number });
const spot = (stage: string): object => ({ workflow: 'team', stage });
const waits = (who: string): readonly AwaitedView[] => [{ who, forMs: 180_000 }];
const away = (number: number, where: string, who: string): CardView => cardWith(number, where, { awaits: waits(who) });
beforeEach(async () => {
  await openPage();
  await lay([terminal(1), terminal(2), terminal(3), terminal(4)]);
});
afterEach(() => { page.destroy(); });
const open = async (...cards: readonly CardView[]): Promise<void> => {
  await layBoard(cards, [TEAM, BLOG]);
  await key('KeyA', ALT);
  program.forget();
};
const answers = async (): Promise<void> => { program.answer(null); await new Promise((resolve) => { setTimeout(resolve); }); await page.whenStable(); };
const calledBy = (who = ''): string => ({ '': 'You', [OTHER]: 'Other' })[who] ?? who;
/** In whose column each card of a stage stands. */
const columns = (stage: string): readonly string[] => [...root().querySelectorAll<HTMLElement>(`g-lane [data-stage="${stage}"] g-card`)].map((one) => `${calledBy(one.closest<HTMLElement>('[data-cell]')?.dataset.cell)}: ${one.dataset.card}`);
const writes = (words: string): void => { (find('g-naming input') as HTMLInputElement).value = words; };
const notes = (): void => { find('g-naming form').dispatchEvent(new SubmitEvent('submit', { cancelable: true })); };
const asksAbout = (): readonly (string | undefined)[] => [...root().querySelectorAll('g-naming')].map((one) => one.closest<HTMLElement>('g-card')?.dataset.card);
const somethingElse = async (number: number): Promise<void> => { find(`g-card[data-card="${number}"] .move`).click(); await page.whenStable(); find('g-menu button', 'something else').click(); await page.whenStable(); };

describe('whom or what a card waits for', () => {
  it('whatever a person writes is a name, also a single sign', async () => {
    await open(cardWith(3, 'team/plan'), away(1, 'team/code', '*'));
    expect(columns('code')).toStrictEqual(['Other: 1']);
    await carries(3, 'code', OTHER);
    await letsGo();
    writes('*');
    notes();
    await answers();
    expect(program.deeds).toStrictEqual([{ kind: 'place', terminal: at(3), at: spot('code'), before: null, who: '*' }]);
  });

  it('over the stage itself it goes there and waits for the same ones as before', async () => {
    await open(away(1, 'team/plan', 'PM'), away(2, 'blog/draft', 'Ann'));
    const lit: (readonly string[])[] = [];
    for (const number of [1, 2]) {
      await carries(number, 'code', 'QA');
      for (const each of root().querySelectorAll('g-lane [data-cell]')) standsAt(each, [500, 0, 200, 100]);
      await movesTo(440);
      expect(root().querySelectorAll('g-board .gap').length).toBe(0);
      lit.push([...root().querySelectorAll<HTMLElement>('g-board [data-cell].hot')].map((one) => calledBy(one.dataset.cell)));
      await letsGo();
      await answers();
    }
    // There is no last column yet where the second one would stand.
    expect(lit).toStrictEqual([['PM'], []]);
    expect(program.deeds).toStrictEqual([1, 2].map((number) => ({ kind: 'place', terminal: at(number), at: spot('code') })));
  });

  it('with the keys no card is given to somebody whom another one was just given to, and what was to be written for that one is not waited for any more', async () => {
    await open(cardWith(3, 'team/plan'), cardWith(4, 'team/plan'), away(1, 'team/code', 'release 2'));
    const down = async (): Promise<void> => {
      find('g-card[data-card="4"] .title').focus();
      await key('ArrowDown', { shiftKey: true });
      document.activeElement?.dispatchEvent(new KeyboardEvent('keyup', { key: 'Shift', bubbles: true }));
      await page.whenStable();
    };
    const FOUR = { kind: 'place', terminal: at(4), at: spot('code') };
    await carries(3, 'code', OTHER);
    await letsGo();
    writes('rel');
    await down();
    expect([program.deeds, columns('plan'), columns('code'), root().querySelector('g-naming')]).toStrictEqual([[FOUR], ['You: 3'], ['You: 4', 'Other: 1'], null]);
    await answers();
    // The program has not answered yet where the other one goes.
    await carries(3, 'code', 'PM');
    await letsGo();
    await down();
    expect(program.deeds.slice(1)).toStrictEqual([{ kind: 'place', terminal: at(3), at: spot('code'), before: null, who: 'PM' }, FOUR]);
  });

  it('one card at a time is asked about, and the one before is where it was', async () => {
    await open(cardWith(3, 'team/plan'), cardWith(4, 'team/plan'), away(1, 'team/code', 'release 2'));
    await carries(3, 'code', OTHER);
    await letsGo();
    writes('rel');
    await somethingElse(4);
    expect([columns('plan'), columns('code'), asksAbout()]).toStrictEqual([['You: 3', 'You: 4'], ['Other: 1'], ['4']]);
    // What comes of the first one says nothing about the next.
    writes('the night');
    notes();
    await somethingElse(3);
    await answers();
    expect([program.deeds, asksAbout()]).toStrictEqual([[{ kind: 'wait-for', terminal: at(4), who: 'the night', isOver: false }], ['3']]);
  });
});
