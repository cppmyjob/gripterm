import type { AwaitedView, CardView } from '@gripterm/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cardWith, carries, cells, closedCard, layBoard, laneWith, letsGo, stageWith } from '../testing/board';
import { wordsIn } from '../testing/files-page';
import { ALT, find, inFront, key, lay, openPage, page, press, program, root } from '../testing/open-page';
import { terminal } from '../testing/pretend-connection';
import { OTHER } from './columns';

const TEAM = laneWith('Team', [stageWith('Plan', { with: { PM: 'answers questions', QA: '' } }), 'Code', 'PR'], { people: ['PM', 'QA'] });
const BLOG = laneWith('Blog', ['Draft', 'Publish']);
const at = (number: number): { readonly machine: string; readonly number: number } => ({ machine: 'home', number });
const spot = (stage: string): object => ({ workflow: 'team', stage });
const waits = (...who: readonly string[]): readonly AwaitedView[] => who.map((one, place) => ({ who: one, forMs: 180_000 - place * 60_000 }));
const away = (number: number, where: string, ...who: readonly string[]): CardView => cardWith(number, where, { awaits: waits(...who) });
const PASSED = { turn: waits('PM') };
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'Date'] });
  await openPage();
  await lay([terminal(1, { kind: 'waiting', about: null }, PASSED), terminal(2, { kind: 'working' }), terminal(3), terminal(4)]);
  program.say({ kind: 'words', words: [{ terminal: at(1), words: 'One price for all?' }] });
});
afterEach(() => {
  page.destroy();
  vi.useRealTimers();
});
const open = async (...cards: readonly CardView[]): Promise<void> => {
  await layBoard(cards, [TEAM, BLOG]);
  await key('KeyA', ALT);
  program.forget();
};
const card = (number: number): HTMLElement => find(`g-board [data-lane] [data-card="${number}"]`);
const answers = async (refused: string | null = null): Promise<void> => { program.answer(refused); await new Promise((resolve) => { setTimeout(resolve); }); await page.whenStable(); };
const note = (): string | null => { const one = root().querySelector('g-board .note span'); return one === null ? null : one.textContent; };
const heads = (): readonly string[] => [...root().querySelectorAll('g-lane .heads .who')].map((one) => one.textContent);
const menu = async (number: number): Promise<readonly string[]> => { card(number).querySelector<HTMLElement>('.move')?.click(); await page.whenStable(); return [...root().querySelectorAll('g-menu button')].map((one) => one.textContent); };
const choose = async (words: string): Promise<void> => { find('g-menu button', words).click(); await page.whenStable(); };
const calledBy = (who = ''): string => ({ '': 'You', [OTHER]: '*' })[who] ?? who;
/** In whose column a card stands, or its name when it stands with another one: "PM: 1", "QA: task 1". Beside all who take part it is a *. */
const columns = (stage: string): readonly string[] => [...root().querySelectorAll<HTMLElement>(`g-lane [data-stage="${stage}"] [data-cell]`)].flatMap((cell) => [...cell.querySelectorAll<HTMLElement>('g-card, .stub')].map((one) => `${calledBy(cell.dataset.cell)}: ${one.dataset.card ?? one.textContent}`));

