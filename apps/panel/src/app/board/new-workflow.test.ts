import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BLOG, SHOP, cardWith, layBoard, laneWith } from '../testing/board';
import { wordsIn } from '../testing/files-page';
import { ALT, find, key, lay, openPage, page, press, program, root } from '../testing/open-page';
import { terminal } from '../testing/pretend-connection';

beforeEach(async () => {
  await openPage();
  await lay([terminal(1)]);
});
afterEach(() => { page.destroy(); });
const open = async (...lanes: Parameters<typeof layBoard>[1] & object): Promise<void> => {
  await layBoard([cardWith(1)], lanes);
  await key('KeyA', ALT);
  program.forget();
};
const field = (): HTMLTextAreaElement => find('g-new-workflow textarea') as HTMLTextAreaElement;
const name = (): HTMLInputElement => find('#flow-name') as HTMLInputElement;
async function writes(one: HTMLInputElement | HTMLTextAreaElement, words: string): Promise<void> {
  one.value = words;
  one.dispatchEvent(new Event('input', { bubbles: true }));
  await page.whenStable();
}
const isThere = (): boolean => root().querySelector('g-new-workflow') !== null;
/** The stages on the diagram, ? when one may be left out, and what stands behind: whom it has. */
const diagram = (): readonly string[] => [...root().querySelectorAll('.grows .step')].map((step) => `${step.querySelector('b')?.textContent}${step.querySelector('.optional') === null ? '' : '?'}${[...step.querySelectorAll('.cards')].map((cell) => (cell.querySelector('.part') === null ? cell.textContent : 'o')).join('|')}`);
const wordsOf = (one: Element): string => one.textContent.replaceAll(/\s+/gu, ' ').trim();
const said = (): string => wordsOf(find('g-new-workflow .found'));
/** Which lines have become which stage. */
const bars = (): readonly string[] => [...root().querySelectorAll<HTMLElement>('.bars i')].map((bar) => `${(Number.parseInt(bar.style.top, 10) - 8) / 20 + 1}: ${bar.textContent}${bar.classList.contains('bad') ? ' bad' : ''}`);
const put = (): HTMLButtonElement => find('g-new-workflow button', 'Put it on the board') as HTMLButtonElement;
const answers = async (refused: string | null = null): Promise<void> => { program.answer(refused); await new Promise((resolve) => { setTimeout(resolve); }); await page.whenStable(); };
const note = (): string => wordsIn(find('g-board .note'));
/** What the program is asked to put there. */
const given = (): unknown => program.deeds.map((deed) => JSON.parse((deed as { readonly text: string }).text) as unknown);

describe('the first workflow', () => {
  it('the board begins with the place for it. The diagram grows while somebody writes, and nothing is on the board before they put it there', async () => {
    await open();
    expect([isThere(), put().disabled, said(), find('.grows').textContent.trim(), root().querySelector('g-board .tools button')]).toStrictEqual([true, true, 'JSON, Markdown and plain text can be read.', 'The diagram grows here while you write.', null]);
    await writes(field(), 'Plan\nCode');
    expect([diagram(), bars(), said(), name().value, program.deeds]).toStrictEqual([['Plan', 'Code'], ['1: 1', '2: 2'], '2 stages from the lines.', 'My workflow', []]);
    await writes(field(), 'Plan\nCode\n\nShip');
    expect([diagram(), bars()]).toStrictEqual([['Plan', 'Code', 'Ship'], ['1: 1', '2: 2', '4: 3']]);
    put().click();
    expect([given(), program.deeds.length]).toMatchObject([[{ name: 'My workflow', stages: [{ name: 'Plan' }, { name: 'Code' }, { name: 'Ship' }] }], 1]);
    await layBoard([cardWith(1)], [laneWith('My workflow', ['Plan', 'Code', 'Ship'])], true);
    await answers();
    expect([isThere(), note()]).toStrictEqual([false, 'My workflow is on the board Undo Alt+Z']);
  });

  it('what the program does not take is said, and the text is still there', async () => {
    await open();
    await writes(field(), 'Plan\nCode');
    await press('Put it on the board');
    await answers('The disk is full.');
    expect([note(), isThere(), field().value]).toStrictEqual(['The disk is full.', true, 'Plan\nCode']);
  });

  it('an example shows how it can look: lines, a list with words for the agent, and JSON', async () => {
    await open();
    const all: unknown[] = [];
    for (const one of ['Three lines', 'Bug fix', 'Release']) { await press(one); all.push([diagram(), name().value]); }
    expect(all).toStrictEqual([[['Plan', 'Build', 'Check'], 'My workflow'], [['Reproduce', 'Find the cause', 'Fix', 'Checko'], 'Bug fix'], [['Freeze', 'Test', 'Fix?', 'Publishwatches the servers'], 'Release']]);
    expect([root().querySelectorAll('.grows .back').length, [...root().querySelectorAll('.grows .told')].map((one) => one.textContent)]).toStrictEqual([1, ['', 'Run all tests and tell me what fails', '', '']]);
  });
});

