import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Terminal } from '@gripterm/core';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { Git } from '../git/git';
import { NOBODY } from '../testing/shops';
import { SILENT } from '../testing/silent';
import { PATIENT, clear } from '../testing/patience';
import { Reach } from './reach';
import { Works } from './works';

vi.setConfig(PATIENT);

const COPY = '.agent/copies/one';
const terminal = { machine: 'home', number: 1 };
let root = '';
const git = (...args: readonly string[]): void => { execFileSync('git', args, { cwd: root, env: NOBODY, stdio: 'pipe', windowsHide: true }); };

beforeAll(() => {
  root = realpathSync.native(mkdtempSync(path.join(tmpdir(), 'gripterm-copy-')));
  mkdirSync(path.join(root, 'src'));
  writeFileSync(path.join(root, 'src/a.ts'), 'one\n');
  git('init', '-q', '-b', 'main');
  git('add', '-A');
  git('commit', '-qm', 'First');
  git('worktree', 'add', '-q', COPY);
});
afterAll(async () => { await clear(root); });

it('in a copy an agent has made for itself what it has changed is there, and not what it has only read. Of the commits the project tells', async () => {
  let state: 'idle' | 'working' = 'working';
  const terminals = (): readonly Terminal[] => [{ address: terminal, name: 'one', agent: 'first', folder: root, state: { kind: state }, since: 0, conversation: null }];
  const desk = (): Parameters<Works['changed']>[0] => ({ machine: { id: 'home', name: 'Home' }, nextNumber: 2, terminals: terminals() });
  const works = new Works({
    git: new Git({ find: async () => await Promise.resolve('git'), env: NOBODY }), reach: new Reach(() => []), home: path.join(root, 'home'), temp: path.join(root, 'nowhere'), env: {}, locale: 'en-US', desk,
    agents: [{ kind: 'first', title: 'First', command: 'first', launch: async () => await Promise.resolve({ refused: 'not here' }), ...SILENT, copies: '.agent/copies' }],
    learn: () => undefined, stirred: () => undefined, tortoises: { nameFor: async () => await Promise.resolve(null) },
  });
  const recent = async (): Promise<readonly string[]> => {
    let answer = await works.knows.work({ terminal, anew: false, touched: null, opened: [] });
    while (!('refused' in answer) && answer.again !== null && answer.again <= 300) answer = await works.knows.work({ terminal, anew: false, touched: null, opened: [] });
    if ('refused' in answer) throw new Error(answer.refused);
    expect(answer.folders.map(({ path: folder }) => folder)).toStrictEqual([root]);
    return answer.recent.map(({ path: file, mark, committed }) => `${path.relative(root, file).replaceAll('\\', '/')} ${mark} ${committed}`);
  };
  const write = (file: string): void => { writeFileSync(path.join(root, COPY, file), 'x\n'); };
  write('src/new.ts');
  works.changed(desk());
  await works.hear(terminal, ['src/new.ts', 'src/a.ts'].map((file) => path.join(root, COPY, file)));
  // The copy itself is a folder that git does not know.
  expect((await recent()).filter((file) => file.includes('/src/') || file.startsWith('src/'))).toStrictEqual([`${COPY}/src/new.ts new undefined`, 'src/a.ts null true']);
  // The end of its turn is a reason to look there again.
  vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 60_000 });
  write('src/last.ts');
  state = 'idle';
  works.changed(desk());
  expect(await recent()).toContain(`${COPY}/src/last.ts new undefined`);
  vi.useRealTimers();
});
