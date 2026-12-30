import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { tell } from '../testing/files-page';
import { inTheTerminal } from '../testing/look';
import { find, lay, openPage, page, program, root } from '../testing/open-page';
import { PATIENTLY } from '../testing/patience';
import { terminal } from '../testing/pretend-connection';

const HERE = { machine: 'home', number: 1 };
beforeEach(async () => { await openPage(); });
afterEach(() => { page.destroy(); });

/** Files of another program are let go over the terminal. Tells whether the mouse said that they are taken there. */
async function drop(...files: readonly File[]): Promise<boolean> {
  const dataTransfer = { dropEffect: 'copy', types: ['Files'], files, getData: () => '' };
  const say = (kind: string): void => { find('g-screen-view').dispatchEvent(Object.assign(new MouseEvent(kind, { bubbles: true, cancelable: true }), { dataTransfer })); };
  say('dragover');
  const isTaken = dataTransfer.dropEffect !== 'none';
  if (isTaken) say('drop');
  await page.whenStable();
  return isTaken;
}
const picture = (name: string, words = 'dots'): File => new File([words], name, { type: 'image/png' });
const notice = (): string | null => root().querySelector('.notice')?.textContent.trim() ?? null;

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

it('nothing is taken where there is no terminal', async () => {
  await lay([]);
  expect(await drop(picture('a.png'))).toBe(false);
});
