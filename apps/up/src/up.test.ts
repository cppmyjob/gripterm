import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { type Address, type Agent, type Deed, USUAL_SETTINGS } from '@gripterm/core';
import { type DeskLetter, type PageLetter, type ProgramLetter, readProgramLetter, writeLetter } from '@gripterm/protocol';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { type UpOptions, up } from './up';

const SOON = { timeout: 15_000 };

/** A small program in the place of an agent: it writes its state into its title and answers every key. */
const SCRIPT = `const say = (state) => process.stdout.write('\\x1b]0;' + state + '\\x07');
process.stdin.setRawMode(true); process.stdout.write('hello ' + process.argv[1] + ' pid ' + process.pid + '.'); say('idle');
process.stdin.on('data', (key) => { if (String(key) === 'q') process.exit(7); say('working'); process.stdout.write('got ' + key + '.'); });`;

const STAND_IN: Agent = {
  kind: 'stand-in', title: 'Stand-in', command: 'node',
  launch: async ({ conversation, freshId }) => await Promise.resolve({
    args: ['-e', SCRIPT, conversation === null ? 'new' : `again ${conversation.id === 'c1'}`], env: {}, conversation: conversation?.id ?? (freshId === '' ? '' : 'c1'),
    follow: ({ onTitle }, tell) => {
      onTitle((title) => { if (title === 'idle' || title === 'working') tell({ kind: 'state', state: { kind: title } }); });
      return () => undefined;
    },
  }),
};

let home = '';
let windows: { readonly address: string; readonly end: (code: number) => void; closed: boolean }[] = [];
let said: string[] = [];
/** Where the window for folders was opened, and when it was closed. */
let chooses: string[] = [];
const pages: WebSocket[] = [];
const stops: ((code: number, why?: string) => void)[] = [];
const runs: Promise<number>[] = [];

