import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { Address, Settings } from '@gripterm/core';
import type { BoardLetter } from '@gripterm/protocol';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { here } from './system/here';
import { BIG, type TestPage, begin, finish, home, openPage, said, start, stops, windows, withOneTerminal } from './testing/started';

const SOON = { timeout: 40_000 };
beforeEach(begin);
afterEach(finish);

const inData = (...parts: readonly string[]): string => path.join(home, 'data', ...parts);
function write(text: string): void {
  mkdirSync(inData('workflows'), { recursive: true });
  writeFileSync(inData('workflows', 'shop.json'), text);
}
const board = (page: TestPage): BoardLetter | undefined => page.heard.findLast((letter) => letter.kind === 'board');
/** Every card: its number, a * when its terminal is closed, its stage, and ? when that is gone. */
const cards = (page: TestPage): string => (board(page)?.cards ?? []).map(({ address, at, isGone, closed }) => `${address.number}${closed === null ? '' : '*'} ${at?.stage ?? '-'}${isGone ? '?' : ''}`).join(', ');
const lane = (page: TestPage): unknown => board(page)?.lanes.map(({ id, workflow, wrong }) => [id, workflow?.stages.map(({ name }) => name), wrong?.line ?? null]);
/** How the board looks in the window. */
const looks = (page: TestPage): unknown => page.heard.findLast((letter) => letter.kind === 'settings')?.settings.board;
const states = (page: TestPage): readonly string[] => page.desk()?.terminals.map(({ state }) => state.kind) ?? [];

it('a workflow somebody writes by hand comes to the board while the program runs. Broken, gone or mended, it costs nobody their place', async () => {
  void start();
  const { page, terminal } = await withOneTerminal();
  await expect.poll(() => cards(page), SOON).toBe('1 -');
  write('{"stages":["Plan","Code","PR"]}');
  await expect.poll(() => lane(page), SOON).toStrictEqual([['shop', ['Plan', 'Code', 'PR'], null]]);
  expect((await page.ask({ kind: 'place', terminal, at: { workflow: 'shop', stage: 'code' } })).refused).toBeNull();
  await expect.poll(() => cards(page), SOON).toBe('1 code');
  write('{\n"stages":["Plan","Code",]\n}');
  await expect.poll(() => lane(page), SOON).toStrictEqual([['shop', ['Plan', 'Code', 'PR'], 2]]);
  expect(cards(page)).toBe('1 code');
  rmSync(inData('workflows', 'shop.json'));
  await expect.poll(() => cards(page), SOON).toBe('1 -?');
  write('{"stages":["Code","Ship"]}');
  await expect.poll(() => [cards(page), lane(page)], SOON).toStrictEqual(['1 code', [['shop', ['Code', 'Ship'], null]]]);
  // How wide a column is goes into the file, and what somebody has written there by hand meanwhile is not lost for it.
  const pull = async (width: number): Promise<string | null> => (await page.ask({ kind: 'change-workflow', workflow: 'shop', change: { what: 'widths', widths: { stages: width } } })).refused;
  const widths = (): unknown => (JSON.parse(readFileSync(inData('workflows', 'shop.json'), 'utf8')) as { readonly widths?: unknown }).widths;
  expect([await pull(180), widths()]).toStrictEqual([null, { stages: 180 }]);
  write('{"stages":["Code","By hand"]}');
  expect([await pull(200), widths()]).toStrictEqual(['This file was changed meanwhile. The board shows it now: do it once more.', undefined]);
  await expect.poll(() => lane(page), SOON).toStrictEqual([['shop', ['Code', 'By hand'], null]]);
  expect((await page.ask({ kind: 'undo' })).refused).toBe('The file of "shop" was changed since, so that stays as it is.');
  expect((await page.ask({ kind: 'undo' })).refused).toBeNull();
  await expect.poll(() => [cards(page), board(page)?.canUndo], SOON).toStrictEqual(['1 -', false]);
});

