import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { BLOG, SHOP, cardWith, layBoard, laneWith } from '../testing/board';
import { wordsIn } from '../testing/files-page';
import { ALT, find, key, lay, openPage, page, press, program, root } from '../testing/open-page';
import { terminal } from '../testing/pretend-connection';

const PLACE = 'C:\\data\\workflows\\shop.json';
const TEXT = '{\n  "name": "Shop",\n  "stages": [\n    "Plan"\n  ]\n}';
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'Date'] });
  await openPage();
  await lay([terminal(1)]);
  await layBoard([cardWith(1, 'shop/plan')], [SHOP, BLOG]);
  await key('KeyA', ALT);
  program.forget();
});
afterEach(() => {
  page.destroy();
  vi.useRealTimers();
  vi.restoreAllMocks();
});
const settles = async (): Promise<void> => { await new Promise((resolve) => { setTimeout(resolve); }); await page.whenStable(); };
const tells = async (answer: Parameters<typeof program.tell>[1]): Promise<void> => { program.tell('workflow', answer); await settles(); };
const fromMenu = async (words: string): Promise<void> => { find('g-lane[data-lane="shop"] .dots').click(); await page.whenStable(); find('g-menu button', words).click(); await page.whenStable(); };
const panel = (): HTMLElement | null => root().querySelector('g-workflow-file');

it('the file of a workflow stands beside the board as it is written, with the place where it lies. It is copied with one press', async () => {
  const copied = vi.fn(async () => { await Promise.resolve(); });
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: copied } });
  await fromMenu('Show its file');
  expect([program.questions('workflow'), wordsIn(find('g-workflow-file header')), (find('g-workflow-file button', 'Copy') as HTMLButtonElement).disabled]).toStrictEqual([[{ kind: 'workflow', id: 'shop' }], 'shop.json Copy Close', true]);
  await tells({ path: PLACE, text: TEXT });
  expect([find('.path').textContent, [...find('g-workflow-file pre').querySelectorAll('span')].map((one) => one.textContent.trimEnd()), [...root().querySelectorAll('g-workflow-file i')].map((one) => one.textContent)]).toStrictEqual([PLACE, TEXT.split('\n'), ['"name":', '"stages":']]);
  await press('Copy');
  await settles();
  expect([copied.mock.calls, find('g-workflow-file header button').textContent]).toStrictEqual([[[TEXT]], 'Copied']);
  await vi.advanceTimersByTimeAsync(3000);
  await settles();
  expect(find('g-workflow-file header button').textContent).toBe('Copy');
  find('g-workflow-file button', 'Close').click();
  await page.whenStable();
  expect(panel()).toBeNull();
});

it('follows every change, and shows which line nobody can read', async () => {
  await fromMenu('Show its file');
  await tells({ path: PLACE, text: TEXT });
  await layBoard([cardWith(1, 'shop/plan')], [laneWith('Shop', ['Plan', 'Code']), BLOG]);
  expect(program.questions('workflow').length).toBe(2);
  await tells({ path: PLACE, text: '{\n"stages": [' });
  await layBoard([cardWith(1, 'shop/plan')], [{ ...SHOP, wrong: { why: 'It breaks off here.', line: 2 } }, BLOG]);
  await tells({ path: PLACE, text: '{\n"stages": [' });
  expect(find('g-workflow-file .bad').textContent.trim()).toBe('"stages": [');
  await layBoard([cardWith(1, 'shop/plan')], [{ ...SHOP, wrong: { why: 'This file is not there any more.', line: null } }, BLOG]);
  await tells('This file is not there any more.');
  expect([find('g-workflow-file [role=alert]').textContent, root().querySelector('g-workflow-file pre')]).toStrictEqual(['This file is not there any more.', null]);
});

it('an answer about the file of another workflow is not for this one', async () => {
  await fromMenu('Show its file');
  const first = program.sent.findLast((letter) => letter.kind === 'question');
  find('g-lane[data-lane="blog"] .dots').click();
  await page.whenStable();
  find('g-menu button', 'Show its file').click();
  await page.whenStable();
  program.say({ kind: 'told', id: first?.kind === 'question' ? first.id : '', refused: null, told: { kind: 'workflow', path: PLACE, text: TEXT } });
  await settles();
  expect([find('g-workflow-file b').textContent, find('.path').textContent]).toStrictEqual(['blog.json', '']);
});

it('a workflow goes from the board with its file, and that can be taken back. Its terminals stay', async () => {
  await fromMenu('Show its file');
  await fromMenu('Take it off the board');
  expect(program.deeds).toStrictEqual([{ kind: 'take-workflow-off', workflow: 'shop' }]);
  program.answer('It is too large for the Recycle Bin. It stays where it is.');
  await settles();
  expect([panel() === null, wordsIn(find('g-board .note'))]).toStrictEqual([false, 'It is too large for the Recycle Bin. It stays where it is.']);
  find('g-lane[data-lane="shop"] button', 'Edit').click();
  await page.whenStable();
  await press('Done');
  await fromMenu('Take it off the board');
  await layBoard([cardWith(1)], [BLOG], true);
  program.answer();
  await settles();
  expect([panel(), wordsIn(find('g-board .note'))]).toStrictEqual([null, 'Shop is off the board. Its terminals stay Undo Alt+Z']);
  await key('KeyZ', ALT);
  expect(program.deeds.at(-1)).toStrictEqual({ kind: 'undo' });
});

it('a workflow is given away from its menu, and it is said there what has come of it', async () => {
  const words = (): string => find('g-note').textContent;
  for (const [answer, said] of [[{ path: 'C:\\Desktop\\shop.json' }, 'It lies here: C:\\Desktop\\shop.json'], ['Windows did not open its window for folders. Copy it instead.', 'Windows did not open its window for folders. Copy it instead.'], [{ path: null }, 'Copy it instead.']] as const) {
    await fromMenu('Export');
    expect(wordsIn(find('g-menu'))).toBe('Export \u201CShop\u201D Copy for a message Save as a file\u2026');
    find('g-menu button', 'Save as a file').click();
    await settles();
    program.tell('give-away', answer);
    await settles();
    expect(words()).toContain(said);
  }
  expect(program.questions('give-away')[0]).toStrictEqual({ kind: 'give-away', what: { kind: 'workflow', id: 'shop' } });
  const copied = vi.fn(async () => { await Promise.resolve(); });
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: copied } });
  await fromMenu('Export');
  find('g-menu button', 'Copy').click();
  await settles();
  await tells({ path: PLACE, text: TEXT });
  expect([copied.mock.calls, words()]).toStrictEqual([[[TEXT]], expect.stringContaining('Copied. \u201CNew workflow\u201D reads it.')]);
});
