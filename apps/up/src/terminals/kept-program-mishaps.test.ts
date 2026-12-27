import { EventEmitter } from 'node:events';
import { expect, it, vi } from 'vitest';
import type { FromKeeper } from './keeper-messages';
import { KeptProgram } from './kept-program';

/** A keeper that is no process at all, so that things can happen to it in any order. */
const keeper = vi.hoisted(() => ({ now: null as EventEmitter | null }));
vi.mock('node:child_process', () => ({
  fork: () => {
    keeper.now = Object.assign(new EventEmitter(), { connected: true, pid: 1, send: () => true, kill: () => true });
    return keeper.now;
  },
}));

function start(): { readonly say: (message: FromKeeper) => void; readonly happens: (event: string, what?: unknown) => void; readonly heard: string[] } {
  const heard: string[] = [];
  const program = new KeptProgram('keeper.js', { file: 'x', args: [], folder: '/', env: {} }, { cols: 80, rows: 24 }, {
    started: (pid) => { heard.push(`started ${pid}`); }, text: (text) => { heard.push(text); }, ended: (code, why) => { heard.push(`ended ${code} ${why}`); },
  });
  expect(program.keeperPid).toBe(1);
  return { heard, say: (message) => { keeper.now?.emit('message', message); }, happens: (event, what) => { keeper.now?.emit(event, what); } };
}

it('a keeper that cannot even be started ends its own terminal and no other', () => {
  const { heard, happens } = start();
  happens('error', new Error('spawn ENOMEM'));
  expect(heard).toStrictEqual(['ended null spawn ENOMEM']);
});

it('its last words count, also when they arrive after it has gone', () => {
  const { heard, say, happens } = start();
  happens('exit', 0);
  say({ kind: 'text', text: 'bye' });
  say({ kind: 'ended', code: 0 });
  happens('close', 0);
  expect(heard).toStrictEqual(['bye', 'ended 0 null']);
});
