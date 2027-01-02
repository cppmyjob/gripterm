import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { USUAL_SETTINGS } from '@gripterm/core';
import type { PageLetter, ProgramLetter } from '@gripterm/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { here } from './system/here';
import { BIG, ROOM, type TestPage, begin, chooses, finish, home, openPage, said, start, stops, windows, withOneTerminal } from './testing/started';

const SOON = { timeout: 40_000 };
beforeEach(begin);
afterEach(finish);

const states = (page: TestPage): readonly string[] => page.desk()?.terminals.map(({ state }) => state.kind) ?? [];
const alive = (pid: number): boolean => { try { return process.kill(pid, 0); } catch { return false; } };

describe('from the start to the end', () => {
  it('a terminal is opened, tells its state, takes keys, and is gone with the window', async () => {
    const run = start();
    const { page, terminal, pid } = await withOneTerminal();
    expect(page.desk()).toMatchObject({ version: { number: '0.1.0', commit: 'abc1234' }, machine: { name: 'My computer' }, folder: home, agents: [{ kind: 'stand-in', title: 'Stand-in', mark: { letters: 'SI' }, found: true }] });
    expect(page.screen()).toContain('hello new');
    await expect.poll(() => states(page), SOON).toStrictEqual(['idle']);
    page.write({ kind: 'command', id: 'key', deed: { kind: 'type', terminal, text: 'x' } });
    await expect.poll(() => page.screen(), SOON).toContain('got x.');
    await expect.poll(() => states(page), SOON).toStrictEqual(['working']);
    windows[0]?.end(0);
    expect(await run).toBe(0);
    await expect.poll(() => alive(pid), SOON).toBe(false);
  });

  it('words for the line of its agent are put there, and the answer says why when they are not', async () => {
    void start();
    const { page, terminal } = await withOneTerminal();
    await expect.poll(() => states(page), SOON).toStrictEqual(['idle']);
    expect((await page.ask({ kind: 'put', terminal, text: 'a.md', send: false })).refused).toBeNull();
    await expect.poll(() => page.screen(), SOON).toContain('got a.md.');
    expect((await page.ask({ kind: 'put', terminal, text: 'x\ny', send: false })).refused).toBe('Only a line of text can be put there.');
  });

  it('the next time the list is there and those who were running go on', async () => {
    const first = start();
    await withOneTerminal();
    windows[0]?.end(0);
    await first;
    void start();
    await expect.poll(() => windows.length, SOON).toBe(2);
    const page = await openPage();
    await expect.poll(() => page.desk()?.terminals.map(({ name }) => name), SOON).toStrictEqual(['task']);
    page.write({ kind: 'watch', terminal: page.desk()?.terminals[0]?.address ?? { machine: '', number: 0 } });
    page.write(ROOM);
    await expect.poll(() => page.screen(), SOON).toContain('hello again true');
  });

  it('the next time it is known where the person was, and that one is started first. Whoever was at work then was cut off', async () => {
    const first = start();
    const { page, terminal: one } = await withOneTerminal();
    const two = (await page.ask({ kind: 'open', name: 'second', agent: 'stand-in', folder: home })).opened ?? one;
    page.write({ kind: 'watch', terminal: two });
    await expect.poll(() => states(page), SOON).toStrictEqual(['idle', 'idle']);
    await page.ask({ kind: 'type', terminal: one, text: 'x' });
    await expect.poll(() => states(page), SOON).toStrictEqual(['working', 'idle']);
    windows[0]?.end(0);
    await first;
    writeFileSync(path.join(home, 'data/log.txt'), '');
    void start();
    await expect.poll(() => windows.length, SOON).toBe(2);
    const next = await openPage();
    await expect.poll(() => next.desk()?.terminals.map(({ reason }) => [reason?.kind, reason?.isEarlier]), SOON).toStrictEqual([['cut-off', true], [undefined, undefined]]);
    expect(next.heard[0]).toStrictEqual({ kind: 'settings', settings: { ...USUAL_SETTINGS, inFront: two } });
    expect([...readFileSync(path.join(home, 'data/log.txt'), 'utf8').matchAll(/terminal (?<number>\d+): starting/gu)].map((line) => Number(line.groups?.number))).toStrictEqual([two.number, one.number]);
  });

  it('a page asks which conversations an agent has had in a folder, and a terminal goes on with one of them. What is noted there is remembered when it is closed', async () => {
    void start();
    const page = await openPage();
    page.write(ROOM);
    const { told } = await page.question({ kind: 'earlier', agent: 'stand-in', folder: home });
    expect(told).toMatchObject({ conversations: [{ id: 'c1', called: `said in ${path.basename(home)}`, isOpen: false }] });
    const terminal = (await page.ask({ kind: 'open', name: '', agent: 'stand-in', folder: home, conversation: { id: 'c1', called: 'said before' } })).opened;
    page.write({ kind: 'watch', terminal: terminal ?? { machine: '', number: 0 } });
    await expect.poll(() => page.screen(), SOON).toContain('hello again true');
    expect(page.desk()?.terminals.map(({ name }) => name)).toStrictEqual(['said before']);
    expect((await page.question({ kind: 'earlier', agent: 'stand-in', folder: home })).told).toMatchObject({ conversations: [{ isOpen: true, note: null }] });
    if (terminal === null) throw new Error('nothing was opened');
    await page.ask({ kind: 'note', terminal, note: 'waits for Ben' });
    await page.ask({ kind: 'let-go', terminal });
    expect((await page.question({ kind: 'earlier', agent: 'stand-in', folder: home })).told).toMatchObject({ conversations: [{ isOpen: false, note: 'waits for Ben' }] });
    expect(JSON.parse(readFileSync(path.join(home, 'data/conversations/stand-in/c1.json'), 'utf8'))).toMatchObject({ name: 'said before', folder: home, note: 'waits for Ben' });
  });

  it('a page asks which models an agent offers, and its program starts with the one that was chosen. The list says which one that is', async () => {
    void start();
    const { page } = await withOneTerminal();
    expect((await page.question({ kind: 'models', agent: 'stand-in' })).told).toStrictEqual({ kind: 'models', models: [BIG] });
    const { id, full, title } = BIG;
    const terminal = (await page.ask({ kind: 'open', name: '', agent: 'stand-in', folder: home, conversation: { id: 'c2', called: 'chosen' }, works: { model: { id, full, title }, effort: 'high' } })).opened ?? { machine: '', number: 0 };
    page.write({ kind: 'watch', terminal });
    await expect.poll(() => page.screen(), SOON).toContain('effort high.');
    await expect.poll(() => page.desk()?.terminals.map(({ works }) => works), SOON).toStrictEqual([null, 'Big, high']);
  });

  it('a program that ends by itself is told with its code', async () => {
    void start();
    const { page, terminal } = await withOneTerminal();
    await page.ask({ kind: 'type', terminal, text: 'q' });
    await expect.poll(() => page.desk()?.terminals[0]?.state, SOON).toStrictEqual({ kind: 'stopped', code: 7, why: null });
  });
});

