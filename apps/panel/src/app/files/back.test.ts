import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { at, recent, textFile } from '../testing/files';
import { appears, click, isText, opened, tell, text, toRead, withFiles } from '../testing/files-page';
import { ALT, find, key, lay, openPage, page, program, root } from '../testing/open-page';
import { terminal } from '../testing/pretend-connection';

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'Date'] });
  await openPage();
  await lay([terminal(1)]);
});
afterEach(() => {
  page.destroy();
  vi.useRealTimers();
});

const inFront = (): string => text('g-file-view h3');
const button = (): string | null => root().querySelector('g-file-view .back')?.textContent ?? null;
const hasTheKeyboard = (): string => document.activeElement?.closest('g-document, g-editor')?.tagName ?? 'nobody';

it('from a file a document has led to a button leads back to the document as it was left, and the keyboard goes along', async () => {
  await toRead(recent('plan.md'));
  await click('g-file-row button', 'plan.md');
  await isText(textFile(at('plan.md'), '[the code](a.ts)'));
  expect(button()).toBeNull();
  (await appears('g-document .link')).click();
  await tell('find', { files: [[at('a.ts')]] });
  await isText(textFile(at('a.ts'), 'one'));
  await tell('before', { text: null });
  await appears('.cm-content', 'one');
  expect([inFront(), button()]).toStrictEqual(['a.ts', '← plan.md']);
  await click('g-file-view .back');
  await appears('g-document .link');
  expect([inFront(), button(), hasTheKeyboard()]).toStrictEqual(['plan.md', '← a.ts', 'G-DOCUMENT']);
  // Somebody may have written into it meanwhile.
  expect(program.questions('file').at(-1)?.path).toBe(at('plan.md'));
});

it('Alt and the left arrow do the same as long as the keyboard is in the file. In the terminal they are for the agent, and the browser never goes back', async () => {
  await withFiles(recent('a.ts'), recent('b.ts'));
  await opened('a.ts', textFile(at('a.ts'), 'one'));
  await opened('b.ts', textFile(at('b.ts'), 'two'));
  find('g-screen-view textarea').focus();
  await key('ArrowLeft', ALT);
  expect([inFront(), program.deeds]).toStrictEqual(['b.ts', [{ kind: 'type', terminal: { machine: 'home', number: 1 }, text: '\u001B[1;3D' }]]);
  find('.cm-content').focus();
  await key('ArrowLeft', { altKey: true, shiftKey: true });
  expect(inFront()).toBe('b.ts');
  await key('ArrowLeft', ALT);
  await appears('.cm-content', 'one');
  expect([inFront(), hasTheKeyboard()]).toStrictEqual(['a.ts', 'G-EDITOR']);
  await click('[aria-label="Close the file"]');
  await opened('b.ts', textFile(at('b.ts'), 'two'));
  find('.cm-content').focus();
  expect([(await key('ArrowLeft', ALT)).defaultPrevented, inFront()]).toStrictEqual([true, 'b.ts']);
});