describe('whose turn it is', () => {
  it('a card stands with the first one it waits for, and its name with the others. There is a last column for whoever takes no part', async () => {
    await open(away(1, 'team/plan', 'PM', 'QA'), away(2, 'team/plan', 'release 2'), away(3, 'team/code', 'pm'), away(4, 'blog/draft', 'Ann'));
    expect([columns('plan'), columns('code'), columns('draft')]).toStrictEqual([['PM: 1', 'QA: task 1', '*: 2'], ['PM: 3'], ['*: 4']]);
    expect(heads()).toStrictEqual(['You', 'PM', 'QA', 'Other', 'You', 'Other']);
    expect([...root().querySelectorAll('g-lane .busy')].map((one) => one.textContent)).toStrictEqual(['PM', 'QA', 'Other', 'Other']);
    // Whoever stands there says more than what somebody does there.
    find('g-lane .stub').click();
    await page.whenStable();
    expect(document.activeElement?.closest<HTMLElement>('g-card')?.dataset.card).toBe('1');
    card(1).querySelector<HTMLElement>('.title')?.click();
    await page.whenStable();
    expect([root().querySelector('g-board'), inFront()]).toStrictEqual([null, 'task 1']);
  });

  it('there it is small: its name, what it asks or what the person has noted, and for how long. It says more when it works or asks anew', async () => {
    await lay([terminal(1, { kind: 'waiting', about: null }, PASSED), terminal(2, { kind: 'working' }, { note: 'demo on Friday' }), terminal(3, { kind: 'waiting', about: null })]);
    await open(away(1, 'team/plan', 'PM'), away(2, 'team/plan', 'PM', 'release 2'), away(3, 'team/code', 'QA'), closedCard(9, 'team/code', {}), { ...closedCard(8, 'team/pr', { note: 'ask Ann' }), awaits: waits('QA') });
    expect([1, 2, 3, 8].map((number) => wordsIn(card(number)))).toStrictEqual(['1 task 1 One price for all? 3 min × ⋯', '2 task 2 working now demo on Friday · PM 3 min × · release 2 2 min × ⋯', '3 task 3 waits for you now 3 min × ⋯', 'closed 8 ask Ann 3 min × closed ⋯']);
    expect([1, 2, 3, 8].map((number) => ['away', 'calls', 'closed'].filter((one) => card(number).classList.contains(one)).join(' '))).toStrictEqual(['away', 'away', 'away calls', 'away closed']);
    expect(card(1).querySelector('.title')?.getAttribute('aria-label')).toBe('task 1, waits for PM, waits for you, at Plan');
    // By the clock of the page it goes on.
    await vi.advanceTimersByTimeAsync(120_000);
    await page.whenStable();
    expect(wordsIn(card(1))).toContain('5 min');
  });

  it('a new question stands there beside the note of the person', async () => {
    await lay([terminal(1, { kind: 'waiting', about: null }, { note: 'demo on Friday' }), terminal(2, { kind: 'waiting', about: null }, { note: 'ask Ann', ...PASSED })]);
    await open(away(1, 'team/plan', 'PM'), away(2, 'team/plan', 'PM'));
    expect([1, 2].map((number) => wordsIn(card(number)))).toStrictEqual(['1 task 1 waits for you now demo on Friday One price for all? 3 min × ⋯', '2 task 2 ask Ann 3 min × ⋯']);
  });

  it('the list says it in the place of "free", without a warm colour, and nobody is counted', async () => {
    await open(away(1, 'team/plan', 'PM'));
    const row = find('g-terminal-list button', 'task 1');
    expect([row.querySelector('.state')?.textContent, row.querySelector('.time')?.textContent, row.classList.contains('calls'), root().querySelector('header .waiting')]).toStrictEqual(['waits for PM', '3 min', false, null]);
  });

  it('is said above for all of them together, and a press leads from one to the next, also into a folded lane', async () => {
    await open(away(1, 'team/plan', 'PM'), away(2, 'team/plan', 'QA', 'pm'), away(3, 'blog/draft', 'Ann'), cardWith(4));
    [...root().querySelectorAll<HTMLElement>('g-lane .fold')].at(-1)?.click();
    await page.whenStable();
    expect([wordsIn(find('g-board .tools')), root().querySelector('.folded')?.textContent]).toStrictEqual(['Board 4 terminals, 2 workflows You wait for PM 2, QA, Ann New workflow', 'Draft 1. You wait for Ann']);
    const been: (string | undefined)[] = [];
    for (let step = 0; step < 4; step += 1) { await press('You wait for'); been.push(document.activeElement?.closest<HTMLElement>('g-card')?.dataset.card); }
    expect(been).toStrictEqual(['2', '3', '1', '2']);
  });

  it('in no workflow one can wait too, and that stands in the card', async () => {
    await open(away(3, '', 'the night'));
    expect([wordsIn(card(3)), card(3).classList.contains('away'), (await menu(3)).slice(-3)]).toStrictEqual(['3 task 3 First Agent free now waits for · the night 3 min × Put on a stage', false, ['Waits no longer for the night3 min', 'Waits for…', 'Close the terminalAlt+X']]);
  });
});

