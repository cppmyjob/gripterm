import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Desk, Leaving, Places, Terminal, TerminalState } from '@gripterm/core';
import { NO_PLACES } from '@gripterm/core';
import type { Told } from '@gripterm/protocol';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Git } from '../git/git';
import { Reach } from './reach';
import { Works } from './works';
import { NOBODY } from '../testing/shops';
import { SILENT } from '../testing/silent';
import { PATIENT, clear } from '../testing/patience';

vi.setConfig(PATIENT);

/** Nobody's own settings, name or keys. */
const ENV = NOBODY;
let root = '';
const at = (way: string): string => path.join(root, way);
const put = (way: string, text = ''): string => {
  mkdirSync(path.dirname(at(way)), { recursive: true });
  writeFileSync(at(way), text);
  return at(way);
};
const git = (folder: string, ...args: readonly string[]): void => { execFileSync('git', args, { cwd: at(folder), env: ENV, stdio: 'pipe', windowsHide: true }); };

beforeAll(() => {
  root = realpathSync.native(mkdtempSync(path.join(tmpdir(), 'gripterm-works-')));
  for (const project of ['shop', 'api']) {
    put(`${project}/src/a.ts`, 'one\n');
    git(project, 'init', '-q', '-b', 'main');
    git(project, 'add', '-A');
    git(project, 'commit', '-qm', 'First');
  }
  mkdirSync(at('old/.svn'), { recursive: true });
  mkdirSync(at('plain'));
  put('papers/plan.md', '- [x] one\n- [ ] two\n');
});
afterAll(async () => { await clear(root); });

const address = (number: number): { readonly machine: string; readonly number: number } => ({ machine: 'home', number });
const terminal = (number: number, folder: string, over: { readonly places?: Partial<Places>; readonly state?: TerminalState['kind'] } = {}): Terminal => ({
  address: address(number), name: `task ${number}`, agent: 'first', folder: at(folder), state: { kind: over.state ?? 'idle' } as TerminalState, since: 0, conversation: null, places: { ...NO_PLACES, ...over.places },
});

let terminals: readonly Terminal[] = [];
let leaving: readonly Leaving[] = [];
let told: unknown[] = [];
let world: Git;
let works: Works;
const desk = (): Desk => ({ machine: { id: 'home', name: 'Home' }, nextNumber: 9, terminals, leaving });
beforeEach(() => {
  told = [];
  world = new Git({ find: async () => await Promise.resolve('git'), env: ENV });
  works = new Works({
    git: world, reach: new Reach(() => []), home: at('home'), temp: at('nowhere'), env: {}, locale: 'en-US', desk,
    agents: [{ kind: 'first', title: 'First', command: 'first', launch: async () => await Promise.resolve({ refused: 'not here' }), ...SILENT, papers: async () => await Promise.resolve(at('papers')) }],
    learn: ({ number }, news) => { told.push([number, news]); },
    stirred: ({ number }) => { told.push([number, 'stirred']); },
    tortoises: { nameFor: async (keeper) => await Promise.resolve(keeper === 'svn' ? 'TortoiseSVN' : null) },
  });
});

async function work(number = 1, over: { readonly anew?: boolean; readonly touched?: string; readonly opened?: readonly string[]; readonly commits?: true } = {}): Promise<Told<'work'>> {
  const answer = await works.knows.work({ terminal: address(number), anew: over.anew ?? false, touched: over.touched ?? null, opened: over.opened ?? [], ...over.commits === true ? { commits: true } : {} });
  if ('refused' in answer) throw new Error(answer.refused);
  return { kind: 'work', ...answer };
}
/** Git may take longer than somebody is kept waiting. */
async function wholeWork(over: Parameters<typeof work>[1] = {}, number = 1): Promise<Told<'work'>> {
  let answer = await work(number, over);
  while (answer.again !== null && answer.again <= 300) answer = await work(number, { ...over, anew: false });
  return answer;
}
const short = (file: string): string => path.relative(root, file).replaceAll('\\', '/');
const names = (files: readonly { readonly path: string }[]): readonly string[] => files.map(({ path: file }) => short(file));

