import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { NO_PLACES, type Terminal } from '@gripterm/core';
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
  for (const file of ['plans/2026/findings.md', 'plans/a.ts', 'shop-api/src/free-delivery.ts', 'a.ts']) {
    mkdirSync(path.dirname(at(file)), { recursive: true });
    writeFileSync(at(file), '');
  }
});
afterAll(() => { rmSync(root, { recursive: true, force: true }); });

let told: unknown[] = [];
let works: Works;
beforeEach(() => {
  told = [];
  const terminal: Terminal = { address: HERE, name: 'task', agent: 'first', folder: at('plans/2026'), state: { kind: 'idle' }, since: 0, conversation: null, places: NO_PLACES };
  works = new Works({
    git: new Git({ find: async () => await Promise.resolve(null), env: {} }), reach: new Reach(() => []), home: at('home'), temp: at('nowhere'), env: {}, locale: 'en-US', agents: [],
    desk: () => ({ machine: { id: 'home', name: 'Home' }, nextNumber: 2, terminals: [terminal] }), learn: (_terminal, news) => { told.push(news); }, stirred: () => undefined, tortoises: { nameFor: async () => await Promise.resolve(null) },
  });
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