describe('what may go wrong', () => {
  it('the window does not open: it is said, and the program ends with an error', async () => {
    const run = start();
    await expect.poll(() => windows.length, SOON).toBe(1);
    windows[0]?.end(0);
    expect(await run).toBe(1);
    expect(said).toContain('The window did not open.');
  });

  it('a second program on the same folder leaves, and the first opens its window again when nobody can see it', async () => {
    void start();
    await expect.poll(() => windows.length, SOON).toBe(1);
    expect(await start()).toBe(0);
    expect(said).toContain('Gripterm is open already, or it is being updated.');
    await expect.poll(() => windows.length, SOON).toBe(2);
    expect(windows[0]?.closed).toBe(true);
  });

  it('a second program changes nothing while the window can be seen', async () => {
    void start();
    await openPage();
    await start();
    expect([windows.length, said]).toStrictEqual([1, ['Gripterm is open already, or it is being updated.']]);
    for (const window of windows) window.comes = true;
    await start();
    expect([windows.length, said.length]).toStrictEqual([1, 1]);
  });

  it('a second program brings the window of the first to the front where only it may do that, and says something only when it cannot', async () => {
    const front = vi.spyOn(here, 'toFront').mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    void start();
    await openPage();
    for (const window of windows) window.comes = 4711;
    await start();
    expect([said, front.mock.calls.map(([program]) => program)]).toStrictEqual([[], [4711]]);
    await start();
    expect([windows.length, said, front.mock.calls.length]).toStrictEqual([1, ['Gripterm is open already, or it is being updated.'], 2]);
    front.mockRestore();
  });

  it('the list cannot be read: the person hears where it is now', async () => {
    mkdirSync(path.join(home, 'data'));
    writeFileSync(path.join(home, 'data/desk.json'), '{');
    void start();
    const page = await openPage();
    await expect.poll(() => page.desk()?.terminals, SOON).toStrictEqual([]);
    expect(said.join()).toMatch(/could not be read.*desk\.unreadable-\d+\.json/u);
  });

  it('the list cannot be written: the agents go on and end as always, and the person hears of it when nobody can try again', async () => {
    const run = start();
    await expect.poll(() => windows.length, SOON).toBe(1);
    mkdirSync(path.join(home, 'data/desk.json'));
    const { page, terminal, pid } = await withOneTerminal();
    await page.ask({ kind: 'rename', terminal, name: 'other' });
    await expect.poll(() => page.desk()?.terminals[0]?.name, SOON).toBe('other');
    const refusals = (): number => said.filter((line) => line.includes('The list of terminals could not be written')).length;
    expect(refusals()).toBe(0);
    windows[0]?.end(0);
    expect([await run, refusals()]).toStrictEqual([0, 1]);
    await expect.poll(() => alive(pid), SOON).toBe(false);
  });

  it('a program that is started while the first one closes takes its place', async () => {
    const first = start();
    await withOneTerminal();
    windows[0]?.end(0);
    void start();
    expect(await first).toBe(0);
    await expect.poll(() => windows.length, SOON).toBe(2);
    const page = await openPage();
    await expect.poll(() => page.desk()?.terminals.map(({ name }) => name), SOON).toStrictEqual(['task']);
  });

  it('somebody stops the program from outside: the list is written and the window is closed', async () => {
    const run = start();
    await withOneTerminal();
    stops[0]?.(1, 'nobody thought of this');
    expect(await run).toBe(1);
    expect(said).toContain('Gripterm has to stop: nobody thought of this');
    expect(windows[0]?.closed).toBe(true);
    expect(JSON.parse(readFileSync(path.join(home, 'data/desk.json'), 'utf8'))).toMatchObject({ terminals: [{ name: 'task', running: true, conversation: 'c1' }] });
  });
});

