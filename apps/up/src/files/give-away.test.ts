import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { FolderChoice } from '@gripterm/protocol';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { givesAway } from './give-away';

const GONE = { refused: 'This theme is not here any more.' };
const DAY = { kind: 'ready', id: 'day' } as const;
const SHOP = '{"name":"Web shop: new"}';

let folder = '';
/** Where the window has opened, and what the person chooses there. */
let opened: string[] = [];
let choice: FolderChoice = { folder: null, refused: null };
let gives: ReturnType<typeof givesAway>['give-away'];
beforeEach(() => {
  folder = mkdtempSync(path.join(tmpdir(), 'gripterm-give-'));
  [opened, choice] = [[], { folder, refused: null }];
  gives = givesAway({
    home: '/home/ann', choose: async (near) => { opened.push(near); return await Promise.resolve(choice); },
    theme: async ({ id }) => await Promise.resolve(id === 'day' ? { text: 'the day' } : GONE), workflow: async (id) => await Promise.resolve({ text: id === 'shop' ? SHOP : '{"name":7}' }),
  })['give-away'];
});
afterEach(() => { rmSync(folder, { recursive: true, force: true }); });
const at = (name: string): string => path.join(folder, name);

it('a copy goes into the folder the person chooses, and a name that is taken there gets a number. The next time the window opens where they have been', async () => {
  writeFileSync(at('day.json'), 'mine');
  mkdirSync(at('day 2.json'));
  expect(await gives({ what: DAY })).toStrictEqual({ path: at('day 3.json') });
  // It is called as it is today, whatever its file was called in the beginning.
  expect([await gives({ what: { kind: 'workflow', id: 'shop' } }), await gives({ what: { kind: 'workflow', id: 'seven' } })]).toStrictEqual([{ path: at('web-shop-new.json') }, { path: at('seven.json') }]);
  expect([readdirSync(folder).toSorted(), readFileSync(at('day.json'), 'utf8'), readFileSync(at('day 3.json'), 'utf8'), readFileSync(at('web-shop-new.json'), 'utf8')]).toStrictEqual([['day 2.json', 'day 3.json', 'day.json', 'seven.json', 'web-shop-new.json'], 'mine', 'the day', SHOP]);
  expect(opened).toStrictEqual(['/home/ann', folder, folder]);
});

it('whoever thinks better of it gets nothing, and nobody is asked for a folder for what is not there any more', async () => {
  choice = { folder: null, refused: null };
  expect(await gives({ what: DAY })).toStrictEqual({ path: null });
  choice = { folder: null, refused: 'Windows did not open its window for folders. Copy it instead.' };
  expect(await gives({ what: DAY })).toStrictEqual({ refused: 'Windows did not open its window for folders. Copy it instead.' });
  expect([await gives({ what: { kind: 'own', id: 'evening' } }), opened]).toStrictEqual([GONE, ['/home/ann', '/home/ann']]);
  expect(readdirSync(folder)).toStrictEqual([]);
});

it('says why nobody can write there', async () => {
  choice = { folder: at('nowhere'), refused: null };
  expect(await gives({ what: DAY })).toStrictEqual({ refused: expect.stringMatching(/\S/u) as string });
});