it('with whom and with which model the person has begun at a stage is known there from the first word on, and how wide the list is. Both are so the next time too', async () => {
  const settings = (page: TestPage): Settings | undefined => page.heard.findLast((letter) => letter.kind === 'settings')?.settings;
  const begins = (page: TestPage): unknown => settings(page)?.begins;
  const at = { workflow: 'shop', stage: 'code' };
  write('{"stages":["Plan","Code"]}');
  const first = start();
  const { page } = await withOneTerminal();
  await expect.poll(() => lane(page), SOON).toHaveLength(1);
  const { id, full, title } = BIG;
  const { opened } = await page.ask({ kind: 'open', name: 'new', agent: 'stand-in', folder: home, at, works: { model: { id, full, title }, effort: 'high' } });
  await expect.poll(() => states(page), SOON).toStrictEqual(['idle', 'idle']);
  expect(begins(page)).toBeUndefined();
  if (opened !== null) await page.ask({ kind: 'type', terminal: opened, text: 'x' });
  const KNOWN = [{ ...at, agent: 'stand-in', model: 'big', effort: 'high' }];
  await expect.poll(() => begins(page), SOON).toStrictEqual(KNOWN);
  page.write({ kind: 'arrange-list', list: { width: 400 } });
  await expect.poll(() => settings(page)?.list, SOON).toStrictEqual({ width: 400 });
  windows[0]?.end(0);
  await first;
  void start();
  await vi.waitUntil(() => windows.length === 2, SOON);
  const again = await openPage();
  await expect.poll(() => [begins(again), settings(again)?.list], SOON).toStrictEqual([KNOWN, { width: 400 }]);
});

it('the next time everybody stands where they stood, also the card of a closed terminal, and a place nobody can read costs the list nothing', async () => {
  write('{"stages":["Plan","Code","PR"]}');
  const first = start();
  const { page, terminal: one } = await withOneTerminal();
  const opened = async (name: string): Promise<Address> => (await page.ask({ kind: 'open', name, agent: 'stand-in', folder: home })).opened ?? one;
  const [two, three] = [await opened('second'), await opened('third')];
  await expect.poll(() => states(page), SOON).toStrictEqual(['idle', 'idle', 'idle']);
  await page.ask({ kind: 'type', terminal: two, text: 'x' });
  await expect.poll(() => states(page), SOON).toStrictEqual(['idle', 'working', 'idle']);
  for (const [terminal, stage] of [[one, 'plan'], [two, 'code'], [three, 'plan']] as const) await page.ask({ kind: 'place', terminal, at: { workflow: 'shop', stage }, ...(terminal === three ? { before: one } : {}) });
  await page.ask({ kind: 'close', terminal: two });
  await expect.poll(() => cards(page), SOON).toBe('3 plan, 1 plan, 2* code');
  const LOOKS = { open: true, folded: ['shop'], order: ['shop'] };
  page.write({ kind: 'arrange-board', board: LOOKS });
  await expect.poll(() => looks(page), SOON).toStrictEqual(LOOKS);
  windows[0]?.end(0);
  await first;

  const list = readFileSync(inData('desk.json'), 'utf8');
  const broken = list.replace(/"at": \{\s*"workflow": "shop",\s*"stage": "plan"\s*\}/u, '"at": "plan"');
  expect(broken).not.toBe(list);
  writeFileSync(inData('desk.json'), broken);
  // Until those are started again who were running nothing is written down: a start that fails would have forgotten them.
  let before = '';
  void start({ onStop: (stop) => { stops.push(stop); before = readFileSync(inData('desk.json'), 'utf8'); } });
  await expect.poll(() => windows.length, SOON).toBe(2);
  expect(before).toBe(broken);
  const again = await openPage();
  await expect.poll(() => [again.desk()?.terminals.map(({ name }) => name), cards(again)], SOON).toStrictEqual([['task', 'third'], '3 plan, 1 -, 2* code']);
  expect(looks(again)).toStrictEqual(LOOKS);
  // How long they have been there is known too, as far as anybody can read it.
  expect(board(again)?.cards.map(({ spent }) => spent?.map(({ stage, times }) => `${stage} ${times}`))).toStrictEqual([['plan 1'], undefined, ['code 1']]);
  expect(board(again)?.cards.at(-1)?.closed).toMatchObject({ name: 'second', agent: 'stand-in' });
  const copy = readdirSync(inData()).find((name) => name.startsWith('desk.unreadable')) ?? '';
  expect([readFileSync(inData(copy), 'utf8') === broken, said.filter((line) => line.includes(copy)).length]).toStrictEqual([true, 1]);
});