describe('one more workflow', () => {
  beforeEach(async () => { await open(SHOP, BLOG); });

  it('has its place above the others when somebody wants it, and the keyboard is there', async () => {
    expect(isThere()).toBe(false);
    await press('New workflow');
    expect([isThere(), document.activeElement === field()]).toStrictEqual([true, true]);
    // It is there also when they have looked at a terminal in between.
    await writes(field(), 'Plan\nCode');
    await key('Escape');
    await key('KeyA', ALT);
    expect(isThere()).toBe(false);
    await key('KeyA', ALT);
    expect([isThere(), field().value]).toStrictEqual([true, 'Plan\nCode']);
    // Nothing is lost when they want it later, and only what is on the board is not here any more.
    await press('Cancel');
    expect(isThere()).toBe(false);
    await press('New workflow');
    expect(field().value).toBe('Plan\nCode');
    await press('Put it on the board');
    await answers();
    await press('New workflow');
    expect(field().value).toBe('');
    // With this key it goes only as long as nothing is written.
    field().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await page.whenStable();
    expect(isThere()).toBe(false);
  });

  it('stands above the others then', async () => {
    await press('New workflow');
    await writes(field(), 'A\nB');
    await writes(name(), 'Zoo');
    await press('Put it on the board');
    expect(given()).toMatchObject([{ name: 'Zoo' }]);
    await layBoard([cardWith(1)], [BLOG, SHOP, laneWith('Zoo', ['A', 'B'])], true);
    await answers();
    expect([[...root().querySelectorAll('g-lane h3')].map((one) => one.textContent), program.sent.findLast((letter) => letter.kind === 'arrange-board')]).toMatchObject([['Zoo', 'Blog', 'Shop'], { board: { order: ['zoo', 'blog', 'shop'] } }]);
  });

  it('a stage and somebody who takes part can be left out, and stay out while somebody writes on. The last stage stays', async () => {
    await press('New workflow');
    await writes(field(), '1. Plan \u00B7 with: PM, QA\n2. Code\n3. Ship \u00B7 with: PM');
    expect([diagram(), said()]).toStrictEqual([['Plano|o', 'Code|', 'Shipo|'], '3 stages from the numbered list. PM and QA take part.']);
    find('.grows [aria-label="Leave out Code"]').click();
    await page.whenStable();
    find('.grows [aria-label="Leave out PM"]').click();
    await page.whenStable();
    expect([diagram(), bars(), said()]).toStrictEqual([['Plano', 'Ship'], ['1: 1', '3: 2'], '2 stages from the numbered list. QA takes part. 2 left out. Take all']);
    await writes(field(), '1. Plan \u00B7 with: PM, QA\n2. Code\n3. Ship it \u00B7 with: PM');
    expect(diagram()).toStrictEqual(['Plano', 'Ship it']);
    find('.grows [aria-label="Leave out Plan"]').click();
    await page.whenStable();
    expect([diagram(), root().querySelectorAll('.grows .stage .leave').length]).toStrictEqual([['Ship it'], 0]);
    await press('Put it on the board');
    expect(given()).toMatchObject([{ stages: [{ name: 'Ship it' }] }]);
    await press('Take all');
    expect(diagram()).toStrictEqual(['Plano|o', 'Code|', 'Ship ito|']);
    // Somebody alone who was left out can be had back too.
    find('.grows [aria-label="Leave out QA"]').click();
    await page.whenStable();
    expect(said()).toBe('3 stages from the numbered list. PM takes part. 1 left out. Take all');
  });

  it('what nobody can take is said with its line, three of them and how many more', async () => {
    await press('New workflow');
    await writes(field(), 'Plan\nplan\nCode\nPLAN\nCODE\ncode\nplan');
    expect([...root().querySelectorAll('.found p')].map(wordsOf)).toStrictEqual(['2 stages from the lines.', ...['2: “plan”', '4: “PLAN”', '5: “CODE”'].map((one) => `Not taken from line ${one}. There is a stage with this name already.`), 'And 2 more.']);
  });

  it('a file that is broken says where, and cannot be put there. Several stages from one line have no number there', async () => {
    await press('New workflow');
    await writes(field(), '{\n  "stages": [\n    "Plan"\n    "Code"\n  ]\n}');
    expect([said(), bars(), put().disabled, diagram()]).toStrictEqual(['Line 4: A comma is missing before this, or a bracket is.', ['4: ! bad'], true, []]);
    await writes(field(), '{"a":1}');
    expect([said(), bars()]).toStrictEqual(['This is JSON, but there is no list of stages in it.', []]);
    await writes(field(), 'Our way:\nPlan \u2192 Code');
    expect([diagram(), bars()]).toStrictEqual([['Plan', 'Code'], ['2: ']]);
  });

  it('is called as the text says, until somebody calls it otherwise', async () => {
    await press('New workflow');
    await writes(field(), '# Our shop\n\n1. Plan\n2. Code');
    expect(name().value).toBe('Our shop');
    await writes(name(), 'Mine');
    await writes(field(), '# Another\n\n1. Plan\n2. Code');
    expect(name().value).toBe('Mine');
    await writes(name(), ' ');
    await press('Put it on the board');
    expect(given()).toMatchObject([{ name: 'Another' }]);
  });
});

