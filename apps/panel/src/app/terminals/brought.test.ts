import type { Deed } from '@gripterm/core';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { at, recent, textFile } from '../testing/files';
import { opened, tell, withFiles } from '../testing/files-page';
import { inTheTerminal } from '../testing/look';
import { ALT, find, key, lay, openPage, page, press, program, root, write } from '../testing/open-page';
import { PATIENTLY } from '../testing/patience';
import { terminal } from '../testing/pretend-connection';

const HERE = { machine: 'home', number: 1 };
beforeEach(async () => { await openPage(); });
afterEach(() => { page.destroy(); });

/** Files of another program are let go over a part of the window. Tells whether the mouse said that they are taken there. */
async function dropOn(place: string, ...files: readonly File[]): Promise<boolean> {
  const dataTransfer = { dropEffect: 'copy', types: ['Files'], files, getData: () => '' };
  const say = (kind: string): void => { find(place).dispatchEvent(Object.assign(new MouseEvent(kind, { bubbles: true, cancelable: true }), { dataTransfer })); };
  say('dragover');
  const isTaken = dataTransfer.dropEffect !== 'none';
  if (isTaken) say('drop');
  await page.whenStable();
  return isTaken;
}
const drop = async (...files: readonly File[]): Promise<boolean> => await dropOn('g-screen-view', ...files);
const picture = (name: string, words = 'dots'): File => new File([words], name, { type: 'image/png' });
const notice = (): string | null => root().querySelector('.notice')?.textContent.trim() ?? null;
/** So many have come to the program, and it has made a copy of each. */
async function copied(count: number): Promise<void> {
  await vi.waitFor(() => { expect(program.questions('copy')).toHaveLength(count); }, PATIENTLY);
  for (const letter of [...program.sent]) if (letter.kind === 'question' && letter.question.kind === 'copy') program.say({ kind: 'told', id: letter.id, refused: null, told: { kind: 'copy', path: `C:\\p\\${letter.question.name}` } });
  await settled();
}
async function settled(): Promise<void> {
  await new Promise((resolve) => { setTimeout(resolve); });
  await page.whenStable();
}
/** What the terminals were given. */
const given = (): readonly string[] => (program.deeds as readonly Deed[]).flatMap((deed) => (deed.kind === 'put' ? [`${deed.terminal.number}: ${deed.text}`] : []));

it('a picture from another program goes to the agent as a copy, because the browser does not say where it lies', async () => {
  await lay([terminal(1)]);
  expect(await drop(picture('my cart.png'))).toBe(true);
  await vi.waitFor(() => { expect(program.questions('copy')).toMatchObject([{ name: 'my cart.png', data: btoa('dots') }]); }, PATIENTLY);
  await tell('copy', { path: 'C:\\data\\pictures\\my-cart--1a2b3c.png' });
  expect([program.deeds.at(-1), inTheTerminal()]).toStrictEqual([{ kind: 'put', terminal: HERE, text: 'C:\\data\\pictures\\my-cart--1a2b3c.png', send: false }, true]);
});

it('of anything else it says how its path gets there: an agent would change the copy and not the file', async () => {
  await lay([terminal(1)]);
  await drop(picture('a.png'), new File(['text'], 'plan.docx'));
  expect([program.questions('copy'), notice()]).toStrictEqual([[], 'Only a picture can be dropped here: the browser does not say where a file lies. In the Explorer Ctrl+Shift+C copies its path, and here Ctrl+V pastes it.']);
  await drop(picture('b.png'));
  await vi.waitFor(() => { expect(program.questions('copy')).toHaveLength(1); }, PATIENTLY);
  await tell('copy', 'This one is something else.');
  expect(notice()).toBe('This one is something else.');
});

it('one that is too large for that is told apart from what is no picture', async () => {
  await lay([terminal(1)]);
  await drop(Object.defineProperty(picture('a.png'), 'size', { value: 13_400_000 }));
  expect([program.questions('copy'), notice()]).toStrictEqual([[], 'Only a picture of up to 10 MB can be dropped here. In the Explorer Ctrl+Shift+C copies the path of a larger one, and here Ctrl+V pastes it.']);
});