it('a workflow comes to the board, is changed there, goes to the bin with its file, and all of that can be taken back', async () => {
  const bin = vi.spyOn(here, 'recycle').mockResolvedValueOnce({ refused: 'It is too large for the bin.' }).mockImplementation(async (file) => { rmSync(file); return await Promise.resolve(null); });
  const [file, desk] = [inData('workflows', 'our-shop.json'), inData('desk.json')];
  void start();
  const { page, terminal } = await withOneTerminal();
  const does = async (deed: Parameters<TestPage['ask']>[0]): Promise<string | null> => (await page.ask(deed)).refused;
  const change = (what: object): Parameters<TestPage['ask']>[0] => ({ kind: 'change-workflow', workflow: 'our-shop', change: what }) as Parameters<TestPage['ask']>[0];
  expect([await does({ kind: 'add-workflow', text: '{"name":"Our shop","stages":["Plan","Code","PR"]}' }), await does({ kind: 'place', terminal, at: { workflow: 'our-shop', stage: 'code' } })]).toStrictEqual([null, null]);
  expect([await does(change({ what: 'stage', stage: 'code', now: { name: 'Build', say: '/build' } })), await does(change({ what: 'drop-stage', stage: 'code', to: null })), await does(change({ what: 'drop-stage', stage: 'plan', to: null }))]).toStrictEqual([null, 'Terminals stand at this stage. Say first where they go.', null]);
  await expect.poll(() => [lane(page), cards(page)], SOON).toStrictEqual([[['our-shop', ['Build', 'PR'], null]], '1 code']);
  const text = readFileSync(file, 'utf8');
  expect(JSON.parse(text)).toMatchObject({ name: 'Our shop', stages: [{ id: 'code', name: 'Build', say: '/build' }, { id: 'pr', name: 'PR' }] });
  expect((await page.question({ kind: 'workflow', id: 'our-shop' })).told).toStrictEqual({ kind: 'workflow', path: file, text });

  const off = { kind: 'take-workflow-off', workflow: 'our-shop' } as const;
  expect([await does(off), lane(page)]).toStrictEqual(['It is too large for the bin.', [['our-shop', ['Build', 'PR'], null]]]);
  expect(await does(off)).toBeNull();
  await expect.poll(() => [lane(page), cards(page), page.desk()?.terminals.length, existsSync(file)], SOON).toStrictEqual([[], '1 -', 1, false]);
  expect(bin.mock.calls.map(([gone]) => gone)).toStrictEqual([file, file]);
  // Both at once: the second waits for nothing the first has begun.
  expect(await does({ kind: 'undo' })).toBeNull();
  await expect.poll(() => [lane(page), cards(page)], SOON).toStrictEqual([[['our-shop', ['Build', 'PR'], null]], '1 code']);
  expect(readFileSync(file, 'utf8')).toBe(text);
  for (let step = 0; step < 4; step += 1) expect(await does({ kind: 'undo' })).toBeNull();
  await expect.poll(() => [lane(page), cards(page), board(page)?.canUndo, existsSync(file)], SOON).toStrictEqual([[], '1 -', false, false]);
  expect(existsSync(desk)).toBe(true);
});

it('what somebody does while the bin is at work waits for it, so an undo takes back what it was pressed for', async () => {
  const bin = Promise.withResolvers<null>();
  vi.spyOn(here, 'recycle').mockImplementationOnce(async (file) => { rmSync(file); return await bin.promise; });
  write('{"stages":["Plan","Code"]}');
  void start();
  const { page, terminal } = await withOneTerminal();
  await expect.poll(() => lane(page), SOON).toStrictEqual([['shop', ['Plan', 'Code'], null]]);
  await page.ask({ kind: 'add-workflow', text: '{"name":"Second","stages":["A"]}' });
  const undone = page.ask({ kind: 'undo' });
  await expect.poll(() => existsSync(inData('workflows', 'second.json')), SOON).toBe(false);
  const placed = page.ask({ kind: 'place', terminal, at: { workflow: 'shop', stage: 'plan' } });
  // Whatever is no step goes on meanwhile.
  expect((await page.ask({ kind: 'rename', terminal, name: 'another name' })).refused).toBeNull();
  bin.resolve(null);
  expect([(await undone).refused, (await placed).refused]).toStrictEqual([null, null]);
  await expect.poll(() => [lane(page), cards(page), board(page)?.canUndo], SOON).toStrictEqual([[['shop', ['Plan', 'Code'], null]], '1 plan', true]);
});

