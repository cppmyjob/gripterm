import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CardView, TaskView } from '@gripterm/protocol';
import { cardWith, closedCard, laneWith, layBoard, stageWith } from '../testing/board';
import { tell, wordsIn } from '../testing/files-page';
import { ALT, find, inFront, key, lay, openPage, page, press, program, root, write } from '../testing/open-page';
import { terminal } from '../testing/pretend-connection';

const at = (number: number): { readonly machine: string; readonly number: number } => ({ machine: 'home', number });
const TEAM = laneWith('Team', [stageWith('Plan', { say: '/propose {name}' }), 'Code'], { people: ['PM'] });
const PLAN = { workflow: 'team', stage: 'plan' };
/** One that nobody has begun with yet. */
const task = (number: number, where: string, begins: string, over: Partial<CardView> = {}): CardView => ({ ...closedCard(number, where, { name: `SHOP-${number}`, begins }), ...over });
const PUT: TaskView = { name: 'SHOP-9', agent: 'second', folder: 'C:\\shop', works: null, words: null };
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'Date'] });
  await openPage();
  await lay([terminal(1), terminal(2)]);
  await layBoard([cardWith(1, 'team/code'), cardWith(2), task(9, 'team/plan', '/propose SHOP-9')], [TEAM]);
  await key('KeyA', ALT);
  program.forget();
});
afterEach(() => {
  page.destroy();
  vi.useRealTimers();
});

const card = (number: number): HTMLElement => find(`g-board g-card[data-card="${number}"]`);
const presses = async (any: HTMLElement): Promise<void> => { any.click(); await page.whenStable(); };
const does = async (refused: string | null = null, opened: number | null = null): Promise<void> => { program.answer(refused, opened); await new Promise((resolve) => { setTimeout(resolve); }); await page.whenStable(); };
const note = (): string | null => { const shown = root().querySelector('g-note .note'); return shown === null ? null : wordsIn(shown); };
const field = (name: string): string => (find(`g-new-terminal [name=${name}]`) as HTMLInputElement).value;
const writes = async (words: string): Promise<void> => { const area = find('g-new-terminal textarea') as HTMLTextAreaElement; area.value = words; area.dispatchEvent(new Event('input', { bubbles: true })); await page.whenStable(); };
const buttons = (): readonly string[] => [...root().querySelectorAll('g-new-terminal form > footer button')].map(wordsIn);
/** The form with everything that was put down for this one. */
const opens = async (number = 9, over: Partial<TaskView> = {}): Promise<void> => { await presses(find(`g-card[data-card="${number}"] .title`)); await tell('task', { ...PUT, name: `SHOP-${number}`, ...over }); };
const plus = async (): Promise<void> => { await presses(find('g-lane [aria-label="New terminal at Plan"]')); };
const LATER = 'Put it on the board for later';

