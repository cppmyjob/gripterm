import { mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Question } from '@gripterm/protocol';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { Reach } from '../files/reach';
import { AboutServers } from './about-servers';
import { buttons } from './buttons';

let root = '';
beforeAll(() => {
  root = realpathSync.native(mkdtempSync(path.join(tmpdir(), 'gripterm-buttons-')));
  for (const way of ['shop/.git', 'shop/src', 'old/.svn', 'plain']) mkdirSync(path.join(root, way), { recursive: true });
});
afterAll(() => { rmSync(root, { recursive: true, force: true }); });

it('each does its own, and none of them where nobody looks', async () => {
  const about = new AboutServers();
  const did: unknown[] = [];
  const knows = buttons({
    about: () => about, reach: new Reach(() => []), home: path.join(root, 'home'),
    errands: { begin: ({ what }) => { did.push(what); return {}; }, cancel: async (folder) => { did.push(folder); return await Promise.resolve({}); }, goOn: (folder) => { did.push(`sure in ${folder}`); return {}; } },
    tortoises: { open: async (keeper, folder) => { did.push([keeper, path.basename(folder)]); return await Promise.resolve({}); } },
  });
  const errand: Omit<Question<'errand'>, 'kind'> = { folder: path.join(root, 'shop'), what: 'check', branch: 'main', head: null, servers: ['origin'], theirs: null };
  const nobody = { refused: 'Gripterm does not look there.' };
  expect([await knows.errand(errand), await knows.errand({ ...errand, folder: '\\\\server\\share' }), await knows.cancel({ folder: 'shop' }), await knows.sure({ folder: 'shop' })]).toStrictEqual([{}, nobody, {}, {}]);
  expect([await knows.server({ folder: 'shop', branch: 'main', way: 'push', server: 'mine' }), about.chosenFor('main')]).toStrictEqual([{}, { push: 'mine' }]);
  expect([await knows.tool({ folder: path.join(root, 'shop/src') }), await knows.tool({ folder: path.join(root, 'old') }), await knows.tool({ folder: '\\\\server\\share' })]).toStrictEqual([{}, {}, nobody]);
  expect(await knows.tool({ folder: path.join(root, 'plain') })).toStrictEqual({ refused: 'Neither git nor Subversion keeps this folder.' });
  expect(did).toStrictEqual(['check', 'shop', 'sure in shop', ['git', 'shop'], ['svn', 'old']]);
});