describe('to turn to somebody else', () => {
  it('by the menu: whoever takes part, one more, and not any more. The cross in the card does the same', async () => {
    await open(cardWith(3, 'team/plan'), away(1, 'team/code', 'PM', 'QA'));
    expect((await menu(3)).slice(4)).toStrictEqual(['Waits for PM', 'Waits for QA', 'Waits for something else…', 'In no workflow', 'Close the terminalAlt+X']);
    await choose('Waits for PM');
    await layBoard([away(3, 'team/plan', 'PM'), away(1, 'team/code', 'PM', 'QA')], [TEAM, BLOG]);
    await answers();
    expect([program.deeds, note(), columns('plan'), document.activeElement?.closest<HTMLElement>('g-card')?.dataset.card]).toStrictEqual([[{ kind: 'wait-for', terminal: at(3), who: 'PM', isOver: false }], 'task 3 waits for PM', ['PM: 3'], '3']);
    expect((await menu(1)).slice(4, 7)).toStrictEqual(['Waits no longer for PM3 min', 'Waits no longer for QA2 min', 'Waits for something else…']);
    await choose('Waits no longer for QA');
    await answers();
    card(1).querySelector<HTMLElement>('.chip button')?.click();
    expect([program.deeds.slice(1), note()]).toStrictEqual([[{ kind: 'wait-for', terminal: at(1), who: 'QA', isOver: true }, { kind: 'wait-for', terminal: at(1), who: 'PM', isOver: true }], null]);
    await answers();
    expect([note(), root().querySelector('g-board')]).toStrictEqual(['task 1 does not wait for PM any more', expect.anything()]);
  });

  it('what it asks now can be passed on too, although they are waited for already', async () => {
    await lay([terminal(1, { kind: 'waiting', about: null })]);
    await open(away(1, 'team/plan', 'PM'));
    expect((await menu(1))[4]).toBe('Pass this on to PM too');
    await choose('Pass this on');
    expect(program.deeds).toStrictEqual([{ kind: 'wait-for', terminal: at(1), who: 'PM', isOver: false }]);
  });

  it('the last one gone, a closed card stays where it is', async () => {
    await open({ ...closedCard(9, 'team/pr'), awaits: waits('PM') });
    card(9).querySelector<HTMLElement>('.chip button')?.click();
    await layBoard([closedCard(9, 'team/pr')], [TEAM, BLOG]);
    await answers();
    expect(note()).toBe('closed 9 does not wait for PM any more');
  });

  it('for something else it is asked what that is. What the program does not take can be mended, and without an answer nothing is noted', async () => {
    await open(cardWith(3, 'team/plan'));
    await menu(3);
    await choose('something else');
    const field = (): HTMLInputElement => find('g-naming input') as HTMLInputElement;
    expect([document.activeElement === field(), wordsIn(find('g-naming'))]).toStrictEqual([true, 'Whom or what does it wait for? Note it Cancel']);
    await key('Escape');
    expect([root().querySelector('g-naming'), program.deeds, document.activeElement?.closest<HTMLElement>('g-card')?.dataset.card]).toStrictEqual([null, [], '3']);
    await menu(3);
    await choose('something else');
    field().value = 'release 2';
    find('g-naming form').dispatchEvent(new SubmitEvent('submit', { cancelable: true }));
    await answers('What it waits for has at most 48 signs.');
    expect([note(), field().value]).toStrictEqual(['What it waits for has at most 48 signs.', 'release 2']);
    // Whoever has begun to write is not cut off by a press somewhere else, and whoever has not is done with it.
    field().dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: card(3).querySelector('.title') }));
    await page.whenStable();
    expect(root().querySelector('g-naming')).not.toBeNull();
    find('g-naming form').dispatchEvent(new SubmitEvent('submit', { cancelable: true }));
    await layBoard([away(3, 'team/plan', 'release 2')], [TEAM, BLOG]);
    await answers();
    expect([root().querySelector('g-naming'), note(), program.deeds.length]).toStrictEqual([null, 'task 3 waits for release 2', 2]);
    await menu(3);
    await choose('something else');
    field().dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: card(3).querySelector('.title') }));
    await page.whenStable();
    expect(root().querySelector('g-naming')).toBeNull();
    await menu(3);
    await choose('something else');
    await press('Cancel');
    expect(root().querySelector('g-naming')).toBeNull();
  });
});

