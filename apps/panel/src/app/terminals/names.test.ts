import { TestBed } from '@angular/core/testing';
import { USUAL_SETTINGS } from '@gripterm/core';
import type { TerminalView } from '@gripterm/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BLOG, SHOP, cardWith, laneWith, layBoard, stageWith } from '../testing/board';
import { tell, wordsIn } from '../testing/files-page';
import { inTheTerminal } from '../testing/look';
import { ALT, find, inFront, key, lay, openPage, page, press, program, root, send, write } from '../testing/open-page';
import { PATIENTLY } from '../testing/patience';
import { marked, terminal } from '../testing/pretend-connection';

/** Three in the shop, one in the blog with somebody below it, and one in no workflow. */
const ALL = [terminal(1), terminal(2, { kind: 'idle' }, { group: 2 }), terminal(7, { kind: 'idle' }, { group: 2, openedBy: 'task 2' }), terminal(3), terminal(4), terminal(5)];
const CARDS = [cardWith(1, 'shop/code'), cardWith(2, 'blog/draft'), cardWith(7), cardWith(3, 'shop/review'), cardWith(4), cardWith(5, 'shop/plan')];
beforeEach(async () => {
  await openPage();
  await layBoard(CARDS);
  await lay(ALL);
  program.forget();
});
afterEach(() => { page.destroy(); });

const names = (): readonly string[] => [...root().querySelectorAll<HTMLElement>('g-names button')].map((one) => `${one.ariaPressed === 'true' ? '> ' : ''}${wordsIn(one)}`);
const listed = (): readonly string[] => [...root().querySelectorAll<HTMLElement>('g-terminal-list ol .row')].map((row) => `${row.querySelector('.place')?.textContent ?? '-'} ${row.querySelector('.name')?.textContent}`);
const pick = async (name: string): Promise<void> => { find('g-names button', name).click(); await page.whenStable(); };
const without = (number: number): readonly TerminalView[] => ALL.filter(({ address }) => address.number !== number);
/** What the program knows about the window, as after a start. */
const settings = async (over: object): Promise<void> => { program.say({ kind: 'settings', settings: { ...USUAL_SETTINGS, ...over } }); await page.whenStable(); };

describe('the names above the list', () => {
  it('are all terminals and each workflow that has any, in the order of the board, with how many there are. Nothing of that is there as long as no terminal is in a workflow', async () => {
    expect(names()).toStrictEqual(['> All 5', 'Shop 3', 'Blog 1', 'In no workflow 1']);
    await layBoard(CARDS, [BLOG, laneWith('Empty', ['Code']), SHOP]);
    expect(names()).toStrictEqual(['> All 5', 'Blog 1', 'Shop 3', 'In no workflow 1']);
    await layBoard(CARDS.map(({ address }) => cardWith(address.number)));
    expect([names(), listed().length]).toStrictEqual([[], 6]);
  });

  it('say where somebody waits for the person, also below another one, or else where they have not seen something', async () => {
    await lay([terminal(1), ...ALL.slice(1, 2), terminal(7, { kind: 'waiting', about: null }, { group: 2, openedBy: 'task 2' }), marked(3, 'unseen'), terminal(4), marked(5, 'unseen')]);
    expect(names()).toStrictEqual(['> All 1 waits 5', 'Shop 2 not seen 3', 'Blog 1 waits 1', 'In no workflow 1']);
    await lay([marked(1, 'asks'), terminal(2), terminal(3, { kind: 'waiting', about: null }), marked(4, 'unseen'), terminal(5)]);
    expect([names(), find('g-names .calls').textContent]).toStrictEqual([['> All 2 wait 5', 'Shop 2 wait 3', 'Blog 1', 'In no workflow 1 not seen 1'], '2 wait']);
  });
});