it('what the person calls done goes from the board into the list of its workflow. The next time it is there, with what was done years ago, and can be opened again', async () => {
  write('{"stages":["Plan","Code"]}');
  const LONG_AGO = { doneAt: Date.parse('2020-05-05T10:00:00Z'), number: 900, name: 'the first one', agent: 'stand-in', folder: home, conversation: null, stands: { at: { workflow: 'shop', stage: 'code' } }, closedAt: 5, stages: [{ name: 'Code', ms: 60_000, times: 1 }] };
  mkdirSync(inData('done'), { recursive: true });
  writeFileSync(inData('done', '2020-05.jsonl'), `${JSON.stringify(LONG_AGO)}\nsomething else\n`);
  const month = inData('done', `${new Date().toISOString().slice(0, 7)}.jsonl`);
  const first = start();
  const { page, terminal } = await withOneTerminal();
  // Nobody gets the number of what was done, also when the list of terminals begins anew.
  expect(terminal.number).toBe(901);
  const does = async (on: TestPage, deed: Parameters<TestPage['ask']>[0]): Promise<unknown> => { const { refused, opened } = await on.ask(deed); return refused ?? opened?.number ?? null; };
  const count = (on: TestPage): number | undefined => board(on)?.lanes[0]?.done;
  const list = async (on: TestPage, behind: number | null): Promise<unknown> => { const { told } = await on.question({ kind: 'done', workflow: 'shop', behind }); return told?.kind === 'done' ? [told.done.map(({ name, stages }) => [name, stages]), told.isMore] : null; };
  await expect.poll(() => count(page), SOON).toBe(0);
  await page.ask({ kind: 'type', terminal, text: 'x' });
  await expect.poll(() => states(page), SOON).toStrictEqual(['working']);
  expect([await does(page, { kind: 'place', terminal, at: { workflow: 'shop', stage: 'code' } }), await does(page, { kind: 'close', terminal }), await does(page, { kind: 'is-done', terminal })]).toStrictEqual([null, null, null]);
  await expect.poll(() => [cards(page), count(page)], SOON).toStrictEqual(['', 1]);
  expect([await list(page, null), await list(page, terminal.number)]).toStrictEqual([[[['task', []]], true], [[['the first one', LONG_AGO.stages]], false]]);
  expect([await does(page, { kind: 'undo' }), readFileSync(month, 'utf8')]).toStrictEqual([null, '']);
  expect([await does(page, { kind: 'is-done', terminal }), JSON.parse(readFileSync(month, 'utf8'))]).toMatchObject([null, { number: terminal.number, name: 'task', stages: [] }]);
  windows[0]?.end(0);
  await first;

  void start();
  await expect.poll(() => windows.length, SOON).toBe(2);
  const again = await openPage();
  await expect.poll(() => count(again), SOON).toBe(1);
  expect([await does(again, { kind: 'drop-done', terminal: { ...terminal, number: 900 } }), readFileSync(inData('done', '2020-05.jsonl'), 'utf8')]).toStrictEqual([null, 'something else\n']);
  expect(readFileSync(inData('log.txt'), 'utf8')).toContain('1 of 2 lines of what was done in 2020-05 cannot be read');
  expect(await does(again, { kind: 'open-again', terminal })).toBe(902);
  await expect.poll(() => [cards(again), count(again), readFileSync(month, 'utf8')], SOON).toStrictEqual(['902 code', undefined, '']);
});

it('a piece of work for later lies on the board without a terminal, also the next time. Its agent begins with what was written then, and when it is closed the card stays', async () => {
  write('{"stages":[{"name":"Plan","say":"/plan {name}"},"Code"]}');
  const first = start();
  const { page, terminal } = await withOneTerminal();
  const later = (on: TestPage): unknown => board(on)?.cards.flatMap(({ address, at, closed }) => (closed?.begins === undefined ? [] : [[address.number, at?.stage, closed.name, closed.begins]]));
  const put = { kind: 'put-down', name: 'SHOP-9', agent: 'stand-in', folder: home, at: { workflow: 'shop', stage: 'plan' } } as const;
  await expect.poll(() => lane(page), SOON).toHaveLength(1);
  expect([await page.ask(put), await page.ask({ ...put, name: 'the prices', words: 'look at them' })]).toMatchObject([{ refused: null, opened: null, isStep: true }, { refused: null }]);
  await expect.poll(() => [later(page), page.desk()?.terminals.length], SOON).toStrictEqual([[[2, 'plan', 'SHOP-9', '/plan SHOP-9'], [3, 'plan', 'the prices', 'look at them']], 1]);
  expect([(await page.question({ kind: 'task', number: 3 })).told, (await page.question({ kind: 'task', number: terminal.number })).refused]).toStrictEqual([{ kind: 'task', name: 'the prices', agent: 'stand-in', folder: home, works: null, words: 'look at them' }, 'This card is not there any more: somebody has begun with it, or has taken it off the board.']);
  windows[0]?.end(0);
  await first;

  void start();
  await expect.poll(() => windows.length, SOON).toBe(2);
  const again = await openPage();
  await expect.poll(() => later(again), SOON).toStrictEqual([[2, 'plan', 'SHOP-9', '/plan SHOP-9'], [3, 'plan', 'the prices', 'look at them']]);
  const { opened } = await again.ask({ kind: 'go-on', terminal: { ...terminal, number: 2 }, fresh: false });
  expect(opened?.number).toBe(4);
  await expect.poll(() => [cards(again), again.desk()?.terminals.at(-1)?.name], SOON).toStrictEqual(['1 -, 4 plan, 3* plan', 'SHOP-9']);
  if (opened !== null) await again.ask({ kind: 'close', terminal: opened });
  await expect.poll(() => cards(again), SOON).toBe('1 -, 4* plan, 3* plan');
});