beforeEach(() => {
  home = mkdtempSync(path.join(tmpdir(), 'gripterm-up-'));
  mkdirSync(path.join(home, 'page'));
  writeFileSync(path.join(home, 'page/index.html'), '<html></html>');
  windows = [];
  said = [];
  chooses = [];
});
afterEach(async () => {
  for (const page of pages.splice(0)) page.terminate();
  for (const stop of stops.splice(0)) stop(0);
  await Promise.all(runs.splice(0));
  rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

async function start(over: Partial<UpOptions> = {}): Promise<number> {
  const run = up({
    env: { ...process.env, GRIPTERM_HOME: path.join(home, 'data') }, home, machineName: 'My computer', version: { number: '0.1.0', commit: 'abc1234' }, folder: home, windowsBuild: null, agents: [STAND_IN],
    keeperFile: fileURLToPath(new URL('./keeper.ts', import.meta.url)), pageFolder: path.join(home, 'page'),
    openWindow: (address) => {
      let end = (_code: number): void => undefined;
      const window = { address, end: (code: number): void => { end(code); }, closed: false };
      windows.push(window);
      return { onEnd: (listener) => { end = listener; }, close: () => { window.closed = true; } };
    },
    folders: { ask: async (near) => { chooses.push(near); return await Promise.resolve({ folder: `${near}/chosen`, refused: null }); }, close: () => { chooses.push('nobody'); } },
    say: (line) => { said.push(line); },
    onStop: (stop) => { stops.push(stop); },
    ...over,
  });
  runs.push(run);
  return await run;
}

/** A page, as far as the program can tell. */
interface TestPage { readonly heard: ProgramLetter[]; readonly write: (letter: PageLetter) => void; readonly desk: () => DeskLetter | undefined; readonly screen: () => string; readonly ask: (deed: Deed) => Promise<Extract<ProgramLetter, { kind: 'answer' }>> }
async function openPage(): Promise<TestPage> {
  await expect.poll(() => windows.length, SOON).toBeGreaterThan(0);
  const { origin, hash, port } = new URL(windows.at(-1)?.address ?? '');
  const socket = new WebSocket(`ws://127.0.0.1:${port}/letters`, ['gripterm', hash.slice(1)], { origin });
  pages.push(socket);
  const heard: ProgramLetter[] = [];
  socket.on('message', (data) => { const reading = readProgramLetter((data as Buffer).toString()); if (reading.ok) heard.push(reading.letter); });
  await new Promise((resolve, reject) => { socket.once('open', resolve).once('error', reject); });
  const write = (letter: PageLetter): void => { socket.send(writeLetter(letter)); };
  let asked = 0;
  return {
    heard, write,
    desk: () => heard.findLast((letter) => letter.kind === 'desk'),
    screen: () => heard.flatMap((letter) => (letter.kind === 'screen' && letter.part.kind !== 'size' ? [letter.part.text] : [])).join(''),
    ask: async (deed) => {
      asked += 1;
      const id = `${asked}`;
      write({ kind: 'command', id, deed });
      await expect.poll(() => heard.some((letter) => letter.kind === 'answer' && letter.id === id), SOON).toBe(true);
      const answer = heard.find((letter) => letter.kind === 'answer' && letter.id === id);
      if (answer?.kind !== 'answer') throw new Error('no answer');
      return answer;
    },
  };
}
const ROOM: PageLetter = { kind: 'room', size: { cols: 90, rows: 20 } };
const states = (page: TestPage): readonly string[] => page.desk()?.terminals.map(({ state }) => state.kind) ?? [];
const alive = (pid: number): boolean => { try { return process.kill(pid, 0); } catch { return false; } };

async function withOneTerminal(): Promise<{ readonly page: TestPage; readonly terminal: Address; readonly pid: number }> {
  const page = await openPage();
  page.write(ROOM);
  const { refused, opened } = await page.ask({ kind: 'open', name: 'task', agent: 'stand-in', folder: home });
  if (opened === null) throw new Error(refused ?? 'nothing was opened');
  page.write({ kind: 'watch', terminal: opened });
  await expect.poll(() => page.screen(), SOON).toMatch(/pid \d+\./u);
  return { page, terminal: opened, pid: Number(/pid (\d+)\./u.exec(page.screen())?.[1]) };
}

describe('from the start to the end', () => {
  it('a terminal is opened, tells its state, takes keys, and is gone with the window', async () => {
    const run = start();
    const { page, terminal, pid } = await withOneTerminal();
    expect(page.desk()).toMatchObject({ version: { number: '0.1.0', commit: 'abc1234' }, machine: { name: 'My computer' }, folder: home, agents: [{ kind: 'stand-in', title: 'Stand-in', found: true }] });
    expect(page.screen()).toContain('hello new');
    await expect.poll(() => states(page), SOON).toStrictEqual(['idle']);
    page.write({ kind: 'command', id: 'key', deed: { kind: 'type', terminal, text: 'x' } });
    await expect.poll(() => page.screen(), SOON).toContain('got x.');
    await expect.poll(() => states(page), SOON).toStrictEqual(['working']);
    windows[0]?.end(0);
    expect(await run).toBe(0);
    await expect.poll(() => alive(pid), SOON).toBe(false);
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
    expect(windows).toHaveLength(1);
  });

  it('the list cannot be read: the person hears where it is now', async () => {
    mkdirSync(path.join(home, 'data'));
    writeFileSync(path.join(home, 'data/desk.json'), '{');
    void start();
    const page = await openPage();
    await expect.poll(() => page.desk()?.terminals, SOON).toStrictEqual([]);
    expect(said.join()).toMatch(/could not be read.*desk\.unreadable-\d+\.json/u);
  });

  it('the list cannot be written: it is said once, and the agents go on and end as always', async () => {
    const run = start();
    await expect.poll(() => windows.length, SOON).toBe(1);
    mkdirSync(path.join(home, 'data/desk.json'));
    const { page, terminal, pid } = await withOneTerminal();
    await page.ask({ kind: 'rename', terminal, name: 'other' });
    await expect.poll(() => page.desk()?.terminals[0]?.name, SOON).toBe('other');
    expect(said.filter((line) => line.includes('could not be written'))).toHaveLength(1);
    windows[0]?.end(0);
    expect(await run).toBe(0);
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
    await expect.poll(() => page.heard.slice(0, 2), SOON).toMatchObject([now(14), { kind: 'desk' }]);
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

  it('holds until the end when it cannot be written, and that is said once', async () => {
    void start();
    await expect.poll(() => windows.length, SOON).toBe(1);
    mkdirSync(path.join(home, 'data/settings.json'));
    const page = await openPage();
    for (const letter of [LARGER, LARGER]) page.write(letter);
    await expect.poll(() => page.heard.at(-1), SOON).toStrictEqual(now(16));
    expect(said.filter((line) => line.includes('The settings could not be written'))).toHaveLength(1);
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
