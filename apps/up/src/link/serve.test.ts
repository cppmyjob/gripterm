import type { Deed } from '@gripterm/core';
import type { DeskLetter, PageLetter, ProgramLetter, ScreenPart } from '@gripterm/protocol';
import { expect, it, vi } from 'vitest';
import type { DeskKeeper } from '../desk/desk-keeper';
import { serve } from './serve';

const TERMINAL = { machine: 'home', number: 1 };
const SIZE = { cols: 80, rows: 24 };
const DESK: DeskLetter = { kind: 'desk', machine: { id: 'home', name: 'Home' }, windowsBuild: null, folder: '/', agents: [], terminals: [] };

it('letters become commands of the person here, and what happens becomes letters', async () => {
  const sent: ProgramLetter[] = [];
  let write: (letter: PageLetter) => void = () => undefined;
  let leave: () => void = () => undefined;
  const did: unknown[][] = [];
  const keeper = {
    command: vi.fn(async (by: unknown, deed: Deed) => { did.push(['command', by, deed]); return await Promise.resolve({ refused: 'no', opened: null }); }),
    room: (size: unknown) => { did.push(['room', size]); },
    watch: (page: string, terminal: unknown, send: (part: ScreenPart) => void) => { did.push(['watch', page, terminal]); send({ kind: 'more', text: 'x' }); },
    unwatch: (...all: readonly unknown[]) => { did.push(['unwatch', ...all]); },
    seen: (...all: readonly unknown[]) => { did.push(['seen', ...all]); },
    leave: (page: string) => { did.push(['leave', page]); },
  };
  serve({ id: 'page', send: (letter) => { sent.push(letter); }, onLetter: (listener) => { write = listener; }, onLeave: (listener) => { leave = listener; } }, keeper as unknown as DeskKeeper, () => DESK);
  expect(sent).toStrictEqual([DESK]);

  const deed: Deed = { kind: 'close', terminal: TERMINAL };
  write({ kind: 'command', id: 'a', deed });
  write({ kind: 'room', size: SIZE });
  write({ kind: 'watch', terminal: TERMINAL });
  write({ kind: 'seen', terminal: TERMINAL, chars: 5 });
  write({ kind: 'unwatch', terminal: TERMINAL });
  leave();
  await vi.waitFor(() => { expect(sent.at(-1)).toStrictEqual({ kind: 'answer', id: 'a', refused: 'no', opened: null }); });
  expect(did).toStrictEqual([
    ['command', { kind: 'person', at: 'here' }, deed], ['room', SIZE], ['watch', 'page', TERMINAL], ['seen', 'page', TERMINAL, 5], ['unwatch', 'page', TERMINAL], ['leave', 'page'],
  ]);
  expect(sent).toContainEqual({ kind: 'screen', terminal: TERMINAL, part: { kind: 'more', text: 'x' } });
});