describe('how big things are in the window', () => {
  const LARGER: PageLetter = { kind: 'turn', setting: 'terminalText', way: 'up' };
  const now = (terminalText: number): ProgramLetter => ({ kind: 'settings', settings: { ...USUAL_SETTINGS, terminalText } });
  const toldFirst = async (): Promise<ProgramLetter | undefined> => {
    const { heard } = await openPage();
    await expect.poll(() => heard.length, SOON).toBeGreaterThan(0);
    return heard[0];
  };

  it('is told before the desk, holds for every page when one of them changes it, and is so the next time', async () => {
    const first = start();
    const [page, other] = [await openPage(), await openPage()];
    await expect.poll(() => page.heard.slice(0, 4), SOON).toMatchObject([now(14), { kind: 'themes' }, { kind: 'board' }, { kind: 'desk' }]);
    // Somebody holds the key down: every press counts, also those that come before the answer.
    for (let press = 0; press < 4; press += 1) page.write(LARGER);
    await expect.poll(() => [page.heard.at(-1), other.heard.at(-1)], SOON).toStrictEqual([now(18), now(18)]);
    expect(await toldFirst()).toStrictEqual(now(18));
    windows[0]?.end(0);
    await first;
    void start();
    await expect.poll(() => windows.length, SOON).toBe(2);
    expect(await toldFirst()).toStrictEqual(now(18));
  });

  it('and where the files are is remembered with it, and how Markdown opens', async () => {
    const first = start();
    const page = await openPage();
    const files = { open: true, width: 700 };
    page.write({ kind: 'arrange', files });
    page.write({ kind: 'markdown', opens: 'read' });
    await expect.poll(() => page.heard.at(-1), SOON).toStrictEqual({ kind: 'settings', settings: { ...USUAL_SETTINGS, files, markdown: 'read' } });
    windows[0]?.end(0);
    await first;
    void start();
    await expect.poll(() => windows.length, SOON).toBe(2);
    expect(await toldFirst()).toStrictEqual({ kind: 'settings', settings: { ...USUAL_SETTINGS, files, markdown: 'read' } });
  });

  it('is as usual when the file cannot be read, and the person hears where it is now', async () => {
    mkdirSync(path.join(home, 'data'));
    writeFileSync(path.join(home, 'data/settings.json'), '{');
    void start();
    expect(await toldFirst()).toStrictEqual(now(14));
    expect(said.join()).toMatch(/settings could not be read.*settings\.unreadable-\d+\.json/u);
  });

  it('is as usual when somebody else holds the file: that is said, the window opens all the same, and nobody writes over what could not be read', async () => {
    // A folder in its place refuses to be read in the same way, and on every system.
    mkdirSync(path.join(home, 'data/settings.json'), { recursive: true });
    void start();
    const page = await openPage();
    page.write(LARGER);
    await expect.poll(() => page.heard.at(-1), SOON).toStrictEqual(now(15));
    expect(said).toStrictEqual([expect.stringMatching(/^The settings could not be read, so everything has its usual size\. What is changed now holds until the window is closed\. .*EISDIR/u)]);
  });

  it('holds until the end when it cannot be written, and that is said then', async () => {
    const run = start();
    await expect.poll(() => windows.length, SOON).toBe(1);
    mkdirSync(path.join(home, 'data/settings.json'));
    const page = await openPage();
    for (const letter of [LARGER, LARGER]) page.write(letter);
    await expect.poll(() => page.heard.at(-1), SOON).toStrictEqual(now(16));
    const refusals = (): number => said.filter((line) => line.includes('The settings could not be written')).length;
    expect(refusals()).toBe(0);
    windows[0]?.end(0);
    expect([await run, refusals()]).toStrictEqual([0, 1]);
  });
});