describe('a file', () => {
  beforeEach(async () => { await open(SHOP); });
  /** Until the file is read: nobody knows how long that takes. */
  const settles = async (): Promise<void> => { for (let turn = 0; turn < 10; turn += 1) { await new Promise((resolve) => { setTimeout(resolve, 5); }); await page.whenStable(); } };
  const dropped = (kind: string, file?: File, types: readonly string[] = ['Files']): DragEvent => Object.assign(new Event(kind, { bubbles: true, cancelable: true }), { dataTransfer: { types, files: file === undefined ? [] : [file], dropEffect: 'none' } }) as unknown as DragEvent;
  const drops = async (file: File): Promise<void> => { find('g-board .rolls').dispatchEvent(dropped('drop', file)); await settles(); };

  it('is let go anywhere on the board, and is called like it. Only files are taken there', async () => {
    const [over, other] = [dropped('dragover'), dropped('dragover', undefined, ['text/plain'])];
    find('g-board .rolls').dispatchEvent(other);
    await page.whenStable();
    expect([other.defaultPrevented, find('g-board').classList.contains('drops')]).toStrictEqual([true, false]);
    find('g-board .rolls').dispatchEvent(over);
    await page.whenStable();
    expect(find('g-board').classList.contains('drops')).toBe(true);
    await drops(new File(['1. Write\n2. Send'], 'my.way.md'));
    expect([diagram(), name().value, find('g-board').classList.contains('drops')]).toStrictEqual([['Write', 'Send'], 'my.way', false]);
    find('g-board .rolls').dispatchEvent(dropped('dragover'));
    find('g-board .rolls').dispatchEvent(dropped('dragleave'));
    find('g-board .rolls').dispatchEvent(dropped('drop'));
    await settles();
    expect([find('g-board').classList.contains('drops'), name().value]).toStrictEqual([false, 'my.way']);
  });

  it('is opened by its button, also the same one again. Its first stage is seen, however far down it is', async () => {
    await press('New workflow');
    const chooser = find('g-new-workflow input[type=file]') as HTMLInputElement;
    const opened = vi.spyOn(chooser, 'click').mockImplementation(() => undefined);
    await press('Open a file');
    expect(opened).toHaveBeenCalledOnce();
    const choose = async (...files: readonly File[]): Promise<void> => { Object.defineProperty(chooser, 'files', { configurable: true, value: files }); chooser.dispatchEvent(new Event('change')); await settles(); };
    await choose(new File([`# Our way\n${'\nWords.\n'.repeat(20)}\n1. Write\n2. Send`], 'a.md'));
    await choose();
    expect([diagram(), name().value, field().scrollTop]).toStrictEqual([['Write', 'Send'], 'Our way', 820]);
    field().scrollTop = 40;
    field().dispatchEvent(new Event('scroll'));
    await page.whenStable();
    expect((find('.bars').firstElementChild as HTMLElement).style.translate).toBe('0px -40px');
    field().dispatchEvent(new Event('paste'));
    await writes(field(), '1. Write\n2. Send');
    expect(field().scrollTop).toBe(-20);
  });

  it.each<[string, readonly number[]]>([
    ['with two bytes for a letter', [0xFF, 0xFE, 0x41, 0, 0x0A, 0, 0xE9, 0]], ['the other way round', [0xFE, 0xFF, 0, 0x41, 0, 0x0A, 0, 0xE9]], ['in the letters of an old program', [0x41, 0x0A, 0xE9]], ['in those of today', [0x41, 0x0A, 0xC3, 0xA9]],
  ])('is read as it was written, %s', async (_how, bytes) => {
    await drops(new File([new Uint8Array(bytes)], 'a.txt'));
    expect(diagram()).toStrictEqual(['A', '\u00E9']);
  });

  it('that is too large, or no file at all, says so, and what was written so far is still there', async () => {
    await press('New workflow');
    await writes(field(), 'Plan\nCode');
    await drops(new File(['x'.repeat(300_001)], 'large.md'));
    expect([said(), field().value]).toStrictEqual(['This file is too large for a list of stages.', 'Plan\nCode']);
    await drops(Object.assign(new File([], 'folder'), { arrayBuffer: async () => await Promise.reject(new Error('a folder')) }));
    expect([said(), field().value]).toStrictEqual(['Nobody can read this as a text.', 'Plan\nCode']);
    await writes(field(), 'Plan\nCode\nPR');
    // A picture is no text either, and the letters of an old program would make two stages of it.
    await drops(new File([new Uint8Array([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 255, 3, 200])], 'board.png'));
    expect([said(), field().value]).toStrictEqual(['Nobody can read this as a text.', 'Plan\nCode\nPR']);
    await writes(field(), 'A\nB');
    expect(said()).toBe('2 stages from the lines.');
    await drops(new File(['A\nB'], '.md'));
    expect(name().value).toBe('My workflow');
  });
});
