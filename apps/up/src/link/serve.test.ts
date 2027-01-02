import { type Deed, USUAL_SETTINGS, USUAL_THEME } from '@gripterm/core';
import { type BoardLetter, type DeskLetter, type PageLetter, type ProgramLetter, type Question, type ScreenPart, themesLetter } from '@gripterm/protocol';
import { expect, it, vi } from 'vitest';
import type { DeskKeeper } from '../desk/desk-keeper';
import type { Answered } from './answers';
import { serve } from './serve';

const TERMINAL = { machine: 'home', number: 1 };
const SIZE = { cols: 80, rows: 24 };
const USUAL: ProgramLetter = { kind: 'settings', settings: USUAL_SETTINGS };
const DESK: DeskLetter = { kind: 'desk', version: { number: '0.1.0', commit: 'abc1234' }, machine: { id: 'home', name: 'Home' }, system: 'windows', windowsBuild: null, folder: '/', agents: [], terminals: [], visited: [], leaving: [] };
const BOARD: BoardLetter = { kind: 'board', lanes: [], cards: [{ address: TERMINAL, at: null, isGone: false, awaits: [], offers: false, closed: null }], canUndo: false };
const REMARKS: ProgramLetter = { kind: 'remarks', files: [] };
const LOOK: ProgramLetter = themesLetter(USUAL_THEME, []);
const ERRANDS: ProgramLetter = { kind: 'errands', errands: [{ folder: '/work', what: 'push', state: 'runs', words: 'Writing objects' }] };

it('letters become commands of the person here, and what happens becomes letters', async () => {
  const sent: ProgramLetter[] = [];
  let write: (letter: PageLetter) => void = () => undefined;
  let leave: () => void = () => undefined;
  const did: unknown[][] = [];
  const keeper = {
    words: [{ terminal: TERMINAL, words: 'Shall I?' }],
    command: vi.fn(async (by: unknown, deed: Deed) => { did.push(['command', by, deed]); return await Promise.resolve({ refused: 'no', opened: null }); }),
    room: (size: unknown) => { did.push(['room', size]); },
    watch: (page: string, terminal: unknown, send: (part: ScreenPart) => void) => { did.push(['watch', page, terminal]); send({ kind: 'more', text: 'x' }); },
    unwatch: (...all: readonly unknown[]) => { did.push(['unwatch', ...all]); },
    seen: (...all: readonly unknown[]) => { did.push(['seen', ...all]); },
    leave: (page: string) => { did.push(['leave', page]); },
    view: (...all: readonly unknown[]) => { did.push(['view', ...all]); },
    hold: (...all: readonly unknown[]) => { did.push(['hold', ...all]); },
  };
  const folders = { ask: async (near: string) => { did.push(['browse', near]); return await Promise.resolve({ folder: '/other', refused: null }); }, close: () => { did.push(['nobody chooses']); } };
  const settings = { letter: (): ProgramLetter => USUAL, turn: (...all: readonly unknown[]) => { did.push(['turn', ...all]); }, arrange: (files: unknown) => { did.push(['arrange', files]); }, arrangeList: (list: unknown) => { did.push(['list', list]); }, arrangeBoard: (board: unknown) => { did.push(['board', board]); }, chooseTheme: (theme: unknown) => { did.push(['theme', theme]); }, chooseFont: (font: unknown) => { did.push(['font', font]); }, openMarkdown: (how: unknown) => { did.push(['markdown', how]); }, bringToFront: (terminal: unknown) => { did.push(['in front', terminal]); } };
  const answer = async (question: Question): Promise<Answered> => { did.push(['asks', question]); return await Promise.resolve({ refused: 'not now', told: null }); };
  serve({ id: 'page', send: (letter) => { sent.push(letter); }, onLetter: (listener) => { write = listener; }, onLeave: (listener) => { leave = listener; } }, { keeper: keeper as unknown as DeskKeeper, letter: () => DESK, board: () => BOARD }, { settings, look: () => LOOK, folders, answer, also: () => [ERRANDS, REMARKS] });
  // How big things are comes first: the page measures its room for a terminal by it. Then how the window looks, where everybody stands, and then who is there.
  expect(sent).toStrictEqual([USUAL, LOOK, BOARD, DESK, { kind: 'words', words: [{ terminal: TERMINAL, words: 'Shall I?' }] }, ERRANDS, REMARKS]);

  const deed: Deed = { kind: 'close', terminal: TERMINAL };
  write({ kind: 'command', id: 'a', deed });
  write({ kind: 'room', size: SIZE });
  write({ kind: 'watch', terminal: TERMINAL });
  write({ kind: 'view', terminal: TERMINAL });
  write({ kind: 'hold', terminals: [TERMINAL] });
  write({ kind: 'seen', terminal: TERMINAL, chars: 5 });
  write({ kind: 'unwatch', terminal: TERMINAL });
  write({ kind: 'turn', setting: 'rest', way: 'up' });
  write({ kind: 'arrange', files: USUAL_SETTINGS.files });
  write({ kind: 'arrange-board', board: { open: true, folded: ['shop'], order: [] } });
  write({ kind: 'arrange-list', list: { width: 400 } });
  write({ kind: 'markdown', opens: 'read' });
  for (const look of [{ theme: USUAL_THEME }, { font: 'Hack' }, { font: null }]) write({ kind: 'look', ...look });
  write({ kind: 'browse', id: 'b', folder: '/work' });
  write({ kind: 'unbrowse' });
  write({ kind: 'question', id: 'c', question: { kind: 'drafts' } });
  leave();
  await vi.waitFor(() => { expect(sent.slice(-3)).toStrictEqual([{ kind: 'answer', id: 'a', refused: 'no', opened: null }, { kind: 'browsed', id: 'b', folder: '/other', refused: null }, { kind: 'told', id: 'c', refused: 'not now', told: null }]); }, 40_000);
  expect(did).toStrictEqual([
    ['command', { kind: 'person', at: 'here' }, deed], ['room', SIZE], ['in front', TERMINAL], ['watch', 'page', TERMINAL], ['view', 'page', TERMINAL], ['hold', 'page', [TERMINAL]], ['seen', 'page', TERMINAL, 5], ['unwatch', 'page', TERMINAL], ['turn', 'rest', 'up'], ['arrange', USUAL_SETTINGS.files], ['board', { open: true, folded: ['shop'], order: [] }], ['list', { width: 400 }], ['markdown', 'read'],
    ['theme', USUAL_THEME], ['font', 'Hack'], ['font', null], ['browse', '/work'], ['nobody chooses'], ['asks', { kind: 'drafts' }], ['leave', 'page'], ['nobody chooses'],
  ]);
  expect(sent).toContainEqual({ kind: 'screen', terminal: TERMINAL, part: { kind: 'more', text: 'x' } });
});
