import { afterEach, expect, it } from 'vitest';
import { allStandAt, cardWith, layBoard } from '../testing/board';
import { ALT, find, key, lay, openPage, page, root } from '../testing/open-page';
import { terminal } from '../testing/pretend-connection';

let ends = (): void => undefined;
afterEach(() => {
  ends();
  page.destroy();
});

it('an arrow goes by where the cards stand, also while one of them is still on its way there', async () => {
  let isThere = false;
  await openPage();
  await lay([terminal(1), terminal(2)]);
  await layBoard([cardWith(1, 'shop/pr'), cardWith(2, 'shop/plan')]);
  await key('KeyA', ALT);
  // The first one has come down from the top, and is not below the other one yet.
  ends = allStandAt((one) => ({ x: 0, y: one.dataset.card === '1' && isThere ? 500 : one.dataset.card === '2' ? 100 : 0, width: 200, height: 50 }));
  Object.assign(find('g-board'), { getAnimations: () => [{ finish: () => { isThere = true; } }] });
  find('g-card[data-card="1"] .title').focus();
  await key('ArrowUp');
  expect(root().querySelector<HTMLElement>('g-card.on')?.dataset.card).toBe('2');
});
