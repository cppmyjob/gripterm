import type { AgentNews, Launch, News, Running } from '@gripterm/core';
import type { ScreenPart } from '@gripterm/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Program } from '../programs/ask';
import { SILENT } from '../testing/silent';
import type { Hears } from './kept-program';
import { Place } from './place';

const ESC = '\u001B';
const CURSOR = new RegExp(`${ESC}\\[\\d+;\\d+H`, 'gu');
const SIZE = { cols: 40, rows: 6 };
const PROGRAM: Program = { file: 'agent', args: [], folder: '/work', env: {} };

/** A program behind its keeper, without either of them. */
class PretendProgram {
  public readonly did: string[] = [];
  public readonly hears: Hears;

  constructor(hears: Hears) {
    this.hears = hears;
  }

  public write(text: string): void { this.did.push(`write ${JSON.stringify(text)}`); }
  public resize({ cols, rows }: { cols: number; rows: number }): void { this.did.push(`size ${cols}x${rows}`); }
  public hold(on: boolean): void { this.did.push(on ? 'hold' : 'let go'); }
  public stop(): void { this.did.push('stop'); }
}

/** An agent whose thoughts are said by the test. */
class PretendAgent {
  public running: Running | null = null;
  public stopped = 0;
  public tell: (news: AgentNews) => void = () => undefined;
  public readonly follow: Launch['follow'] = (running, tell) => {
    this.running = running;
    this.tell = tell;
    return () => { this.stopped += 1; };
  };
}

let programs: PretendProgram[] = [];
let news: News[] = [];
let agent = new PretendAgent();
/** What was on the screen that may be the name of a file. */
let named: (readonly string[])[] = [];
const ask = vi.fn(async () => await Promise.resolve('asked'));

const newPlace = (): Place => new Place({
  size: SIZE, windowsBuild: null, learn: (one) => { news.push(one); }, asks: () => undefined, gave: () => undefined, named: (words) => { named.push(words); },
  start: (_program, _size, hears) => { const program = new PretendProgram(hears); programs.push(program); return program; },
});
let place = newPlace();
beforeEach(() => {
  programs = [];
  news = [];
  named = [];
  agent = new PretendAgent();
  place = newPlace();
});
afterEach(() => { vi.useRealTimers(); place.close(); });

/** What the program around it knows of its agent. */
const following = (): Parameters<Place['run']>[1] => ({ follow: agent.follow, ask, reads: { ...SILENT, line: ({ rows: [first = ''] }) => (first.startsWith('> ') ? first.slice('> '.length).trim() : null) } });
const run = (): PretendProgram => {
  place.run(PROGRAM, following());
  const program = programs.at(-1);
  if (program === undefined) throw new Error('nothing was started');
  program.hears.started(77);
  return program;
};
const pause = async (ms: number): Promise<void> => { await new Promise((resolve) => { setTimeout(resolve, ms); }); };
/** The screen has read everything it was given so far, and what travels together has been sent. A closed place reads nothing more. */
const settled = async (): Promise<void> => {
  await Promise.race([new Promise<void>((resolve) => { place.watch(crypto.randomUUID(), () => { resolve(); }); }), pause(3000)]);
  await pause(15);
};
function viewer(): { readonly parts: ScreenPart[]; readonly words: () => string } {
  const parts: ScreenPart[] = [];
  // Where the cursor stands in a picture is tested with the screen.
  return { parts, words: () => parts.map((part) => (part.kind === 'size' ? `[${part.size.cols}]` : part.text)).join('|').replaceAll(CURSOR, '') };
}

describe('names of files', () => {
  it('are read off the screen while an agent works, with those that are only in a link', async () => {
    const program = run();
    program.hears.text('old.ts ');
    agent.tell({ kind: 'state', state: { kind: 'working' } });
    program.hears.text(`wrote src/a.ts ${ESC}]8;;file:///work/b.ts\u0007b${ESC}]8;;\u0007`);
    await expect.poll(() => named, { timeout: 40_000 }).toStrictEqual([['/work/b.ts', 'old.ts', 'src/a.ts']]);
    program.hears.ended(0, null);
    expect(named).toHaveLength(2);
    expect(news.map(({ kind }) => kind)).toStrictEqual(['state', 'ended']);
  });
});