it('the folder where the browser had signed in is thrown away, and the log says so', async () => {
  const old = path.join(home, 'data/window');
  mkdirSync(old, { recursive: true });
  writeFileSync(path.join(old, 'Local State'), '{}');
  void start();
  await expect.poll(() => readFileSync(path.join(home, 'data/log.txt'), 'utf8'), SOON).toContain('an old folder of the window was thrown away, the browser had signed in there: window');
  expect(existsSync(old)).toBe(false);
});

it('a folder is chosen in a window of the system, and that window does not outlive the program', async () => {
  const run = start();
  const page = await openPage();
  page.write({ kind: 'browse', id: 'b', folder: '/work' });
  await expect.poll(() => page.heard.at(-1), SOON).toStrictEqual({ kind: 'browsed', id: 'b', folder: '/work/chosen', refused: null });
  // A page of the test before may have gone only now.
  const since = chooses.indexOf('/work');
  expect(since).not.toBe(-1);
  windows[0]?.end(0);
  await run;
  expect(chooses.slice(since)).toContain('nobody');
});

it('the log says what happened and nothing that was on a screen or typed', async () => {
  const run = start();
  const { page, terminal } = await withOneTerminal();
  // Of two titles in a row Windows may hand on only the last one.
  await expect.poll(() => states(page), SOON).toStrictEqual(['idle']);
  await page.ask({ kind: 'type', terminal, text: 'secret' });
  await expect.poll(() => page.screen(), SOON).toContain('got secret.');
  windows[0]?.end(0);
  await run;
  const log = readFileSync(path.join(home, 'data/log.txt'), 'utf8');
  expect(log).toMatch(/gripterm 0\.1\.0 \(abc1234\) started/u);
  expect(log).toMatch(/the window opens/u);
  expect(log).toMatch(/terminal 1: idle/u);
  expect(log).toMatch(/stopped/u);
  expect(log).not.toMatch(/secret|hello/u);
});

it('the log says how long the end took: when the page went, when the window was closed and when everything was over', async () => {
  const run = start();
  const { page } = await withOneTerminal();
  page.leave();
  const log = (): string => readFileSync(path.join(home, 'data/log.txt'), 'utf8');
  await expect.poll(log, SOON).toMatch(/a page has gone/u);
  windows[0]?.end(0);
  await run;
  expect([...log().matchAll(/a page has gone|the window is closed|stopped$/gmu)].map(([line]) => line)).toStrictEqual(['a page has gone', 'the window is closed', 'stopped']);
});
