import { EditorView } from '@codemirror/view';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { at, recent, textFile } from '../testing/files';
import { appears, click, isText, opened, tell, text, withFiles } from '../testing/files-page';
import { inTheTerminal } from '../testing/look';
import { ALT, find, key, lay, openPage, page, program, root } from '../testing/open-page';
import { terminal } from '../testing/pretend-connection';
import { around, mouse, nearest } from '../testing/signs';

const PLAN = at('plan.md');
const CODE = at('src/a.ts');
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'Date'] });
  vi.spyOn(EditorView.prototype, 'posAtCoords').mockImplementation(nearest);
  vi.spyOn(EditorView.prototype, 'coordsForChar').mockImplementation(around);
  await openPage();
  await lay([terminal(1)]);
  await withFiles(recent('plan.md', { mark: 'changed' }));
});
afterEach(() => {
  page.destroy();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const bottom = (): string => text(':scope > footer');
async function press(): Promise<void> {
  for (const kind of ['mousedown', 'click']) mouse(find('.cm-content'), kind, [0, 6], { ctrlKey: true });
  await page.whenStable();
}

it('a path leads there with Ctrl and a click, also among the changes. The person reads below where it goes, and has the keyboard in that file', async () => {
  await opened('plan.md', textFile(PLAN, 'see src/a.ts:2\n'), 'see\n');
  expect(find('.modes [aria-pressed=true]').textContent).toBe('Changes');
  mouse(find('.cm-content'), 'mousemove', [0, 6]);
  expect(program.questions('find')).toStrictEqual([{ kind: 'find', terminal: { machine: 'home', number: 1 }, document: PLAN, words: ['src/a.ts'], everywhere: false }]);
  await tell('find', { files: [[CODE]] });
  expect([bottom(), text('.cm-lead')]).toStrictEqual([`Ctrl+click opens ${CODE}, line 2`, 'src/a.ts:2']);
  await press();
  await tell('find', { files: [[CODE]] });
  expect([text('g-file-view h3'), text('g-file-view .back')]).toStrictEqual(['a.ts', '← plan.md']);
  expect(bottom()).toContain('go to');
  await isText(textFile(CODE, 'one\ntwo\n'));
  await tell('before', { text: null });
  await appears('.cm-content', 'two');
  const { state } = EditorView.findFromDOM(find('g-editor')) ?? {};
  expect([document.activeElement, state?.doc.lineAt(state.selection.main.head).number]).toStrictEqual([find('.cm-content'), 2]);
});

it('an answer that comes when the person has gone to another terminal opens nothing there, and the keyboard stays with that agent', async () => {
  await lay([terminal(1), terminal(2)]);
  await opened('plan.md', textFile(PLAN, 'see src/a.ts\n'));
  await press();
  await key('Digit2', ALT);
  await tell('find', { files: [[CODE]] });
  expect([root().querySelector('g-file-view h3'), inTheTerminal()]).toStrictEqual([null, true]);
  await key('Digit1', ALT);
  expect(text('g-file-view h3')).toBe('plan.md');
});

it('when it may be several the person says which, and one of the same name somewhere else is not offered', async () => {
  await opened('plan.md', textFile(PLAN, 'see src/a.ts\n'));
  await press();
  await tell('find', { files: [[CODE, 'C:\\api\\src\\a.ts']] });
  expect(text('g-which-file')).toContain('Which “src/a.ts”?');
  await click('g-which-file button', 'api');
  expect(find('g-file-view h3').title).toBe('C:\\api\\src\\a.ts');
  await click('g-file-view .back');
  await appears('.cm-content', 'see');
  await press();
  await tell('find', { files: [[]] });
  expect([root().querySelector('g-which-file section'), text('g-file-view h3')]).toStrictEqual([null, 'plan.md']);
});