describe('a piece of work for later on the board', () => {
  it('says so and what its agent would hear first. It calls nobody, is no terminal, and is no closed one either', async () => {
    await layBoard([cardWith(1, 'team/code'), task(9, 'team/plan', '/propose SHOP-9'), task(8, 'team/plan', ''), closedCard(7, 'team/plan')], [TEAM]);
    expect([9, 8].map((number) => wordsIn(card(number)))).toStrictEqual(['SHOP-9 First Agent for later Start Move /propose SHOP-9', 'SHOP-8 First Agent for later Start Move']);
    expect([card(9).className.split(' ').filter((name) => ['closed', 'later'].includes(name)), wordsIn(find('g-lane header p')), card(9).querySelector('.title')?.getAttribute('aria-label')]).toStrictEqual([['closed', 'later'], '1 terminal, 1 closed', 'SHOP-9, for later, at Plan']);
    // With somebody else it is small, and never behind the line for old cards.
    await layBoard([...[3, 4, 5, 6].map((number) => closedCard(number, 'team/plan', { forMs: number })), task(9, 'team/plan', 'x', { awaits: [{ who: 'PM', forMs: 1 }] }), task(8, 'team/plan', '', { closed: { name: 'old', agent: 'first', note: null, forMs: 99_000, isLost: false, begins: '' } })], [TEAM]);
    expect([wordsIn(card(9)), root().querySelector('g-card[data-card="8"]') !== null, wordsIn(find('g-lane .old'))]).toStrictEqual(['SHOP-9 x now \u00D7 for later \u22EF', true, '1 more closed']);
  });

  it('begins with a press on "Start", and the person is in its terminal', async () => {
    await presses(find('g-card[data-card="9"] button', 'Start'));
    expect(program.deeds).toStrictEqual([{ kind: 'go-on', terminal: at(9), fresh: false }]);
    await lay([terminal(1), terminal(2), terminal(10, { kind: 'starting' })]);
    await does(null, 10);
    expect([root().querySelector('g-board'), inFront()]).toStrictEqual([null, 'task 10']);
  });

  it('can be begun with, be put into no workflow and be taken off the board by its menu. It is not done', async () => {
    await presses(find('g-card[data-card="9"] .move'));
    const all = [...root().querySelectorAll<HTMLElement>('g-menu button')];
    expect(all.map(wordsIn).slice(-3)).toStrictEqual(['Start', 'In no workflow', 'Take it off the board']);
    all.at(-2)?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }));
    await presses(find('g-menu button', 'In no workflow'));
    // It is there at once.
    expect([program.deeds, card(9).closest<HTMLElement>('[data-lane]')?.dataset.lane]).toStrictEqual([[{ kind: 'place', terminal: at(9), at: null }], '']);
    await does();
    for (const words of ['Start', 'Take it off the board']) {
      await presses(find('g-card[data-card="9"] .move'));
      await presses(find('g-menu button', words));
    }
    expect(program.deeds.slice(1)).toStrictEqual([{ kind: 'go-on', terminal: at(9), fresh: false }, { kind: 'take-off', terminal: at(9) }]);
  });
});

describe('the form of a new terminal', () => {
  it('puts it on the board for later: with a name, and with the own words of the person only when there are any. Then the card is outlined there', async () => {
    await plus();
    expect(buttons()).toStrictEqual(['Start', LATER, 'Cancel Esc']);
    await press(LATER);
    await does('Give it a name first.');
    expect(find('g-new-terminal [role=alert]').textContent).toBe('Give it a name first.');
    await write('name', 'SHOP-120 two coupons');
    await press(LATER);
    expect(program.deeds.at(-1)).toStrictEqual({ kind: 'put-down', name: 'SHOP-120 two coupons', agent: 'first', folder: 'C:\\work\\1', at: PLAN });
    await layBoard([cardWith(1, 'team/code'), cardWith(2), task(9, 'team/plan', 'x'), task(10, 'team/plan', '/propose SHOP-120 two coupons')], [TEAM], true);
    await does();
    expect([root().querySelector('g-new-terminal'), note(), find('g-card.on').dataset.card]).toStrictEqual([null, 'SHOP-120 two coupons is on the board for later Undo Alt+Z', '10']);
    await plus();
    expect(field('name')).toBe('');
    await write('name', 'x');
    await writes('look at the coupons');
    await press(LATER);
    expect(program.deeds.at(-1)).toMatchObject({ words: 'look at the coupons' });
    // They have gone on to something else, and it is there all the same.
    await key('Digit1', ALT);
    await does();
    expect(note()).toBe('x is on the board for later Undo Alt+Z');
  });

  it('has no such button for an earlier conversation, and for one that is to stand below another', async () => {
    await key('KeyN', ALT);
    await presses(find('g-new-terminal input[name=under]'));
    expect(buttons()).toStrictEqual(['Start', 'Cancel Esc']);
    await presses(find('g-new-terminal input[name=under]'));
    expect(buttons()).toStrictEqual(['Start', LATER, 'Cancel Esc']);
  });
});

