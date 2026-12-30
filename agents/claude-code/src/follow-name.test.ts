import { mkdirSync, mkdtempSync, renameSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { AgentNews } from '@gripterm/core';
import { PretendRunning } from '@gripterm/testkit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { followWith } from './follow';

const [A, B] = ['aaaaaaaa-1111-4111-8111-111111111111', 'bbbbbbbb-2222-4222-8222-222222222222'];
const FOLDER = 'C:\\work\\shop-web';

let home = '';
let running = new PretendRunning();
beforeEach(() => {
  vi.useFakeTimers();
  home = mkdtempSync(path.join(tmpdir(), 'gripterm-called-'));
  running = new PretendRunning();
});
afterEach(() => {
  vi.useRealTimers();
  rmSync(home, { recursive: true, force: true });
});

const pass = async (ms: number): Promise<void> => { await vi.advanceTimersByTimeAsync(ms); };
const fileOf = (id: string, project = 'C--work-shop-web'): string => path.join(home, 'projects', project, `${id}.jsonl`);
function write(id: string, ...lines: readonly object[]): void {
  mkdirSync(path.dirname(fileOf(id)), { recursive: true });
  writeFileSync(fileOf(id), lines.map((line) => `${JSON.stringify(line)}\n`).join(''));
}
/** What the program writes beside a conversation when it gets a name. */
function record(id: string, customTitle: string, by: string): void {
  const file = path.join(fileOf(id).slice(0, -'.jsonl'.length), 'custom-title.json');
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify({ customTitle, by, at: new Date().toISOString() }));
  // By the clock of the test. By that of the disk two of them may be written in the same moment.
  utimesSync(file, new Date(), new Date());
}
const said = (content: string, over: object = {}): object => ({ type: 'user', message: { role: 'user', content }, cwd: FOLDER, origin: { kind: 'human' }, ...over });
const titled = (aiTitle: string): object => ({ type: 'ai-title', aiTitle });
const given = (customTitle: string): object => ({ type: 'custom-title', customTitle });

/** What the listing says from now on. */
const isListed = (sessionId: string, name: string, status = 'idle'): void => { running.answers(JSON.stringify([{ pid: running.pid, sessionId, status, name, cwd: FOLDER }])); };
/** The person has pressed Enter, and the screen has come to rest. */
async function enter(): Promise<void> {
  running.typed();
  running.flow('quiet');
  await pass(20);
}
/** What was told about names since somebody has asked the last time. */
let heard = 0;
const told = (): readonly AgentNews[] => { const all = running.told.filter(({ kind }) => ['conversation', 'knows-name', 'name'].includes(kind)); const news = all.slice(heard); heard = all.length; return news; };

/** It is started with the first conversation, and somebody may be in another one before anybody has looked. */
async function begin({ isNamed = false, name = 'shop-web-39', id = A }: { readonly isNamed?: boolean; readonly name?: string; readonly id?: string } = {}): Promise<void> {
  heard = 0;
  running.follow({ follow: followWith({ env: { CLAUDE_CONFIG_DIR: home }, folder: FOLDER, conversation: A, isNamed }) });
  isListed(id, name);
  running.title('\u2733 shop-web');
  await pass(3000);
}