it('each of several goes by itself: an agent takes a path for a picture only when it comes alone. When one is refused, the rest stays here', async () => {
  await lay([terminal(1)]);
  await drop(picture('a.png'), picture('b.png'), picture('c.png'));
  await copied(3);
  expect(given()).toStrictEqual(['1: C:\\p\\a.png']);
  program.answer(null);
  await settled();
  expect(given()).toStrictEqual(['1: C:\\p\\a.png', '1: C:\\p\\b.png']);
  program.answer('The agent shows no line.');
  await settled();
  expect([given().length, notice()]).toStrictEqual([2, 'The agent shows no line.']);
});

it('a picture goes where it was let go, also when the person is at another terminal by then', async () => {
  await lay([terminal(1), terminal(2)]);
  await drop(picture('a.png'));
  await key('Digit2', ALT);
  await copied(1);
  expect(given()).toStrictEqual(['1: C:\\p\\a.png']);
});

it('the keyboard goes to the terminal when a picture is let go there, and stays where the person is by the time the copy is made. A refusal of one is not taken away by the next', async () => {
  await lay([terminal(1)]);
  await withFiles(recent('a.ts'));
  await opened('a.ts', textFile(at('a.ts'), 'one'));
  find('.cm-content').focus();
  await page.whenStable();
  await drop(picture('a.png'));
  expect(inTheTerminal()).toBe(true);
  find('.cm-content').focus();
  await page.whenStable();
  await copied(1);
  program.answer('The agent shows no line.');
  await settled();
  expect([document.activeElement?.className.includes('cm-content'), notice()]).toStrictEqual([true, 'The agent shows no line.']);
  await drop(picture('b.png'));
  const during = notice();
  await copied(2);
  program.answer(null);
  await settled();
  expect([during, notice()]).toStrictEqual([null, null]);
});

it('the line below a file in the whole width takes a picture too, for the terminal it was let go at', async () => {
  await lay([terminal(1), terminal(2)]);
  await withFiles(recent('a.ts'));
  await opened('a.ts', textFile(at('a.ts'), 'one'));
  await key('KeyK', ALT);
  expect(await dropOn('g-reply', picture('a.png'))).toBe(true);
  await key('Digit2', ALT);
  await copied(1);
  expect(find('header .unsent').title).toBe('task 1');
  await press('task 1');
  expect([(find('g-reply input') as HTMLInputElement).value, given()]).toStrictEqual(['C:\\p\\a.png', []]);
});

const words = (): string => (find('textarea[name=words]') as HTMLTextAreaElement).value;

it('an agent that is to begin with a picture starts when that is there, and not when the form was left meanwhile. Of that one nothing goes into the next', async () => {
  await lay([terminal(1)]);
  await key('KeyN', ALT);
  await dropOn('g-new-terminal', picture('a.png'));
  await press('Start');
  expect(program.deeds).toStrictEqual([]);
  await copied(1);
  expect(program.deeds).toMatchObject([{ kind: 'open', words: 'C:\\p\\a.png ' }]);
  program.answer(null);
  await settled();
  await key('KeyN', ALT);
  await dropOn('g-new-terminal', picture('b.png'));
  await press('Cancel');
  await copied(2);
  await key('KeyN', ALT);
  expect(words()).toBe('');
  await dropOn('g-new-terminal', picture('c.png'));
  await press('Start');
  await press('Cancel');
  await copied(3);
  expect(program.deeds).toHaveLength(1);
});

it('a picture on the form leaves the keyboard where the person writes meanwhile', async () => {
  await lay([terminal(1)]);
  await key('KeyN', ALT);
  await dropOn('g-new-terminal', picture('a.png'));
  find('input[name=folder]').focus();
  await write('folder', 'C:\\wo');
  await copied(1);
  expect([(document.activeElement as HTMLInputElement).name, words()]).toStrictEqual(['folder', 'C:\\p\\a.png ']);
});

it('the form for a new terminal takes it into the first words, and nobody behind it hears of that. So it does when there is no terminal at all', async () => {
  await lay([terminal(1)]);
  await key('KeyN', ALT);
  expect(await dropOn('g-new-terminal', picture('a.png'), picture('b.png'))).toBe(true);
  await copied(2);
  expect(words()).toBe('C:\\p\\a.png C:\\p\\b.png ');
  await lay([]);
  expect(await dropOn('g-new-terminal', picture('c.png'))).toBe(true);
  await copied(3);
  expect([words(), given()]).toStrictEqual(['C:\\p\\a.png C:\\p\\b.png C:\\p\\c.png ', []]);
});
