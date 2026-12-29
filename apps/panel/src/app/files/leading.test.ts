import { EditorView } from '@codemirror/view';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { around, mouse, nearest } from '../testing/signs';
import { type Lead, leading } from './leading';

const THERE: Readonly<Record<string, readonly string[]>> = { 'src/a.ts': ['C:\\shop\\src\\a.ts'], 'my notes/plan.md': ['C:\\shop\\my notes\\plan.md', 'C:\\api\\my notes\\plan.md'] };
const TEXT = `see src/a.ts:3 and no/b.ts\n"my notes/plan.md" ${'x'.repeat(5000)}\n`;
const CTRL = { ctrlKey: true };

let place = document.createElement('div');
let view = new EditorView();
let over: (Lead | null)[] = [];
let pressed: unknown[] = [];
/** Clicks that are left for the editor itself. */
let ordinary = 0;
beforeEach(() => {
  vi.spyOn(EditorView.prototype, 'posAtCoords').mockImplementation(nearest);
  vi.spyOn(EditorView.prototype, 'coordsForChar').mockImplementation(around);
  [over, pressed, ordinary] = [[], [], 0];
  place = document.createElement('div');
  view = new EditorView({ parent: place, doc: TEXT, extensions: [leading({
    visit: () => 1,
    find: async (words) => await Promise.resolve(words.map((one) => THERE[one] ?? [])),
    over: (lead) => { over.push(lead); },
    pressed: ({ words }, at) => { pressed.push([words, at]); },
  }), EditorView.domEventHandlers({ mousedown: () => { ordinary += 1; return true; } })] });
});
afterEach(() => { view.destroy(); vi.restoreAllMocks(); });

const settled = async (): Promise<void> => { await new Promise((resolve) => { setTimeout(resolve); }); };
const underlined = (): readonly string[] => [...place.querySelectorAll('.cm-lead')].map(({ textContent }) => textContent);
const move = async (line: number, sign: number): Promise<void> => { mouse(view.contentDOM, 'mousemove', [line, sign]); await settled(); };

it('a path under the mouse is underlined when it leads to a file, and the person reads to which one', async () => {
  for (const sign of [4, 5, 13]) await move(0, sign);
  expect([underlined(), over]).toStrictEqual([['src/a.ts:3'], [{ words: 'src/a.ts', line: 3, files: THERE['src/a.ts'] }]]);
  await move(0, 20);
  expect([underlined(), over.at(-1)]).toStrictEqual([[], null]);
  // Between two that begin at the same place the longest one counts that is there.
  view.dispatch({ changes: { from: view.state.doc.line(2).from + 18, to: view.state.doc.length } });
  await move(1, 3);
  expect([underlined(), over.at(-1)?.files.length]).toStrictEqual([['my notes/plan.md'], 2]);
  mouse(view.contentDOM, 'mouseleave', [1, 3]);
  expect([underlined(), over.at(-1)]).toStrictEqual([[], null]);
});

it('beside the text there is nothing, and neither is there in a line nobody has written by hand', async () => {
  for (const [line, sign] of [[0, 3], [0, 14], [0, 90], [1, 3], [7, 0]] as const) await move(line, sign);
  expect([underlined(), over]).toStrictEqual([[], []]);
});

it('a click goes there with Ctrl, and the cursor stays where it is. Without Ctrl or beside a path it is a click like any other', async () => {
  const click = (sign: number, held: MouseEventInit): readonly boolean[] => ['mousedown', 'click'].map((kind) => mouse(view.contentDOM, kind, [0, sign], held));
  expect(click(6, CTRL)).toStrictEqual([true, true]);
  await settled();
  expect([pressed, ordinary]).toStrictEqual([[['src/a.ts', { x: 65, y: 5 }]], 0]);
  click(20, CTRL);
  click(1, CTRL);
  click(6, {});
  click(6, { ...CTRL, button: 2 });
  await settled();
  expect([pressed.length, ordinary]).toStrictEqual([1, 3]);
});

it('what is written there now may lead nowhere, and when the editor goes nobody reads of it any more', async () => {
  await move(0, 6);
  view.dispatch({ changes: { from: 0, to: 4 } });
  expect([underlined(), over.at(-1)]).toStrictEqual([[], null]);
  await move(0, 2);
  expect(underlined()).toStrictEqual(['src/a.ts:3']);
  await move(1, 0);
  mouse(view.contentDOM, 'mousemove', [0, 2]);
  const heard = over.length;
  view.destroy();
  // The answer comes when there is nobody any more to hear it.
  await settled();
  expect([over.length, over.at(-1)]).toStrictEqual([heard, null]);
});