describe('a conversation nobody has called anything', () => {
  it('has no name until something is said: the program makes one up of the folder. Then it is called by the first words, and by the title when there is one', async () => {
    await begin();
    expect(told()).toStrictEqual([{ kind: 'name', name: null, saidAt: null }]);
    isListed(A, 'shop-web-39', 'busy');
    running.title('\u25D0 shop-web');
    await pass(500);
    write(A, said('look at the prices'));
    await pass(1000);
    expect(told()).toStrictEqual([{ kind: 'name', name: 'look at the prices', saidAt: null }]);
    write(A, said('look at the prices'), titled('Check the prices'));
    isListed(A, 'Check the prices', 'busy');
    running.title('\u25D1 Check the prices');
    await pass(500);
    expect(told()).toStrictEqual([{ kind: 'name', name: 'Check the prices', saidAt: null }]);
    const asked = running.questions.length;
    for (const mark of ['\u25D0', '\u25D1', '\u25D0']) { running.title(`${mark} Check the prices`); await pass(1000); }
    expect(running.questions).toHaveLength(asked);
  });

  it('nothing is said of its name as long as the listing does not tell which conversation that is', async () => {
    await begin();
    told();
    write(A, said('hello'), titled('Say hello'));
    running.answers(JSON.stringify([{ pid: running.pid, status: 'idle', name: 'Say hello', cwd: FOLDER }]));
    await enter();
    expect(told()).toStrictEqual([]);
    isListed(A, 'Say hello');
    await enter();
    expect(told()).toStrictEqual([{ kind: 'name', name: 'Say hello', saidAt: null }]);
  });

  it('nobody asks again and again for words that do not come', async () => {
    await begin();
    isListed(A, 'shop-web-39', 'busy');
    running.title('\u25D0 shop-web');
    await pass(10_000);
    const asked = running.questions.length;
    await pass(60_000);
    expect(running.questions).toHaveLength(asked);
  });
});

describe('a name the person gives there', () => {
  it('is told with its time, also when it is the one it has already: the listing says nothing of that', async () => {
    write(A, said('hello'));
    await begin();
    told();
    record(A, 'my talk', 'user');
    isListed(A, 'my talk');
    const first = Date.now();
    await enter();
    expect(told()).toStrictEqual([{ kind: 'name', name: 'my talk', saidAt: first }]);
    await pass(5000);
    record(A, 'my talk', 'user');
    const again = Date.now();
    await enter();
    expect(told()).toStrictEqual([{ kind: 'name', name: 'my talk', saidAt: again }]);
    await enter();
    expect(told()).toStrictEqual([]);
  });

  it('one it was started with it knows, and that is told once', async () => {
    write(A, given('review'), said('hello'));
    await begin({ isNamed: true, name: 'review' });
    expect(told()).toStrictEqual([{ kind: 'knows-name' }, { kind: 'name', name: 'review', saidAt: null }]);
    await enter();
    expect(told()).toStrictEqual([]);
  });
});

