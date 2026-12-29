import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { type Desk, type News, learn } from '@gripterm/core';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Git } from '../git/git';
import { Reach } from './reach';
import { Works } from './works';

const HERE = { machine: 'home', number: 1 };
let root = '';
const at = (way: string): string => path.join(root, way);
beforeAll(() => {
  root = realpathSync.native(mkdtempSync(path.join(tmpdir(), 'gripterm-find-')));
  for (const project of ['plans', 'shop-api']) mkdirSync(at(`${project}/.git`), { recursive: true });
  for (const file of ['plans/2026/findings.md', 'plans/a.ts', 'shop-api/src/free-delivery.ts', 'shop-api/src/other.ts', 'a.ts']) {
    mkdirSync(path.dirname(at(file)), { recursive: true });
    writeFileSync(at(file), '');
  }
});
afterAll(() => { rmSync(root, { recursive: true, force: true }); });

let told: News[] = [];
let desk: Desk;
let works: Works;
const start = (): void => {
  works = new Works({
    git: new Git({ find: async () => await Promise.resolve(null), env: {} }), reach: new Reach(() => []), home: at('home'), temp: at('nowhere'), env: {}, locale: 'en-US', agents: [],
    desk: () => desk, stirred: () => undefined, tortoises: { nameFor: async () => await Promise.resolve(null) },
    learn: (terminal, news) => { told.push(news); desk = learn(desk, terminal, news, 0); },
  });
};
beforeEach(() => {
  told = [];
  desk = { machine: { id: 'home', name: 'Home' }, nextNumber: 2, terminals: [{ address: HERE, name: 'task', agent: 'first', folder: at('plans/2026'), state: { kind: 'idle' }, since: 0, conversation: null }] };
  start();
});

describe('a file in a project beside the one of the terminal, by the name of that project', () => {
  const found = async (document: string | null, words: readonly string[], everywhere = false): Promise<unknown> => {
    const answer = await works.knows.find({ terminal: HERE, document, words, everywhere });
    return 'files' in answer ? answer.files.map((files) => files.map((file) => path.relative(root, file).replaceAll('\\', '/'))) : answer;
  };

  it('is found from its screen and from a document. A path from the root of a project does not lead out of it, and a name alone means none beside', async () => {
    const DELIVERY = ['shop-api/src/free-delivery.ts'];
    expect(await found(null, [...DELIVERY, 'a.ts'])).toStrictEqual([DELIVERY, ['plans/a.ts']]);
    expect(await found(null, DELIVERY, true)).toStrictEqual([DELIVERY]);
    expect(await found(at('plans/2026/findings.md'), [...DELIVERY, `/${DELIVERY.join('')}`])).toStrictEqual([DELIVERY, []]);
  });

  it('makes that project a place of work when the agent names it', async () => {
    await works.hear(HERE, ['shop-api/src/free-delivery.ts']);
    expect(told).toStrictEqual([{ kind: 'works-in', folders: [at('shop-api')] }]);
  });
});

it('a project that has come by itself is news, with the file that has brought it. After another start only that is known, and nothing when the person has said that they know', async () => {
  const news = async (): Promise<unknown> => {
    const answer = await works.knows.work({ terminal: HERE, anew: false, touched: null, opened: [] });
    return 'folders' in answer ? answer.folders.map(({ path: folder, news: by }) => [path.basename(folder), by]) : answer;
  };
  expect(await news()).toStrictEqual([['plans', undefined]]);
  await works.hear(HERE, ['shop-api/src/free-delivery.ts']);
  await works.hear(HERE, ['shop-api/src/other.ts']);
  expect(await news()).toStrictEqual([['plans', undefined], ['shop-api', 'free-delivery.ts']]);
  start();
  expect(await news()).toStrictEqual([['plans', undefined], ['shop-api', '']]);
  desk = { ...desk, terminals: desk.terminals.map((terminal) => ({ ...terminal, places: { added: [], found: [at('shop-api')], dropped: [] } })) };
  expect(await news()).toStrictEqual([['plans', undefined], ['shop-api', undefined]]);
});