it('that somebody has begun to write to the agent is told, and no more than that. After another start nothing is begun', async () => {
  const program = run();
  program.hears.text('> ');
  place.type('fix');
  program.hears.text('fix');
  const line = (): readonly News[] => news.filter(({ kind }) => kind === 'line');
  await expect.poll(line, { timeout: 40_000 }).toStrictEqual([{ kind: 'line', isBegun: true }]);
  run().hears.text('> ');
  place.type('x');
  await expect.poll(line, { timeout: 40_000 }).toStrictEqual([{ kind: 'line', isBegun: true }, { kind: 'line', isBegun: false }]);
});

it.each([['stays', []], ['goes to another terminal', ['\u001B[O']], ['comes back', ['\u001B[O', '\u001B[I']]])('after Enter an answer that is only half drawn is not taken for something begun when the person %s: that the terminal tells of it is no key', async (_what, reports) => {
  const { hears } = run();
  const line = (): readonly News[] => news.filter(({ kind }) => kind === 'line');
  hears.text('> ');
  place.type('\r');
  for (const report of reports) place.type(report);
  await expect.poll(line, { timeout: 40_000 }).toStrictEqual([{ kind: 'line', isBegun: false }]);
  hears.text('what was said before');
  await new Promise((resolve) => { setTimeout(resolve, 1500); });
  expect(line()).toStrictEqual([{ kind: 'line', isBegun: false }]);
});

describe('a page that looks at a terminal', () => {
  it('sees what was there and what comes', async () => {
    const program = run();
    program.hears.text('before ');
    const page = viewer();
    place.watch('page', (part) => { page.parts.push(part); });
    program.hears.text('after');
    await settled();
    expect(page.words()).toBe('before |after');
  });

  it('never sees half of a sequence, however the output was cut', async () => {
    const program = run();
    const page = viewer();
    place.watch('page', (part) => { page.parts.push(part); });
    await settled();
    program.hears.text(`${ESC}[3`);
    program.hears.text('1mred');
    await settled();
    expect(page.words()).toBe(`|${ESC}[31mred`);
  });

  it('goes on looking when the program is started again: a new one begins with a new picture', async () => {
    const first = run();
    const page = viewer();
    place.watch('page', (part) => { page.parts.push(part); });
    first.hears.text('first');
    await settled();
    first.hears.ended(0, null);
    run().hears.text('second');
    await settled();
    expect(page.parts.filter(({ kind }) => kind === 'whole')).toHaveLength(2);
    expect(page.words().endsWith('|second')).toBe(true);
  });

  it('may look before anything runs, and still sees the last words of what has ended', async () => {
    const early = viewer();
    place.watch('early', (part) => { early.parts.push(part); });
    const program = run();
    program.hears.text('last words');
    program.hears.ended(1, null);
    const late = viewer();
    place.watch('late', (part) => { late.parts.push(part); });
    await settled();
    expect(early.words()).toContain('last words');
    expect(late.words()).toBe('last words');
  });

  it('sees nothing more when it looks away, and one page never looks twice', async () => {
    const program = run();
    const page = viewer();
    place.watch('page', (part) => { page.parts.push(part); });
    place.watch('page', (part) => { page.parts.push(part); });
    await settled();
    expect(page.parts).toHaveLength(1);
    place.unwatch('page');
    program.hears.text('unseen');
    await settled();
    expect(page.parts).toHaveLength(1);
  });

  it('is told of a new size where it belongs in the stream', async () => {
    const program = run();
    const page = viewer();
    place.watch('page', (part) => { page.parts.push(part); });
    await settled();
    program.hears.text('a');
    place.resize({ cols: 50, rows: 10 });
    program.hears.text('b');
    await settled();
    expect(page.words()).toBe('|a|[50]|b');
    expect(program.did).toContain('size 50x10');
  });

  it('a size it has already is no news to anybody', () => {
    const program = run();
    place.resize(SIZE);
    expect(program.did).toStrictEqual([]);
  });
});