describe('to carry a card to somebody', () => {
  it('with the mouse it goes to their column, and back to that of the person. Both the stage and the column are shown', async () => {
    await open(cardWith(3, 'team/plan'), away(1, 'team/code', 'PM'));
    await carries(3, 'code', 'PM');
    expect([...root().querySelectorAll('g-board .hot')].map((one) => one.closest<HTMLElement>('[data-stage]')?.dataset.stage)).toStrictEqual(['code', 'code']);
    await letsGo();
    expect([columns('code'), program.deeds]).toStrictEqual([['PM: 1', 'PM: 3'], [{ kind: 'place', terminal: at(3), at: spot('code'), before: null, who: 'PM' }]]);
    await layBoard([away(3, 'team/code', 'PM'), away(1, 'team/code', 'PM')], [TEAM, BLOG]);
    await answers();
    expect(note()).toBe('task 3 is at \u201CCode\u201D, and waits for PM');
    await carries(1, 'code', '');
    await letsGo();
    await answers();
    expect([program.deeds.at(-1), note()]).toStrictEqual([{ kind: 'place', terminal: at(1), at: spot('code'), before: null, who: null }, 'task 1 is with you again']);
    // In the column where it stands already nobody new is waited for.
    await carries(3, 'code', 'PM');
    await letsGo();
    await answers();
    expect(note()).toBeNull();
  });

  it('to the last column: it stands there while the person writes what it waits for, and goes back when they do not', async () => {
    await open(cardWith(3, 'team/plan'), away(1, 'team/code', 'release 2'));
    await carries(3, 'code', OTHER);
    await letsGo();
    expect([columns('code'), program.deeds, wordsIn(card(3))]).toStrictEqual([['*: 1', '*: 3'], [], '3 task 3 free now ⋯ Whom or what does it wait for? Note it Cancel']);
    await key('Escape');
    expect([columns('plan'), columns('code')]).toStrictEqual([['You: 3'], ['*: 1']]);
    await carries(3, 'code', OTHER);
    await letsGo();
    (find('g-naming input') as HTMLInputElement).value = 'the night';
    find('g-naming form').dispatchEvent(new SubmitEvent('submit', { cancelable: true }));
    await answers('no');
    // The program has not taken that, and the card still stands there.
    expect(columns('code')).toStrictEqual(['*: 1', '*: 3']);
    find('g-naming form').dispatchEvent(new SubmitEvent('submit', { cancelable: true }));
    await layBoard([away(3, 'team/code', 'the night'), away(1, 'team/code', 'release 2')], [TEAM, BLOG]);
    await answers();
    expect([program.deeds.at(-1), note(), root().querySelector('g-naming')]).toStrictEqual([{ kind: 'place', terminal: at(3), at: spot('code'), before: null, who: 'the night' }, 'task 3 is at \u201CCode\u201D, and waits for the night', null]);
    // There already it waits for something, and nobody asks again.
    await carries(1, 'plan', OTHER);
    await letsGo();
    expect([program.deeds.at(-1), root().querySelector('g-naming')]).toStrictEqual([{ kind: 'place', terminal: at(1), at: spot('plan'), before: null }, null]);
  });

  it('with Shift and the arrows to the side it goes from one to the next, together with the stages, and only the end counts', async () => {
    await open(cardWith(3, 'team/plan'), away(1, 'team/code', 'release 2'));
    const goes = async (number: number, ...ways: readonly string[]): Promise<void> => {
      card(number).querySelector<HTMLElement>('.title')?.focus();
      for (const way of ways) await key(way, { shiftKey: true });
      document.activeElement?.dispatchEvent(new KeyboardEvent('keyup', { key: 'Shift', bubbles: true }));
      await page.whenStable();
    };
    await goes(3, 'ArrowLeft', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowDown');
    expect([program.deeds, columns('code')]).toStrictEqual([[{ kind: 'place', terminal: at(3), at: spot('code'), who: 'QA' }], ['QA: 3', '*: 1']]);
    await layBoard([away(3, 'team/code', 'QA'), away(1, 'team/code', 'release 2')], [TEAM, BLOG]);
    await answers();
    await goes(3, 'ArrowLeft', 'ArrowRight');
    await goes(1, 'ArrowRight');
    expect(program.deeds.length).toBe(1);
    // From the last column it goes to the last of those who take part.
    await goes(1, 'ArrowLeft');
    await answers();
    await goes(3, 'ArrowLeft', 'ArrowLeft');
    expect(program.deeds.slice(1)).toStrictEqual([{ kind: 'place', terminal: at(1), at: spot('code'), who: 'QA' }, { kind: 'place', terminal: at(3), at: spot('code'), who: null }]);
  });

});

describe('a closed card', () => {
  const opens = async (refused: string | null, opened: number | null): Promise<void> => { program.answer(refused, opened ?? undefined); await new Promise((resolve) => { setTimeout(resolve); }); await page.whenStable(); };
  beforeEach(async () => { await open(closedCard(9, 'team/code'), cardWith(3, 'team/plan')); });
  const presses = async (one: HTMLElement): Promise<void> => { one.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 })); one.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 })); await page.whenStable(); };

  it.each<[string, () => Promise<void>]>([
    ['a press on it', async () => { await presses(card(9)); }],
    ['Enter', async () => { find('g-card[data-card="9"] .title').click(); await page.whenStable(); }],
    ['its button', async () => { await presses(find('g-card[data-card="9"] .on-again')); }],
  ])('goes on with its conversation in a new terminal by %s, and the person is there', async (_how, does) => {
    await does();
    expect([program.deeds, root().querySelector('g-board') !== null]).toStrictEqual([[{ kind: 'go-on', terminal: at(9), fresh: false }], true]);
    await layBoard([cardWith(10, 'team/code'), cardWith(3, 'team/plan')], [TEAM, BLOG]);
    await lay([terminal(3), terminal(10, { kind: 'starting' })]);
    await opens(null, 10);
    expect([root().querySelector('g-board'), inFront()]).toStrictEqual([null, 'task 10']);
    await key('KeyA', ALT);
    expect([cells(root())[1], find('g-card.on').dataset.card]).toStrictEqual(['team/code: 10', '10']);
  });

  it('leads nobody away who has left the board meanwhile, and not the next time either', async () => {
    await presses(card(9));
    await key('KeyA', ALT);
    await layBoard([cardWith(10, 'team/code'), cardWith(3, 'team/plan')], [TEAM, BLOG]);
    await lay([terminal(3), terminal(10, { kind: 'starting' })]);
    await opens(null, 10);
    await key('KeyA', ALT);
    expect([root().querySelector('g-board') !== null, inFront()]).toStrictEqual([true, 'task 3']);
  });

  it('says when its conversation is gone, and begins a fresh one in its place', async () => {
    await presses(card(9));
    await layBoard([closedCard(9, 'team/code', { isLost: true }), cardWith(3, 'team/plan')], [TEAM, BLOG]);
    await opens('The conversation of "closed 9" is not there any more: its agent has thrown it away.', null);
    expect([note(), wordsIn(card(9)), root().querySelector('.note button')]).toStrictEqual(['The conversation of "closed 9" is not there any more: its agent has thrown it away.', 'closed 9 First Agent closed now Done Move Its agent has thrown this conversation away. Begin anew', null]);
    await presses(find('g-board button', 'Begin anew'));
    expect(program.deeds.at(-1)).toStrictEqual({ kind: 'go-on', terminal: at(9), fresh: true });
  });
});