describe('where the agent of a terminal works', () => {
  it('the project the terminal was opened in, what the person has added, and what was found, each once and whole', async () => {
    terminals = [terminal(1, 'shop/src', { places: { added: [at('old'), at('api/src'), at('plain')], found: [at('api'), at('shop')] } })];
    const { folders } = await wholeWork();
    expect(folders.map(({ path: folder, why, keeper, head, tool }) => `${path.basename(folder)} ${why} ${keeper} ${head?.length} ${tool}`)).toStrictEqual(['shop own git 40 null', 'old added svn undefined TortoiseSVN', 'api added git 40 null', 'plain added none undefined null']);
  });

  it('and a repository somebody looks into, as long as it is there', async () => {
    terminals = [terminal(1, 'plain')];
    const file = put('api/new.ts');
    const { folders } = await wholeWork({ opened: [at('api'), at('lost')] });
    rmSync(file);
    expect(folders).toMatchObject([{ path: at('plain') }, { path: at('api'), why: 'opened', changed: [{ path: file, mark: 'new' }] }]);
  });

  it('one that is gone says so, unless it was found by itself: then it is forgotten', async () => {
    terminals = [terminal(1, 'nowhere', { places: { added: [at('nothing')], found: [at('lost')] } })];
    expect((await wholeWork()).folders).toStrictEqual(['nowhere', 'nothing'].map((folder, place) => ({ path: at(folder), why: place === 0 ? 'own' : 'added', keeper: 'none', head: null, changed: [], changedInAll: 0, history: null, tool: null, trouble: 'This folder is not there.' })));
    expect(told).toStrictEqual([[1, { kind: 'folder-gone', folder: at('lost') }]]);
  });

  it('one git does not like says why, in whatever words this git has for it', async () => {
    put('broken/.git', 'gitdir: nowhere');
    terminals = [terminal(1, 'broken')];
    expect((await wholeWork()).folders).toMatchObject([{ keeper: 'git', changed: [], trouble: expect.stringMatching(/^fatal: /u) as string }]);
  });

  it('a terminal that is not there has none, and nobody hears it', async () => {
    terminals = [];
    await works.hear(address(1), [at('api/src/a.ts')]);
    expect([await works.knows.work({ terminal: address(1), anew: true, touched: null, opened: [] }), told]).toStrictEqual([{ refused: 'This terminal is not here any more.' }, []]);
  });
});