describe('a person and the program', () => {
  it('keys go to the program, and the agent hears that somebody typed', () => {
    const program = run();
    let typed = 0;
    agent.running?.onTyped(() => { typed += 1; });
    place.type('y');
    expect(program.did).toStrictEqual(['write "y"']);
    expect(typed).toBe(1);
  });

  it('the screen answers what the program asks its terminal', async () => {
    const program = run();
    program.hears.text(`${ESC}[6n`);
    await settled();
    expect(program.did).toStrictEqual([`write ${JSON.stringify(`${ESC}[1;1R`)}`]);
  });

  it('after the end nothing reaches it, not even an answer of the screen', async () => {
    const program = run();
    program.hears.text(`${ESC}[6n`);
    program.hears.ended(0, null);
    place.type('y');
    place.resize({ cols: 50, rows: 10 });
    await settled();
    expect(program.did).toStrictEqual([]);
  });
});

describe('what becomes known', () => {
  it('the agent gets its number, its titles and the movement of its screen', async () => {
    const program = run();
    const heard: string[] = [];
    agent.running?.onTitle((title) => { heard.push(`title ${title}`); });
    agent.running?.onFlow((flow) => { heard.push(flow); });
    program.hears.text(`${ESC}]0;busy\u0007`);
    await settled();
    expect(agent.running?.pid).toBe(77);
    expect(heard).toStrictEqual(['moves', 'title busy']);
    expect(await agent.running?.ask(['--list'])).toBe('asked');
  });

  it('what the agent says about itself is passed on', () => {
    run();
    agent.tell({ kind: 'state', state: { kind: 'working' } });
    expect(news).toStrictEqual([{ kind: 'state', state: { kind: 'working' } }]);
  });

  it('a screen that stands still before the agent has said a word is a question', async () => {
    vi.useFakeTimers();
    run().hears.text('Do you trust this folder?');
    await vi.advanceTimersByTimeAsync(2600);
    expect(news).toStrictEqual([{ kind: 'state', state: { kind: 'waiting', about: 'asks something before it starts' } }]);
  });

  it('is a question also when only the number of the conversation is known: that says nothing about what the agent does', async () => {
    vi.useFakeTimers();
    run().hears.text('Resume this conversation?');
    agent.tell({ kind: 'conversation', id: 'one' });
    await vi.advanceTimersByTimeAsync(2600);
    expect(news.at(-1)).toStrictEqual({ kind: 'state', state: { kind: 'waiting', about: 'asks something before it starts' } });
  });

  it('is no question when the agent has spoken', () => {
    vi.useFakeTimers();
    run().hears.text('Hello');
    agent.tell({ kind: 'state', state: { kind: 'idle' } });
    vi.advanceTimersByTime(20_000);
    expect(news).toHaveLength(1);
  });

  it('the end is told once, and the agent is not followed any more', () => {
    vi.useFakeTimers();
    const program = run();
    program.hears.text('x');
    program.hears.ended(null, 'no such folder');
    agent.tell({ kind: 'state', state: { kind: 'idle' } });
    vi.advanceTimersByTime(20_000);
    expect(news).toStrictEqual([{ kind: 'ended', code: null, why: 'no such folder' }]);
    expect(agent.stopped).toBe(1);
  });

  it('a program that could not even start has an end too', () => {
    place.run(PROGRAM, following());
    programs[0]?.hears.ended(null, 'no such program');
    expect(news).toStrictEqual([{ kind: 'ended', code: null, why: 'no such program' }]);
    expect(agent.running).toBeNull();
  });
});

describe('a program that prints faster than anybody can read', () => {
  it('is held back until the screen has caught up', async () => {
    const program = run();
    for (let piece = 0; piece < 5; piece += 1) program.hears.text('x'.repeat(500_000));
    expect(program.did).toStrictEqual(['hold']);
    await vi.waitFor(() => { expect(program.did).toStrictEqual(['hold', 'let go']); }, 40_000);
  });
});

describe('a text that is pasted', () => {
  it('is told from keys to a program that knows the difference, and what is on the screen can be seen', async () => {
    const program = run();
    program.hears.text('> ');
    expect((await place.look()).written[0]).toBe('>');
    place.paste('one');
    program.hears.text(`${ESC}[?2004h`);
    await place.look();
    place.paste('two');
    expect(program.did).toStrictEqual(['write "one"', `write ${JSON.stringify(`${ESC}[200~two${ESC}[201~`)}`]);
  });
});

describe('closing', () => {
  it('ends the program and everybody\'s looking', async () => {
    const program = run();
    const page = viewer();
    place.watch('page', (part) => { page.parts.push(part); });
    place.close();
    program.hears.text('late');
    program.hears.ended(0, null);
    await pause(50);
    expect(program.did).toStrictEqual(['stop']);
    expect(page.parts).toStrictEqual([]);
    expect(news).toStrictEqual([]);
  });

  it('a page that falls behind says so, and is given a new picture when it has caught up', async () => {
    const program = run();
    const page = viewer();
    place.watch('page', (part) => { page.parts.push(part); });
    await settled();
    program.hears.text('x'.repeat(200_001));
    await settled();
    place.seen('page', 200_001);
    await settled();
    expect(page.parts.map(({ kind }) => kind)).toStrictEqual(['whole', 'more', 'whole']);
  });
});
