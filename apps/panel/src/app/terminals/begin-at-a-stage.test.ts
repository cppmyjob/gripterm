import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cardWith, layBoard, laneWith, stageWith } from '../testing/board';
import { wordsIn } from '../testing/files-page';
import { ALT, find, key, lay, openPage, page, press, program, root, write } from '../testing/open-page';
import { terminal } from '../testing/pretend-connection';

const TEAM = laneWith('Team', [stageWith('Plan', { say: '/plan' }), 'Code']);
beforeEach(async () => {
  await openPage();
  await lay([terminal(1), terminal(2)]);
  await layBoard([cardWith(1, 'team/code'), cardWith(2)], [TEAM]);
  await key('KeyA', ALT);
  program.forget();
});
afterEach(() => { page.destroy(); });
const plus = async (stage: string): Promise<void> => { find(`g-lane [aria-label="New terminal at ${stage}"]`).click(); await page.whenStable(); };
const words = (): HTMLTextAreaElement => find('g-new-terminal textarea') as HTMLTextAreaElement;
const writes = async (text: string): Promise<void> => { words().value = text; words().dispatchEvent(new Event('input', { bubbles: true })); await page.whenStable(); };
const stage = (): string | null => { const one = root().querySelector('g-new-terminal .at'); return one === null ? null : wordsIn(one); };
const start = async (): Promise<void> => { find('g-new-terminal form').dispatchEvent(new SubmitEvent('submit', { cancelable: true })); await new Promise((resolve) => { setTimeout(resolve); }); await page.whenStable(); };
const answers = async (refused: string | null, opened: number | null): Promise<void> => { program.answer(refused, opened); await new Promise((resolve) => { setTimeout(resolve); }); await page.whenStable(); };

describe('a new terminal from the board', () => {
  it('begins with the plus at a stage: the usual form has the stage and its words. Then the person is back on the board, at its card', async () => {
    await plus('Plan');
    expect([root().querySelector('g-board'), stage(), words().value]).toStrictEqual([null, 'At \u201CPlan\u201D of Team \u00D7', '/plan']);
    await write('name', 'coupons');
    await start();
    expect(program.deeds).toStrictEqual([{ kind: 'open', agent: 'first', folder: 'C:\\work\\1', name: 'coupons', words: '/plan', at: { workflow: 'team', stage: 'plan' } }]);
    await lay([terminal(1), terminal(2), terminal(10, { kind: 'starting' })]);
    await layBoard([cardWith(1, 'team/code'), cardWith(2), cardWith(10, 'team/plan')], [TEAM]);
    await answers(null, 10);
    expect([root().querySelector('g-board') !== null, find('g-card.on').dataset.card, document.activeElement?.closest<HTMLElement>('g-card')?.dataset.card]).toStrictEqual([true, '10', '10']);
    // The next one begins nowhere.
    await key('KeyN', ALT);
    expect([stage(), words().value]).toStrictEqual([null, '']);
  });

  it('the words of a stage are no begun message: with Cancel they are gone, and so is the stage', async () => {
    await plus('Plan');
    await press('Cancel');
    expect([root().querySelector('g-board') !== null, root().querySelector('.unsent')]).toStrictEqual([true, null]);
    await key('KeyN', ALT);
    expect([stage(), words().value]).toStrictEqual([null, '']);
    // The same when they have gone on to something else.
    await key('Escape');
    await plus('Plan');
    await key('KeyA', ALT);
    await key('KeyN', ALT);
    expect([stage(), words().value]).toStrictEqual([null, '']);
  });

  it('own words stay when a stage is chosen for them, and are there again with it', async () => {
    await key('KeyN', ALT);
    await writes('Look at the prices');
    await press('Cancel');
    await plus('Plan');
    expect([stage(), words().value]).toStrictEqual(['At \u201CPlan\u201D of Team \u00D7', 'Look at the prices']);
    await press('Cancel');
    await press('not sent');
    expect([stage(), words().value]).toStrictEqual(['At \u201CPlan\u201D of Team \u00D7', 'Look at the prices']);
    find('g-new-terminal .at button').click();
    await page.whenStable();
    expect([stage(), words().value]).toStrictEqual([null, 'Look at the prices']);
  });

  it('can stand nowhere after all. The words of the stage go with that, and come with the next one', async () => {
    await plus('Plan');
    find('g-new-terminal .at button').click();
    await page.whenStable();
    expect([stage(), words().value]).toStrictEqual([null, '']);
    await press('Cancel');
    await plus('Code');
    expect([stage(), words().value]).toStrictEqual(['At \u201CCode\u201D of Team \u00D7', '']);
    await start();
    expect(program.deeds).toMatchObject([{ kind: 'open', at: { workflow: 'team', stage: 'code' } }]);
    await layBoard([cardWith(1), cardWith(2)], [laneWith('Team', ['Plan'])]);
    await answers('This stage is not there any more.', null);
    expect([stage(), find('g-new-terminal [role=alert]').textContent]).toStrictEqual(['Its stage is gone \u00D7', 'This stage is not there any more.']);
  });
});
