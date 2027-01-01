import type { CardView, TerminalView } from '@gripterm/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cardWith, closedCard, layBoard, laneWith, stageWith } from '../testing/board';
import { wordsIn } from '../testing/files-page';
import { ALT, find, inFront, key, lay, openPage, page, press, program, root } from '../testing/open-page';
import { terminal } from '../testing/pretend-connection';

const TEAM = laneWith('Team', [stageWith('Plan', { say: '/plan' }), 'Code', stageWith('Review', { say: '/review-code' })], { people: ['PM'] });
const at = (number: number): { readonly machine: string; readonly number: number } => ({ machine: 'home', number });
const offered = (number: number, stage: string): CardView => cardWith(number, `team/${stage}`, { offers: true });
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'Date'] });
  await openPage();
});
afterEach(() => {
  page.destroy();
  vi.useRealTimers();
});
const open = async (terminals: readonly TerminalView[], ...cards: readonly CardView[]): Promise<void> => {
  await lay(terminals);
  await layBoard(cards, [TEAM]);
  await key('KeyA', ALT);
  program.forget();
};
const offer = (number: number): HTMLElement | null => root().querySelector(`g-board [data-lane] [data-card="${number}"] g-offer`);
const field = (number: number): HTMLInputElement => find(`[data-lane] #tell-${number}`) as HTMLInputElement;
const send = (number: number): HTMLButtonElement => find(`[data-lane] [data-card="${number}"] g-offer .main`) as HTMLButtonElement;
const writes = async (number: number, words: string): Promise<void> => { field(number).value = words; field(number).dispatchEvent(new Event('input', { bubbles: true })); await page.whenStable(); };
const submits = async (number: number): Promise<void> => { offer(number)?.querySelector('form')?.dispatchEvent(new SubmitEvent('submit', { cancelable: true })); await page.whenStable(); };
const answers = async (refused: string | null = null): Promise<void> => { program.answer(refused); await new Promise((resolve) => { setTimeout(resolve); }); await page.whenStable(); };
const put = (number: number, text: string): object => ({ kind: 'put', terminal: at(number), text, send: true });
const says = (number: number): string | null => offer(number)?.querySelector('[role=status]')?.textContent ?? null;