describe('the commits', () => {
  it('of every place where the agent works, and only when somebody wants to see them', async () => {
    terminals = [terminal(1, 'shop', { places: { added: [at('plain'), at('broken')] } })];
    put('broken/.git', 'gitdir: nowhere');
    expect((await wholeWork({ opened: [at('api')] })).folders.map(({ history }) => history)).toStrictEqual([null, null, null, null]);
    const { folders } = await wholeWork({ opened: [at('api')], commits: true });
    // Whoever looks at something else does not get them, and they are remembered.
    expect((await wholeWork()).folders.map(({ history }) => history)).toStrictEqual([null, null, null]);
    expect(folders).toMatchObject([
      { path: at('shop'), history: { branch: 'main', servers: [], unsent: { inAll: 1, commits: [{ title: 'First', author: 'Ann' }] } } },
      { path: at('plain'), history: null }, { path: at('broken'), history: null, trouble: expect.stringMatching(/^fatal: /u) as string },
      { path: at('api'), why: 'opened', history: null },
    ]);
  });

  it('a list that was made before the last commit is not told: Push would send that one unseen', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    terminals = [terminal(1, 'late')];
    put('late/a.ts', 'one\n');
    git('late', 'init', '-q', '-b', 'main');
    git('late', 'commit', '-q', '--allow-empty', '-m', 'First');
    expect((await wholeWork({ commits: true })).folders).toMatchObject([{ history: { unsent: { inAll: 1 } } }]);
    // Nobody has looked at the commits for a while, and an agent makes one.
    vi.advanceTimersByTime(70_000);
    git('late', 'commit', '-q', '--allow-empty', '-m', 'Second');
    await wholeWork({ touched: at('late') });
    const text = world.text.bind(world);
    const { promise: gate, resolve: open } = Promise.withResolvers<undefined>();
    vi.spyOn(world, 'text').mockImplementation(async (folder, args, given) => { if (args[0] === 'for-each-ref') await gate; return await text(folder, args, given); });
    expect(await work(1, { commits: true })).toMatchObject({ folders: [{ history: null, trouble: null }], again: 300 });
    open(undefined);
    expect((await wholeWork({ commits: true })).folders).toMatchObject([{ history: { unsent: { inAll: 2 } } }]);
    vi.useRealTimers();
  });

  it('what the person has just done there is seen in the first answer, also when they have only read for a while, and so is what has gone to a server', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    terminals = [terminal(1, 'shop')];
    expect((await wholeWork({ commits: true })).folders).toMatchObject([{ history: { servers: [] } }]);
    vi.advanceTimersByTime(600_000);
    const [config, before] = [at('shop/.git/config'), readFileSync(at('shop/.git/config'), 'utf8')];
    writeFileSync(config, `${before}[remote "origin"]\n\turl = nowhere\n`);
    // A large repository: git needs longer than anybody else is kept waiting.
    const text = world.text.bind(world);
    const slow = vi.spyOn(world, 'text').mockImplementation(async (folder, args, given) => { if (args[0] === 'for-each-ref') await new Promise((resolve) => { setTimeout(resolve, 600); }); return await text(folder, args, given); });
    expect((await work(1, { touched: at('shop'), commits: true })).folders).toMatchObject([{ history: { servers: ['origin'] } }]);
    slow.mockRestore();
    writeFileSync(config, before);
    works.over(at('shop'));
    expect((await wholeWork({ commits: true })).folders).toMatchObject([{ history: { servers: [] } }]);
    vi.useRealTimers();
  });

  it('what git does not tell about them is said, and the files are there', async () => {
    terminals = [terminal(1, 'shop')];
    // The branch of a server that leads to nothing.
    put('shop/.git/refs/remotes/origin/main', `${'1'.repeat(40)}\n`);
    git('shop', 'config', 'remote.origin.url', at('nowhere'));
    const { folders } = await wholeWork({ commits: true });
    git('shop', 'config', '--remove-section', 'remote.origin');
    rmSync(at('shop/.git/refs/remotes'), { recursive: true });
    expect(folders).toMatchObject([{ head: expect.stringMatching(/^[\da-f]{40}$/u) as string, history: null, trouble: expect.stringContaining('origin/main') as string }]);
  });
});

describe('what the agents name', () => {
  it('leads to its project, and stands among the recent files when no git can tell whether somebody has written into it', async () => {
    terminals = [terminal(1, 'shop')];
    await works.hear(address(1), ['src/a.ts', at('api/src/a.ts'), '\u2026plan.md']);
    expect(told).toStrictEqual([[1, { kind: 'works-in', folders: [at('api')] }], [1, 'stirred']]);
    terminals = [terminal(1, 'shop', { places: { found: [at('api')] } })];
    const { recent } = await wholeWork();
    expect(recent[0]).toMatchObject({ path: at('papers/plan.md'), boxes: { ticked: 1, all: 2 } });
    expect(new Set(recent.map(({ path: file, committed }) => `${short(file)} ${committed}`))).toStrictEqual(new Set(['papers/plan.md undefined', 'shop/src/a.ts true', 'api/src/a.ts true']));
    await works.hear(address(1), ['src/a.ts']);
    expect(told.slice(2)).toStrictEqual([[1, { kind: 'works-in', folders: [at('api')] }]]);
  });

  it('is all there is when git refuses to tell, and is not shown for a moment while git has not told yet', async () => {
    put('broken/.git', 'gitdir: nowhere');
    put('broken/a.ts');
    terminals = [terminal(1, 'shop', { places: { found: [at('broken'), at('api')] } })];
    await works.hear(address(1), [at('broken/a.ts'), at('api/src/a.ts')]);
    let let_go = (): void => undefined;
    const bytes = world.bytes.bind(world);
    vi.spyOn(world, 'bytes').mockImplementation(async (folder, args, given) => {
      if (folder === at('api')) await new Promise<void>((resolve) => { let_go = resolve; });
      return await bytes(folder, args, given);
    });
    const { recent } = await work();
    vi.restoreAllMocks();
    let_go();
    expect(names(recent.filter(({ committed }) => committed !== true))).not.toContain('api/src/a.ts');
    expect(names((await wholeWork()).recent.filter(({ committed }) => committed !== true))).toStrictEqual(['broken/a.ts']);
  });

  it('is forgotten with the terminal', async () => {
    const here = [terminal(1, 'plain')];
    terminals = here;
    await works.hear(address(1), ['../papers/plan.md']);
    // One that is leaving may come back, and names something meanwhile: its screen is read a moment after its turn.
    put('papers/last.md');
    [leaving, terminals] = [here.map((one) => ({ terminal: one, below: [], since: 0 })), []];
    works.changed(desk());
    await works.hear(address(1), ['../papers/last.md']);
    [terminals, leaving] = [here, []];
    works.changed(desk());
    expect(new Set(names((await work()).recent))).toStrictEqual(new Set(['papers/plan.md', 'papers/last.md']));
    rmSync(at('papers/last.md'));
    works.changed({ ...desk(), terminals: [] });
    expect((await work()).recent).toStrictEqual([]);
  });
});