describe('a name', () => {
  it('leaves only the terminals of that workflow in the list, with the numbers they always have. The one the person has worked with there the last comes to the front and hears them', async () => {
    await key('Digit4', ALT);
    await key('Digit2', ALT);
    await pick('Shop');
    expect([names(), listed(), inFront(), inTheTerminal()]).toStrictEqual([['All 5', '> Shop 3', 'Blog 1', 'In no workflow 1'], ['1 task 1', '3 task 3', '5 task 5'], 'task 1', true]);
    expect(program.sent.filter(({ kind }) => kind === 'arrange-list')).toStrictEqual([{ kind: 'arrange-list', list: { width: 312, byWorkflow: true } }]);
    await pick('Blog');
    expect([listed(), inFront()]).toStrictEqual([['2 task 2', '- task 7'], 'task 2']);
    await pick('In no workflow');
    expect([listed(), inFront()]).toStrictEqual([['4 task 4'], 'task 4']);
    await key('Digit3', ALT);
    await pick('Blog');
    await pick('Shop');
    expect(inFront()).toBe('task 3');
    // With all of them nobody else comes to the front.
    await pick('All');
    expect([names()[0], listed().length, inFront(), inTheTerminal()]).toStrictEqual(['> All 5', 6, 'task 3', true]);
  });

  it('brings whoever waits there to the front, and not another one when that is the one in front', async () => {
    await lay([terminal(1), ...ALL.slice(1, 3), terminal(3, { kind: 'waiting', about: null }), terminal(4), terminal(5, { kind: 'waiting', about: null })]);
    await pick('Shop');
    expect(inFront()).toBe('task 3');
    await key('Digit5', ALT);
    await pick('Shop');
    expect(inFront()).toBe('task 5');
  });

  it('is chosen by itself wherever the person goes, and when the card of the one in front goes to another workflow or that is taken off the board', async () => {
    await pick('Shop');
    await key('Digit2', ALT);
    expect([names()[2], listed()]).toStrictEqual(['> Blog 1', ['2 task 2', '- task 7']]);
    await lay([terminal(1), ...ALL.slice(1, 3), terminal(3), terminal(4, { kind: 'waiting', about: null }), terminal(5)]);
    await key('KeyJ', ALT);
    expect([names()[3], listed()]).toStrictEqual(['> In no workflow 1 waits 1', ['4 task 4']]);
    await layBoard(CARDS.map((card) => (card.address.number === 4 ? cardWith(4, 'shop/plan') : card)));
    expect([names()[1], listed().length]).toStrictEqual(['> Shop 1 waits 4', 4]);
    await layBoard([cardWith(1), cardWith(2, 'blog/draft'), cardWith(7), cardWith(3), cardWith(4), cardWith(5)], [BLOG]);
    expect([names(), listed()]).toStrictEqual([['All 1 waits 5', 'Blog 1', '> In no workflow 1 waits 4'], ['1 task 1', '3 task 3', '4 task 4', '5 task 5']]);
  });

  it('is remembered for the next time, by the one that was in front', async () => {
    page.destroy();
    TestBed.resetTestingModule();
    await openPage();
    await settings({ list: { width: 400, byWorkflow: true }, inFront: { machine: 'home', number: 2 } });
    await layBoard(CARDS);
    await lay(ALL);
    expect([names()[2], listed()]).toStrictEqual(['> Blog 1', ['2 task 2', '- task 7']]);
  });

  it('shows at once who stands behind it, although the mouse is in the list', async () => {
    await key('Digit1', ALT);
    await pick('Shop');
    find('g-terminal-list').dispatchEvent(new MouseEvent('pointermove', { bubbles: true }));
    await pick('Blog');
    expect(listed()).toStrictEqual(['2 task 2', '- task 7']);
  });
});