describe('a press on a piece of work for later', () => {
  it('opens the form with what was put down. Start begins with that card, and what was begun for another terminal is there again', async () => {
    await key('KeyN', ALT);
    await write('name', 'mine');
    await writes('half a word');
    await key('KeyA', ALT);
    await opens(9, { works: { model: null, effort: 'high' } });
    expect([program.questions('task'), find('#new').textContent, find('g-new-terminal .at').textContent.trim().slice(0, 17), field('name'), field('folder'), field('words'), buttons()]).toStrictEqual([[{ kind: 'task', number: 9 }], 'For later', 'At \u201CPlan\u201D of Team', 'SHOP-9', 'C:\\shop', '/propose SHOP-9', ['Start', 'Put it back on the board', 'Cancel Esc']]);
    await press('Start');
    await new Promise((resolve) => { setTimeout(resolve); });
    expect(program.deeds.at(-1)).toStrictEqual({ kind: 'open', agent: 'second', folder: 'C:\\shop', name: 'SHOP-9', card: at(9), works: { model: null, effort: 'high' }, words: '/propose SHOP-9', at: PLAN });
    await lay([terminal(1), terminal(2), terminal(10, { kind: 'starting' })]);
    await layBoard([cardWith(1, 'team/code'), cardWith(2), cardWith(10, 'team/plan')], [TEAM]);
    await does(null, 10);
    await key('KeyN', ALT);
    expect([find('#new').textContent, field('name'), field('words')]).toStrictEqual(['New terminal', 'mine', 'half a word']);
  });

  it('can be put back with something else, which is the same card. With Escape it stays as it was', async () => {
    await opens();
    await write('name', 'two coupons');
    expect(field('words')).toBe('/propose two coupons');
    await press('Put it back on the board');
    expect(program.deeds).toStrictEqual([{ kind: 'put-down', name: 'two coupons', agent: 'second', folder: 'C:\\shop', at: PLAN, card: at(9) }]);
    await does();
    expect([note(), find('g-card.on').dataset.card]).toStrictEqual(['two coupons is on the board for later Undo Alt+Z', '9']);
    program.forget();
    await opens();
    await writes('something else');
    await key('Escape');
    expect([program.deeds, root().querySelector('g-board') !== null]).toStrictEqual([[], true]);
    await opens(9, { words: 'my own words' });
    expect(field('words')).toBe('my own words');
  });

  it('is put down with what the person has written when they go somewhere else, and not when they have changed nothing', async () => {
    await opens();
    await key('KeyA', ALT);
    expect(program.deeds).toStrictEqual([]);
    await opens(9, { words: 'my own words' });
    await writes('my other words');
    await key('Digit1', ALT);
    expect(program.deeds).toStrictEqual([{ kind: 'put-down', name: 'SHOP-9', agent: 'second', folder: 'C:\\shop', words: 'my other words', at: PLAN, card: at(9) }]);
    await does();
    expect([note(), root().querySelector('.unsent')]).toStrictEqual(['SHOP-9 is on the board for later Undo Alt+Z', null]);
  });

  it('makes way for a new terminal: what was changed in it is on its card, and the next words are for the new one', async () => {
    await opens();
    await write('name', 'two coupons');
    await key('KeyN', ALT);
    expect([find('#new').textContent, field('name'), program.deeds]).toStrictEqual(['New terminal', '', [{ kind: 'put-down', name: 'two coupons', agent: 'second', folder: 'C:\\shop', at: PLAN, card: at(9) }]]);
    await does();
    await key('KeyA', ALT);
    await opens(9, { words: 'my own words' });
    program.forget();
    await press('New terminal');
    expect([find('#new').textContent, field('words'), program.deeds]).toStrictEqual(['New terminal', '', []]);
  });

  it('holds the window open when something in it was changed, and not when it was only looked at', async () => {
    const closes = (): boolean => window.dispatchEvent(new Event('beforeunload', { cancelable: true }));
    await opens();
    const before = closes();
    await write('name', 'two coupons');
    expect([before, closes()]).toStrictEqual([true, false]);
  });

  it('says why when nobody finds it any more', async () => {
    await presses(find('g-card[data-card="9"] .title'));
    await tell('task', 'This card is not there any more.');
    expect([root().querySelector('g-new-terminal'), note()]).toStrictEqual([null, 'This card is not there any more.']);
  });
});