describe('the text of the last commit', () => {
  const before = async (file: string): Promise<unknown> => await works.knows.before({ path: file, letters: null });

  it('is there to compare with, also for a file that has another name now', async () => {
    put('shop/src/a.ts', 'two\n');
    expect(await before(at('shop/src/a.ts'))).toStrictEqual({ text: 'one\n' });
    git('api', 'mv', 'src/a.ts', 'src/b.ts');
    expect(await before(at('api/src/b.ts'))).toStrictEqual({ text: 'one\n' });
    git('api', 'mv', 'src/b.ts', 'src/a.ts');
    git('shop', 'checkout', '-q', '.');
  });

  it('there is none for a new file, for one that nobody keeps, and in a place nobody looks at', async () => {
    const file = put('shop/new.ts', 'x');
    expect([await before(file), await before(at('papers/plan.md')), await before(at('old/a.vb')), await before('\\\\server\\share\\a.ts')]).toStrictEqual([{ text: null }, { text: null }, { text: null }, { refused: 'Gripterm does not look there.' }]);
    rmSync(file);
  });

  it('one that is too large is not sent', async () => {
    mkdirSync(at('large'));
    git('large', 'init', '-q', '-b', 'main');
    put('large/log.txt', 'a'.repeat(5_300_000));
    git('large', 'add', '-A');
    git('large', 'commit', '-qm', 'First');
    expect(await before(at('large/log.txt'))).toStrictEqual({ refused: 'The last commit has a file here that is too large to be compared.' });
  });
});

describe('which file somebody means', () => {
  const found = async (document: string | null, ...words: readonly string[]): Promise<unknown> => await look(document, words, false);
  const look = async (document: string | null, words: readonly string[], everywhere: boolean): Promise<unknown> => {
    const answer = await works.knows.find({ terminal: address(1), document: document === null ? null : at(document), words, everywhere });
    return 'files' in answer ? answer.files.map((files) => files.map(short)) : answer;
  };

  it('in a terminal: from its folder, or in the others, and then there may be several', async () => {
    terminals = [terminal(1, 'plain', { places: { added: [at('shop')], found: [at('api')] } })];
    expect(await found(null, 'src/a.ts', at('api/src/a.ts'), 'nothing.ts')).toStrictEqual([['shop/src/a.ts', 'api/src/a.ts'], ['api/src/a.ts'], []]);
  });

  it('in a document: beside it, or from the root of its project', async () => {
    terminals = [terminal(1, 'plain')];
    put('shop/docs/src/a.ts');
    expect(await found('shop/docs/plan.md', 'src/a.ts', '../src/a.ts', '/src/a.ts', 'docs/src/a.ts', '/plan.md')).toStrictEqual([['shop/docs/src/a.ts'], ['shop/src/a.ts'], ['shop/src/a.ts'], ['shop/docs/src/a.ts'], []]);
    expect(await found('papers/deep.md', 'plan.md', '/plan.md')).toStrictEqual([['papers/plan.md'], ['papers/plan.md']]);
    rmSync(at('shop/docs'), { recursive: true });
  });

  it('everywhere: one that is only a name, and one that is not where it should be, by as many folders as are the same', async () => {
    terminals = [terminal(1, 'plain', { places: { added: [at('shop')], found: [at('api')] } })];
    const [name, deep, other] = [put('plain/a.ts'), put('shop/web/src/a.ts'), put('shop/web/b.ts')];
    const everywhere = async (...words: readonly string[]): Promise<unknown> => await look(null, words, true);
    expect(await everywhere('a.ts')).toStrictEqual([['plain/a.ts', 'shop/src/a.ts', 'shop/web/src/a.ts', 'api/src/a.ts']]);
    expect(await everywhere('src/a.ts')).toStrictEqual([['shop/src/a.ts', 'api/src/a.ts']]);
    expect(await everywhere('/app/web/src/a.ts', '~\\\u2026\\web\\b.ts', at('nowhere/b.ts'), 'nothing.ts', '\u2026')).toStrictEqual([['shop/web/src/a.ts'], ['shop/web/b.ts'], ['shop/web/b.ts'], [], []]);
    for (const file of [name, deep, other]) rmSync(file);
  });

  it('for a terminal that is gone there is no answer', async () => {
    terminals = [];
    expect(await found(null, 'a.ts')).toStrictEqual({ refused: 'This terminal is not here any more.' });
  });
});