describe('among the terminals of one workflow', () => {
  it('the neighbour of one that is closed comes to the front, also when the board has told of that before. After the last one it is the neighbour in the whole list', async () => {
    await pick('Shop');
    const closes = async (number: number, left: readonly TerminalView[]): Promise<void> => {
      await layBoard(CARDS.filter(({ address }) => left.some((one) => one.address.number === address.number)));
      expect(names()[1]).toContain('> Shop');
      await lay(left);
      expect(listed().some((one) => one.endsWith(`task ${number}`))).toBe(false);
    };
    await closes(1, without(1));
    expect([inFront(), listed()]).toStrictEqual(['task 3', ['2 task 3', '4 task 5']]);
    await key('Digit4', ALT);
    await closes(5, without(1).filter(({ address }) => address.number !== 5));
    expect(inFront()).toBe('task 3');
    await closes(3, without(1).filter(({ address }) => address.number !== 5 && address.number !== 3));
    expect([inFront(), names(), listed()]).toStrictEqual(['task 4', ['All 2', 'Blog 1', '> In no workflow 1'], ['2 task 4']]);
  });

  it('a step with the keys goes over those nobody sees there', async () => {
    await pick('Shop');
    await key('PageDown', ALT);
    await key('Digit5', ALT);
    await key('PageUp', ALT);
    expect(program.deeds).toStrictEqual([{ kind: 'move', terminal: { machine: 'home', number: 1 }, before: { machine: 'home', number: 5 } }, { kind: 'move', terminal: { machine: 'home', number: 5 }, before: { machine: 'home', number: 3 } }]);
  });

  it('the mouse puts one behind the last one that is seen there', async () => {
    await pick('Blog');
    await lay([...ALL.slice(1, 3), terminal(3), terminal(8), terminal(4)]);
    await layBoard([cardWith(2, 'blog/draft'), cardWith(7), cardWith(3), cardWith(8, 'blog/publish'), cardWith(4)]);
    const rows = [...root().querySelectorAll<HTMLElement>('g-terminal-list li')];
    for (const [place, row] of rows.entries()) vi.spyOn(row, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, place * 50, 300, 50));
    const drag = async (kind: string, over: Element | undefined, y = 0): Promise<void> => { over?.dispatchEvent(Object.assign(new MouseEvent(kind, { bubbles: true, cancelable: true, clientY: y }), { dataTransfer: { setData: vi.fn() } })); await page.whenStable(); };
    await drag('dragstart', rows[0]);
    await drag('dragover', rows[2], 400);
    await drag('drop', rows[2], 400);
    expect([listed(), program.deeds]).toStrictEqual([['1 task 2', '- task 7', '3 task 8'], [{ kind: 'move', terminal: { machine: 'home', number: 2 }, before: { machine: 'home', number: 4 } }]]);
  });
});

describe('a new terminal among those of one workflow', () => {
  const TEAM = laneWith('Shop', [stageWith('Plan', { say: '/plan' }), 'Code']);
  const stage = (): string | null => { const one = root().querySelector('g-new-terminal .at'); return one === null ? null : wordsIn(one); };
  const starts = async (): Promise<unknown> => { await send(); await new Promise((resolve) => { setTimeout(resolve); }); await page.whenStable(); return program.deeds.at(-1); };
  beforeEach(async () => {
    await layBoard([cardWith(1, 'shop/code'), cardWith(2)], [TEAM]);
    await lay([terminal(1), terminal(2)]);
  });

  it('begins at the first stage of it, and the form says so. Its agent is told nothing', async () => {
    await settings({ begins: [{ workflow: 'shop', stage: 'plan', agent: 'second' }] });
    await pick('Shop');
    await key('KeyN', ALT);
    expect([stage(), (find('g-new-terminal textarea') as HTMLTextAreaElement).value, find('g-new-terminal input[name=agent]:checked').parentElement?.textContent.trim()]).toStrictEqual(['At \u201CPlan\u201D of Shop \u00D7', '', 'Second Agent']);
    await write('name', 'coupons');
    expect(await starts()).toStrictEqual({ kind: 'open', agent: 'second', folder: 'C:\\work\\1', name: 'coupons', at: { workflow: 'shop', stage: 'plan' } });
  });

  it('may stand nowhere, and does so among all of them and among those in no workflow', async () => {
    await pick('Shop');
    await press('New terminal');
    await press('\u00D7');
    expect([stage(), await starts()]).toStrictEqual([null, { kind: 'open', agent: 'first', folder: 'C:\\work\\1', name: '' }]);
    await press('Cancel');
    for (const name of ['All', 'In no workflow']) {
      await pick(name);
      await key('KeyN', ALT);
      expect(stage()).toBeNull();
      await press('Cancel');
    }
  });

  it('with an earlier conversation it goes where the card of that is, and nobody says another stage', async () => {
    await pick('Shop');
    await key('KeyN', ALT);
    await vi.waitFor(() => { expect(program.questions('earlier')).toHaveLength(1); }, PATIENTLY);
    await tell('earlier', { conversations: [{ id: 'old', called: 'the old one', note: null, isNamed: true, agoMs: 1000, isOpen: false }] });
    expect(stage()).toBe('At \u201CPlan\u201D of Shop \u00D7');
    find('g-conversations [role=option]', 'the old one').click();
    await page.whenStable();
    expect([stage(), await starts()]).toMatchObject([null, { conversation: { id: 'old' } }]);
    expect(program.deeds.at(-1)).not.toHaveProperty('at');
  });
});
