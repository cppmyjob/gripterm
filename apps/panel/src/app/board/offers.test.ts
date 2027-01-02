import type { CardView, TerminalView } from '@gripterm/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cardWith, closedCard, layBoard, laneWith, stageWith } from '../testing/board';
import { shown, wordsIn } from '../testing/files-page';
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
const put = (number: number, text: string, waits = 'stage'): object => ({ kind: 'put', terminal: at(number), text, send: true, waits });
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

  it('have the name of the card in them, where they have a place for it', async () => {
    await open([terminal(1, { kind: 'idle' }, { name: 'SHOP-101' })]);
    await layBoard([offered(1, 'plan')], [laneWith('Team', [stageWith('Plan', { say: '/plan {name} first' })])]);
    await submits(1);
    expect(program.deeds).toStrictEqual([put(1, '/plan SHOP-101 first')]);
  });

  it('are not sent as long as there are none', async () => {
    await open([terminal(1)], offered(1, 'plan'));
    await writes(1, '  ');
    await submits(1);
    expect([send(1).disabled, program.deeds]).toStrictEqual([true, []]);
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

describe('words that wait for an agent', () => {
  type ToSend = NonNullable<TerminalView['toSend']>;
  const waiting = (waitsFor: ToSend['waitsFor'], over: Partial<ToSend> = {}): TerminalView => terminal(1, { kind: 'working' }, { toSend: { words: '/plan the coupons', of: 'stage', waitsFor, ...over } });
  const buttons = (): readonly string[] => [...offer(1)?.querySelectorAll('button') ?? []].map((one) => one.textContent.trim());

  it('can be sent while it works. They stand in the card until it can hear them, and Enter there sends nothing more', async () => {
    await open([terminal(1, { kind: 'working' })], offered(1, 'plan'));
    expect([send(1).disabled, says(1)]).toStrictEqual([false, null]);
    await writes(1, '/plan the coupons');
    await submits(1);
    await lay([waiting('its-turn')]);
    await answers();
    await submits(1);
    expect([program.deeds, field(1).value, field(1).readOnly, buttons(), says(1)]).toStrictEqual([[put(1, '/plan the coupons')], '/plan the coupons', true, ['Take it back'], 'It hears this when its turn is over.']);
  });

  it.each<[NonNullable<ToSend['waitsFor']>, string, boolean]>([
    ['its-turn', 'It hears this when its turn is over.', false], ['your-answer', 'It asks something first.', false], ['your-line', 'Your own words stand in its line. This goes after them.', false], ['its-start', 'Nothing runs there. This goes when it is started again.', false],
    ['asked', 'It has asked something. Send this now?', true], ['stopped', 'It was stopped. Send this now?', true], ['refused', 'Its service has refused. Send this now?', true], ['out-of-sight', 'Its last words are out of sight. Send this now?', true], ['not-taken', 'No line. Send this now?', true],
  ])('say what has to come first, and ask when nobody knows whether they are still meant: %s', async (waitsFor, words, asks) => {
    await open([waiting(waitsFor, waitsFor === 'not-taken' ? { refused: 'No line.' } : {})], cardWith(1, 'team/plan'));
    expect([says(1), buttons()]).toStrictEqual([words, [...(asks ? ['Send now'] : []), 'Take it back']]);
  });

  it('go when the person says so. On their way nobody can take them back, and when they are not taken it is said why', async () => {
    await open([waiting('asked')], offered(1, 'plan'));
    await submits(1);
    await submits(1);
    expect([program.deeds, [...offer(1)?.querySelectorAll('button') ?? []].map(({ disabled }) => disabled)]).toStrictEqual([[{ kind: 'send-words-now', terminal: at(1) }], [true, true]]);
    await answers('The agent asks something. Answer it in its terminal first.');
    expect(says(1)).toBe('The agent asks something. Answer it in its terminal first.');
    // It has been answered, and then they go by themselves.
    await lay([waiting('its-turn')]);
    expect(says(1)).toBe('It hears this when its turn is over.');
    await lay([waiting(null)]);
    expect([says(1), buttons()]).toStrictEqual(['It is on its way.', ['Take it back']]);
    // It has six seconds to begin with them, from the moment they have gone.
    await vi.advanceTimersByTimeAsync(20_000);
    await lay([terminal(1)]);
    expect(says(1)).toBeNull();
    await vi.advanceTimersByTimeAsync(7000);
    await page.whenStable();
    expect(says(1)).toBe('Its agent has not begun to work on that. Have a look at its terminal.');
  });

  it('can be taken back, and are in the card to be changed and sent again, whatever its stage offers', async () => {
    await open([waiting('its-turn', { of: 'not-yet', words: 'The tests are missing' })], offered(1, 'plan'));
    await press('Take it back');
    await answers('These words are on their way to the agent already.');
    expect([says(1), field(1).readOnly]).toStrictEqual(['These words are on their way to the agent already.', true]);
    await press('Take it back');
    await lay([terminal(1)]);
    await answers();
    expect([program.deeds.at(-1), wordsIn(offer(1) ?? root()), field(1).value, document.activeElement === field(1)]).toStrictEqual([{ kind: 'take-words-back', terminal: at(1) }, 'What is still to be done? Send Not now', 'The tests are missing', true]);
    expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false);
    await writes(1, 'All tests are missing');
    await submits(1);
    await answers();
    expect([program.deeds.at(-1), field(1).value]).toStrictEqual([put(1, 'All tests are missing', 'not-yet'), 'All tests are missing']);
    expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(true);
  });

  it('about places in a file are counted in the card. Taken back, what was said about the whole of it stands below that file again', async () => {
    const remarks = { path: 'C:\\work\\plan.md', ids: [1, 2], words: 'Look at this.' };
    await open([waiting('its-turn', { of: 'remarks', words: 'Look at this.\n\n1. Line 3:', remarks })], cardWith(1, 'team/plan'));
    expect([field(1).value, says(1)]).toStrictEqual(['2 notes on plan.md: Look at this.', 'It hears this when its turn is over.']);
    await press('Take it back');
    await answers('These words are on their way to the agent already.');
    expect([field(1).value, says(1), root().querySelector('header .unsent')]).toStrictEqual(['2 notes on plan.md: Look at this.', 'These words are on their way to the agent already.', null]);
    await press('Take it back');
    await lay([terminal(1)]);
    await answers();
    expect([offer(1), find('header .unsent').title]).toStrictEqual([null, 'task 1']);
    await press('1 message not sent');
    await shown();
    expect([program.questions('file').map(({ path }) => path), (find('g-reply input') as HTMLInputElement).value]).toStrictEqual([[remarks.path], 'Look at this.']);
  });

  it('taken back they stay when its agent takes the card to another stage, and go with "Not now". Those of a stage go when the person puts the card at another one', async () => {
    const takesBack = async (): Promise<void> => { await lay([waiting('its-turn')]); await press('Take it back'); await lay([terminal(1)]); await answers(); };
    await open([terminal(1)], cardWith(1, 'team/plan'));
    await takesBack();
    await layBoard([cardWith(1, 'team/review', { offers: true, moved: 'by-its-agent' })], [TEAM]);
    expect(field(1).value).toBe('/plan the coupons');
    program.forget();
    await press('Not now');
    expect([field(1).value, program.deeds]).toStrictEqual(['/review-code', [{ kind: 'drop-offer', terminal: at(1) }]]);
    await takesBack();
    await layBoard([cardWith(1, 'team/code')], [TEAM]);
    expect(offer(1)).toBeNull();
  });
});