it.each<[TerminalState['kind'], boolean]>([['working', true], ['unclear', true], ['waiting', true], ['idle', false], ['background', false], ['stopped', false]])('the turn of an agent that is %s is not over in its folders: %s', (state, isBusy) => {
  terminals = [terminal(1, 'plain', { state, places: { found: [at('shop')] } })];
  expect([works.isBusy(at('shop')), works.isBusy(at('api'))]).toStrictEqual([isBusy, false]);
  // One that was opened in the folder around them may work in any of them.
  terminals = [terminal(1, '.', { state })];
  expect([works.isBusy(at('shop')), works.isBusy(at('api'))]).toStrictEqual([isBusy, isBusy]);
});

describe('when git is asked', () => {
  it('for a reason, and not again before its time. What the person has done themselves is seen at once', async () => {
    terminals = [terminal(1, 'shop', { places: { added: [at('api')] } })];
    await wholeWork();
    const [inShop, inApi] = [put('shop/new.ts', 'x'), put('api/new.ts', 'x')];
    expect(await wholeWork()).toMatchObject({ again: null, folders: [{ changed: [] }, { changed: [] }] });
    const later = await work(1, { anew: true });
    expect([later.again === null || later.again > 300, later.folders.map(({ changed }) => changed.length)]).toStrictEqual([true, [0, 0]]);
    expect((await work(1, { touched: inShop })).folders.map(({ changed, changedInAll }) => [changed, changedInAll])).toStrictEqual([[[{ path: inShop, mark: 'new' }], 1], [[], 0]]);
    expect((await work(1, { touched: inApi })).folders[1]?.changed).toStrictEqual([{ path: inApi, mark: 'new' }]);
    rmSync(inShop);
    rmSync(inApi);
  });

  it('a project that lies in another one is looked at by itself', async () => {
    mkdirSync(at('shop/vendor'));
    git('shop/vendor', 'init', '-q', '-b', 'main');
    terminals = [terminal(1, 'shop', { places: { found: [at('shop/vendor')] } })];
    await wholeWork();
    const file = put('shop/vendor/new.ts');
    expect((await work(1, { touched: file })).folders.map(({ changed }) => changed.length)).toStrictEqual([0, 1]);
    rmSync(at('shop/vendor'), { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  });

  it('lines are counted when the agent rests, and what another one has finished there is a reason to look again', async () => {
    terminals = [terminal(1, 'shop'), terminal(2, 'plain', { state: 'working', places: { found: [at('shop')] } }), terminal(3, 'api')];
    works.changed(desk());
    put('shop/src/a.ts', 'one\ntwo\n');
    expect((await wholeWork()).recent[0]).toMatchObject({ path: at('shop/src/a.ts'), mark: 'changed', lines: null });
    terminals = [terminal(1, 'shop'), terminal(2, 'plain', { state: 'background', places: { found: [at('shop')] } }), terminal(3, 'api')];
    works.changed(desk());
    expect(told).toStrictEqual([[1, 'stirred']]);
    expect((await work()).again).toBeGreaterThan(300);
    expect((await work(1, { touched: at('shop/src/a.ts') })).recent[0]).toMatchObject({ lines: { more: 1, fewer: 0 } });
  });
});