describe('the words of a stage', () => {
  it('are offered in the card, and go to the agent when the person presses, as they have written them', async () => {
    await open([terminal(1), terminal(2)], offered(1, 'plan'), cardWith(2, 'team/plan'));
    expect([wordsIn(offer(1) ?? root()), field(1).value, offer(2), program.deeds]).toStrictEqual(['Tell the agent? Send Not now', '/plan', null, []]);
    await writes(1, '/plan the coupons ');
    await submits(1);
    expect([program.deeds, wordsIn(send(1)), send(1).disabled]).toStrictEqual([[put(1, '/plan the coupons')], 'Sending\u2026', true]);
    await submits(1);
    await answers();
    await layBoard([cardWith(1, 'team/plan'), cardWith(2, 'team/plan')], [TEAM]);
    expect([offer(1), program.deeds.length, root().querySelector('g-board') !== null]).toStrictEqual([null, 1, true]);
  });

  it('wait as long as the agent hears nothing, and say why', async () => {
    const all = (['working', 'waiting', 'starting', 'unclear', 'stopped', 'background'] as const).map((kind, place) => terminal(place + 1, (kind === 'waiting' ? { kind, about: null } : kind === 'stopped' ? { kind, code: 0, why: null } : { kind })));
    await open(all, ...all.map(({ address }) => offered(address.number, 'plan')));
    expect(all.map(({ address: { number } }) => [send(number).disabled, says(number)])).toStrictEqual([
      [true, 'Its turn goes on. Send this when it is over.'], [true, 'It asks something first.'], [true, 'It is only starting.'], [true, 'Nobody can say what it does now. Have a look at its terminal.'], [true, 'Nothing runs there. Start it again first.'], [false, null],
    ]);
    await submits(1);
    await writes(6, '  ');
    expect([send(6).disabled, program.deeds]).toStrictEqual([true, []]);
  });

  it('are still there when they have not come to the agent, and it is said why. They can be sent again', async () => {
    await open([terminal(1)], offered(1, 'plan'));
    send(1).click();
    await answers('Something is begun in the line of the agent already.');
    expect([says(1), send(1).disabled]).toStrictEqual(['Something is begun in the line of the agent already.', false]);
    await submits(1);
    await answers();
    expect(says(1)).toBeNull();
    // An agent throws a command away that it does not know.
    await vi.advanceTimersByTimeAsync(8000);
    await page.whenStable();
    expect([says(1), program.deeds.length]).toStrictEqual(['Its agent has not begun to work on that. Have a look at its terminal.', 2]);
  });

  it('an agent that knows no such command has thrown them away. They are offered once more, whether they came from a card or from the form, and it is said why', async () => {
    const WHY = (command: string): string => `Its agent knows no command ${command}. Change the words, or add the command there.`;
    const thrown = (number: number, words: string | null, time = 1): TerminalView => terminal(number, { kind: 'idle' }, { unknown: { command: '/plan', words, at: time } });
    await open([thrown(1, '/plan SHOP-1'), thrown(2, null), thrown(3, null), terminal(4)], cardWith(1, 'team/code'), cardWith(2, 'team/review'), cardWith(3), offered(4, 'plan'));
    expect([1, 2, 3].map((number) => [field(number).value, says(number), send(number).disabled])).toStrictEqual([['/plan SHOP-1', WHY('/plan'), false], ['/review-code', WHY('/plan'), false], ['', WHY('/plan'), true]]);
    // Sent from the card it is known after a moment, and what the person has written is still there.
    await writes(4, '/plan it');
    await submits(4);
    await lay([thrown(1, '/plan SHOP-1'), thrown(4, '/plan it')]);
    await answers();
    expect([field(4).value, says(4)]).toStrictEqual(['/plan it', WHY('/plan')]);
    await submits(4);
    await answers('Something is begun in the line of the agent already.');
    expect(says(4)).toBe('Something is begun in the line of the agent already.');
  });

  it('sent once more, nothing is said of them until its agent has thrown them away once more', async () => {
    const thrown = (time: number): TerminalView => terminal(1, { kind: 'idle' }, { unknown: { command: '/plan', words: '/plan it', at: time } });
    await open([thrown(1)], offered(1, 'plan'));
    await submits(1);
    expect(says(1)).toBeNull();
    await answers();
    expect(says(1)).toBeNull();
    await lay([thrown(2)]);
    expect(says(1)).toBe('Its agent knows no command /plan. Change the words, or add the command there.');
  });

  it('go with "Not now", and Escape leads back to the card', async () => {
    await open([terminal(1)], offered(1, 'plan'));
    field(1).focus();
    field(1).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await page.whenStable();
    expect(document.activeElement?.closest<HTMLElement>('g-card')?.dataset.card).toBe('1');
    await press('Not now');
    expect(program.deeds).toStrictEqual([{ kind: 'drop-offer', terminal: at(1) }]);
  });

  it('are as the person has left them after a look at the terminal. At the next stage others are offered, and the first ones anew', async () => {
    await open([terminal(1), terminal(2)], offered(1, 'plan'), cardWith(2));
    await writes(1, '/plan the coupons');
    find('g-card[data-card="2"] .title').click();
    await page.whenStable();
    expect([inFront(), root().querySelector('g-board')]).toStrictEqual(['task 2', null]);
    await key('KeyA', ALT);
    expect(field(1).value).toBe('/plan the coupons');
    await layBoard([offered(1, 'review'), cardWith(2)], [TEAM]);
    expect(field(1).value).toBe('/review-code');
    await layBoard([offered(1, 'plan'), cardWith(2)], [TEAM]);
    expect(field(1).value).toBe('/plan');
  });

  it('are offered to nobody: not in the card of a closed terminal, and not when the file has none any more', async () => {
    await open([terminal(1), terminal(2)], { ...closedCard(9, 'team/plan'), offers: true }, offered(1, 'code'), offered(2, 'plan'));
    expect([9, 1, 2].map((number) => offer(number) !== null)).toStrictEqual([false, false, true]);
  });

  it('are gone from sight while a card is on its way to another stage, and stay when it only changes its place', async () => {
    await open([terminal(1), terminal(2)], offered(1, 'plan'), offered(2, 'plan'));
    await writes(1, '/plan it');
    find('g-card[data-card="1"] .move').click();
    await page.whenStable();
    find('g-menu button', 'Review').click();
    await page.whenStable();
    expect([offer(1), offer(2) === null]).toStrictEqual([null, false]);
  });
});