describe('another conversation', () => {
  const start = async (...lines: readonly object[]): Promise<void> => {
    write(B, ...lines);
    write(A, said('hello'), titled('Say hello'));
    // It has to be older than the last look, as everything is that somebody goes back to.
    await pass(5000);
    await begin({ name: 'Say hello' });
    told();
    await pass(5000);
    await enter();
  };

  it('the person has gone back to one with a name: it is as if they had said it now', async () => {
    await start(said('old words'), given('main talk'));
    isListed(B, 'main talk');
    const now = Date.now();
    await enter();
    expect(told()).toStrictEqual([{ kind: 'conversation', id: B, isOld: true }, { kind: 'name', name: 'main talk', saidAt: now }]);
    // The title of it may come later, and nobody has said that.
    await pass(3000);
    await enter();
    expect(told()).toStrictEqual([]);
  });

  it('also before anybody has looked: then the name it was started with has gone to the one before', async () => {
    write(B, said('old words'), given('main talk'));
    await pass(5000);
    const now = Date.now();
    await begin({ id: B, name: 'main talk', isNamed: true });
    expect(told()).toStrictEqual([{ kind: 'conversation', id: B, isOld: true }, { kind: 'name', name: 'main talk', saidAt: now }]);
  });

  it('or to one that was begun in another terminal after somebody has looked here the last time', async () => {
    vi.setSystemTime(Date.now() - 60_000);
    write(A, said('hello'), titled('Say hello'));
    await begin({ name: 'Say hello' });
    told();
    write(B, said('other words'), given('other talk'));
    await pass(70_000);
    isListed(B, 'other talk');
    await enter();
    expect(told()).toMatchObject([{ kind: 'conversation', id: B, isOld: true }, { kind: 'name', name: 'other talk' }]);
  });

  it('or to one without: the listing goes on with the name of the one before, and that is not believed', async () => {
    await start(said('old words'));
    isListed(B, 'Say hello');
    await enter();
    expect(told()).toStrictEqual([{ kind: 'conversation', id: B, isOld: true }, { kind: 'name', name: 'old words', saidAt: null }]);
    isListed(B, 'Old words in short');
    await enter();
    expect(told()).toStrictEqual([{ kind: 'name', name: 'Old words in short', saidAt: null }]);
  });

  it('was cleared, and goes on as the same one: the title of the one before is not its own', async () => {
    write(A, said('hello'), titled('Say hello'));
    await begin({ name: 'Say hello' });
    told();
    write(B, said('<command-name>/clear</command-name>', { origin: undefined, rowSource: 'local' }));
    isListed(B, 'Say hello');
    await enter();
    expect(told()).toStrictEqual([{ kind: 'conversation', id: B, continues: true }, { kind: 'name', name: null, saidAt: null }]);
  });

  it('a name that was given is carried over', async () => {
    write(A, said('hello'), given('review'));
    await begin({ name: 'review' });
    told();
    write(B, given('review'));
    record(B, 'review', 'carried');
    isListed(B, 'review');
    await enter();
    expect(told()).toStrictEqual([{ kind: 'conversation', id: B, continues: true }, { kind: 'name', name: 'review', saidAt: null }]);
  });

  it('was branched off, and is another one: the program has made its name up, a moment after its number', async () => {
    write(A, said('hello'), titled('Say hello'));
    await begin({ name: 'Say hello' });
    told();
    write(B, said('hello', { forkedFrom: { sessionId: A } }));
    isListed(B, 'Say hello');
    await enter();
    expect(told()).toStrictEqual([{ kind: 'conversation', id: B }, { kind: 'name', name: 'hello', saidAt: null }]);
    record(B, 'hello (Branch)', 'auto');
    isListed(B, 'hello (Branch)');
    await pass(1500);
    expect(told()).toStrictEqual([{ kind: 'name', name: 'hello (Branch)', saidAt: null }]);
  });
});

describe('what is found stays found', () => {
  it('while a long answer of a tool hides the title in the file, and when the listing alone knows it', async () => {
    write(A, said('hello'), titled('Say hello'));
    await begin({ name: 'shop-web-39' });
    expect(told().at(-1)).toMatchObject({ name: 'Say hello' });
    const long = { type: 'user', message: { role: 'user', content: [{ type: 'tool_result', content: 'x'.repeat(70_000) }] } };
    write(A, said('hello'), long, titled('Say hello'), long, long);
    await enter();
    expect(told()).toStrictEqual([]);
    isListed(A, 'Say hello again');
    await enter();
    expect(told()).toStrictEqual([{ kind: 'name', name: 'Say hello again', saidAt: null }]);
  });

  it('when a picture has pushed the first words out of sight: it is called as the list has shown it, whatever is said next', async () => {
    const picture = said('x'.repeat(70_000));
    const last = (lastPrompt: string): object => ({ type: 'last-prompt', lastPrompt });
    write(A, picture, picture, last('and now the  mails'));
    await begin();
    expect(told()).toStrictEqual([{ kind: 'name', name: 'and now the mails', saidAt: null }]);
    write(A, picture, picture, last('and now the  mails'), last('something else'));
    await enter();
    expect(told()).toStrictEqual([]);
  });

  it('when the person takes the conversation to another folder, and its file goes along', async () => {
    write(A, said('hello'));
    await begin();
    told();
    mkdirSync(path.join(home, 'projects/C--other'));
    renameSync(fileOf(A), fileOf(A, 'C--other'));
    writeFileSync(fileOf(A, 'C--other'), `${JSON.stringify(said('hello'))}\n${JSON.stringify(titled('Say hello'))}\n`);
    await enter();
    expect(told()).toStrictEqual([{ kind: 'name', name: 'Say hello', saidAt: null }]);
  });
});
